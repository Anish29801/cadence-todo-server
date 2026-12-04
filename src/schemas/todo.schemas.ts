import { z } from "zod";

export const todoPrioritySchema = z.enum(["low", "medium", "high"]);
export type TodoPriority = z.infer<typeof todoPrioritySchema>;

export const todoStatusFilterSchema = z.enum(["all", "active", "completed"]);
export type TodoStatusFilter = z.infer<typeof todoStatusFilterSchema>;

export const todoPriorityFilterSchema = z.enum(["all", "low", "medium", "high"]);
export type TodoPriorityFilter = z.infer<typeof todoPriorityFilterSchema>;

export const todoSortOptionSchema = z.enum(["newest", "oldest", "dueDate", "priority"]);
export type TodoSortOption = z.infer<typeof todoSortOptionSchema>;

const dueDateInputSchema = z
  .union([z.string(), z.null()])
  .transform((value, ctx) => {
    if (value === null) return null;
    const trimmed = value.trim();
    if (!trimmed) return null;
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Invalid dueDate format",
      });
      return z.NEVER;
    }
    return parsed.toISOString();
  });

const tagsSchema = z
  .array(z.string().trim().min(1, "Tag cannot be empty").max(24, "Tag max 24 characters"))
  .max(8, "Max 8 tags allowed")
  .transform((tags) => Array.from(new Set(tags)));

export const createTodoInputSchema = z.object({
  title: z.string().trim().min(1, "Task title is required").max(140, "Max 140 characters"),
  description: z.string().trim().max(2000, "Max 2000 characters").optional().default(""),
  priority: todoPrioritySchema.default("medium"),
  dueDate: dueDateInputSchema.optional().default(null),
  tags: tagsSchema.optional().default([]),
});
export type CreateTodoInput = z.infer<typeof createTodoInputSchema>;

export const replaceTodoInputSchema = z.object({
  title: z.string().trim().min(1, "Task title is required").max(140, "Max 140 characters"),
  description: z.string().trim().max(2000, "Max 2000 characters"),
  completed: z.boolean(),
  priority: todoPrioritySchema,
  dueDate: dueDateInputSchema,
  tags: tagsSchema,
});
export type ReplaceTodoInput = z.infer<typeof replaceTodoInputSchema>;

export const patchTodoInputSchema = z
  .object({
    title: z.string().trim().min(1, "Task title is required").max(140, "Max 140 characters").optional(),
    description: z.string().trim().max(2000, "Max 2000 characters").optional(),
    completed: z.boolean().optional(),
    priority: todoPrioritySchema.optional(),
    dueDate: dueDateInputSchema.optional(),
    tags: tagsSchema.optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided for update",
  });
export type PatchTodoInput = z.infer<typeof patchTodoInputSchema>;

export const bulkPatchInputSchema = z.object({
  ids: z.array(z.string().regex(/^[a-fA-F0-9]{24}$/, "Invalid todo id")).optional(),
  completed: z.boolean(),
});
export type BulkPatchInput = z.infer<typeof bulkPatchInputSchema>;

export const todoListQuerySchema = z.object({
  status: todoStatusFilterSchema.default("all"),
  priority: todoPriorityFilterSchema.default("all"),
  tag: z.string().trim().optional().default(""),
  search: z.string().trim().optional().default(""),
  sort: todoSortOptionSchema.default("newest"),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type TodoListQuery = z.infer<typeof todoListQuerySchema>;

export const objectIdParamSchema = z.object({
  id: z.string().regex(/^[a-fA-F0-9]{24}$/, "Invalid todo id"),
});

export type DbState = "disconnected" | "connected" | "connecting" | "disconnecting";

export interface TodoDto {
  id: string;
  title: string;
  description: string;
  completed: boolean;
  priority: TodoPriority;
  dueDate: string | null;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

export interface TodoCounts {
  all: number;
  active: number;
  completed: number;
  highPriority: number;
}

export interface TodoListMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  counts: TodoCounts;
  tags: string[];
}
