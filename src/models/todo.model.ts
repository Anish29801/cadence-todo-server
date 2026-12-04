import mongoose, { Schema, type HydratedDocument } from "mongoose";
import type { DbState, TodoDto, TodoPriority } from "../schemas/todo.schemas.js";

export interface TodoDocumentShape {
  title: string;
  description: string;
  completed: boolean;
  priority: TodoPriority;
  dueDate: Date | null;
  tags: string[];
  createdAt: Date;
  updatedAt: Date;
}

export type TodoDocument = HydratedDocument<TodoDocumentShape>;

const todoSchema = new Schema<TodoDocumentShape>(
  {
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 140,
    },
    description: {
      type: String,
      default: "",
      trim: true,
      maxlength: 2000,
    },
    completed: {
      type: Boolean,
      default: false,
      index: true,
    },
    priority: {
      type: String,
      enum: ["low", "medium", "high"],
      default: "medium",
      index: true,
    },
    dueDate: {
      type: Date,
      default: null,
      index: true,
    },
    tags: {
      type: [String],
      default: [],
      index: true,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

todoSchema.index({ createdAt: -1 });

export const TodoModel =
  (mongoose.models.Todo as mongoose.Model<TodoDocumentShape> | undefined) ??
  mongoose.model<TodoDocumentShape>("Todo", todoSchema);

export function toTodoDto(doc: TodoDocument): TodoDto {
  return {
    id: doc._id.toString(),
    title: doc.title,
    description: doc.description ?? "",
    completed: Boolean(doc.completed),
    priority: doc.priority,
    dueDate: doc.dueDate ? doc.dueDate.toISOString() : null,
    tags: Array.isArray(doc.tags) ? doc.tags : [],
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export function getMongooseDbState(
  readyState: number = mongoose.connection.readyState
): DbState {
  switch (readyState) {
    case 1:
      return "connected";
    case 2:
      return "connecting";
    case 3:
      return "disconnecting";
    default:
      return "disconnected";
  }
}
