import type { FilterQuery, PipelineStage } from "mongoose";
import { TodoModel, toTodoDto, type TodoDocumentShape } from "../models/todo.model.js";
import type {
  BulkPatchInput,
  CreateTodoInput,
  PatchTodoInput,
  ReplaceTodoInput,
  TodoCounts,
  TodoDto,
  TodoListMeta,
  TodoListQuery,
  TodoPriority,
  TodoSortOption,
} from "../schemas/todo.schemas.js";

export interface TodoListResult {
  items: TodoDto[];
  meta: TodoListMeta;
}

export interface TodoRepository {
  list(query: TodoListQuery): Promise<TodoListResult>;
  findById(id: string): Promise<TodoDto | null>;
  create(input: CreateTodoInput): Promise<TodoDto>;
  replace(id: string, input: ReplaceTodoInput): Promise<TodoDto | null>;
  patch(id: string, input: PatchTodoInput): Promise<TodoDto | null>;
  bulkPatch(input: BulkPatchInput): Promise<{ matchedCount: number; modifiedCount: number }>;
  deleteById(id: string): Promise<boolean>;
  deleteCompleted(): Promise<{ deletedCount: number }>;
}

const PRIORITY_WEIGHT: Record<TodoPriority, number> = {
  high: 3,
  medium: 2,
  low: 1,
};

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildFilterQuery(query: TodoListQuery): FilterQuery<TodoDocumentShape> {
  const filter: FilterQuery<TodoDocumentShape> = {};

  if (query.status === "active") {
    filter.completed = false;
  } else if (query.status === "completed") {
    filter.completed = true;
  }

  if (query.priority !== "all") {
    filter.priority = query.priority;
  }

  if (query.tag) {
    filter.tags = query.tag;
  }

  if (query.search) {
    const regex = new RegExp(escapeRegex(query.search), "i");
    filter.$or = [{ title: regex }, { description: regex }, { tags: regex }];
  }

  return filter;
}

export function sortTodos(items: TodoDto[], sort: TodoSortOption): TodoDto[] {
  const copy = [...items];
  copy.sort((a, b) => {
    if (sort === "oldest") {
      return a.createdAt.localeCompare(b.createdAt);
    }
    if (sort === "dueDate") {
      if (a.dueDate && b.dueDate) {
        const cmp = a.dueDate.localeCompare(b.dueDate);
        if (cmp !== 0) return cmp;
      } else if (a.dueDate) {
        return -1;
      } else if (b.dueDate) {
        return 1;
      }
      return b.createdAt.localeCompare(a.createdAt);
    }
    if (sort === "priority") {
      const diff = PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority];
      if (diff !== 0) return diff;
      return b.createdAt.localeCompare(a.createdAt);
    }
    return b.createdAt.localeCompare(a.createdAt);
  });
  return copy;
}

function buildSortStages(sort: TodoSortOption): PipelineStage[] {
  if (sort === "oldest") {
    return [{ $sort: { createdAt: 1 } }];
  }
  if (sort === "dueDate") {
    return [
      {
        $addFields: {
          missingDueDate: { $cond: [{ $eq: ["$dueDate", null] }, 1, 0] },
        },
      },
      { $sort: { missingDueDate: 1, dueDate: 1, createdAt: -1 } },
    ];
  }
  if (sort === "priority") {
    return [
      {
        $addFields: {
          priorityRank: {
            $switch: {
              branches: [
                { case: { $eq: ["$priority", "high"] }, then: 3 },
                { case: { $eq: ["$priority", "medium"] }, then: 2 },
              ],
              default: 1,
            },
          },
        },
      },
      { $sort: { priorityRank: -1, createdAt: -1 } },
    ];
  }
  return [{ $sort: { createdAt: -1 } }];
}

export class MongooseTodoRepository implements TodoRepository {
  async list(query: TodoListQuery): Promise<TodoListResult> {
    const filter = buildFilterQuery(query);
    const skip = (query.page - 1) * query.limit;

    const pipeline: PipelineStage[] = [
      { $match: filter },
      ...buildSortStages(query.sort),
      { $skip: skip },
      { $limit: query.limit },
    ];

    const [docs, total, allCount, activeCount, completedCount, highPriorityCount, rawTags] =
      await Promise.all([
        TodoModel.aggregate(pipeline).exec(),
        TodoModel.countDocuments(filter).exec(),
        TodoModel.countDocuments({}).exec(),
        TodoModel.countDocuments({ completed: false }).exec(),
        TodoModel.countDocuments({ completed: true }).exec(),
        TodoModel.countDocuments({ completed: false, priority: "high" }).exec(),
        TodoModel.distinct("tags").exec(),
      ]);

    const items: TodoDto[] = docs.map((doc) => ({
      id: String(doc._id),
      title: String(doc.title),
      description: typeof doc.description === "string" ? doc.description : "",
      completed: Boolean(doc.completed),
      priority: doc.priority as TodoPriority,
      dueDate: doc.dueDate ? new Date(doc.dueDate as string | Date).toISOString() : null,
      tags: Array.isArray(doc.tags) ? doc.tags.map(String) : [],
      createdAt: new Date(doc.createdAt as string | Date).toISOString(),
      updatedAt: new Date(doc.updatedAt as string | Date).toISOString(),
    }));

    const counts: TodoCounts = {
      all: allCount,
      active: activeCount,
      completed: completedCount,
      highPriority: highPriorityCount,
    };

    const tags = rawTags
      .map(String)
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b));

    return {
      items,
      meta: {
        total,
        page: query.page,
        limit: query.limit,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
        counts,
        tags,
      },
    };
  }

  async findById(id: string): Promise<TodoDto | null> {
    const doc = await TodoModel.findById(id).exec();
    return doc ? toTodoDto(doc) : null;
  }

  async create(input: CreateTodoInput): Promise<TodoDto> {
    const doc = await TodoModel.create({
      title: input.title,
      description: input.description,
      completed: false,
      priority: input.priority,
      dueDate: input.dueDate ? new Date(input.dueDate) : null,
      tags: input.tags,
    });
    return toTodoDto(doc);
  }

  async replace(id: string, input: ReplaceTodoInput): Promise<TodoDto | null> {
    const doc = await TodoModel.findByIdAndUpdate(
      id,
      {
        $set: {
          title: input.title,
          description: input.description,
          completed: input.completed,
          priority: input.priority,
          dueDate: input.dueDate ? new Date(input.dueDate) : null,
          tags: input.tags,
        },
      },
      { new: true, runValidators: true }
    ).exec();

    return doc ? toTodoDto(doc) : null;
  }

  async patch(id: string, input: PatchTodoInput): Promise<TodoDto | null> {
    const update: Record<string, unknown> = {};
    if (input.title !== undefined) update.title = input.title;
    if (input.description !== undefined) update.description = input.description;
    if (input.completed !== undefined) update.completed = input.completed;
    if (input.priority !== undefined) update.priority = input.priority;
    if (input.dueDate !== undefined) {
      update.dueDate = input.dueDate ? new Date(input.dueDate) : null;
    }
    if (input.tags !== undefined) update.tags = input.tags;

    const doc = await TodoModel.findByIdAndUpdate(
      id,
      { $set: update },
      { new: true, runValidators: true }
    ).exec();

    return doc ? toTodoDto(doc) : null;
  }

  async bulkPatch(
    input: BulkPatchInput
  ): Promise<{ matchedCount: number; modifiedCount: number }> {
    const filter: FilterQuery<TodoDocumentShape> = input.ids?.length
      ? { _id: { $in: input.ids } }
      : {};

    const result = await TodoModel.updateMany(filter, {
      $set: { completed: input.completed },
    }).exec();

    return {
      matchedCount: result.matchedCount,
      modifiedCount: result.modifiedCount,
    };
  }

  async deleteById(id: string): Promise<boolean> {
    const deleted = await TodoModel.findByIdAndDelete(id).exec();
    return Boolean(deleted);
  }

  async deleteCompleted(): Promise<{ deletedCount: number }> {
    const result = await TodoModel.deleteMany({ completed: true }).exec();
    return { deletedCount: result.deletedCount };
  }
}
