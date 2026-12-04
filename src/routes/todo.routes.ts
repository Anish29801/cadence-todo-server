import { Router, type NextFunction, type Request, type Response } from "express";
import { AppError } from "../middleware/error-handler.js";
import {
  bulkPatchInputSchema,
  createTodoInputSchema,
  objectIdParamSchema,
  patchTodoInputSchema,
  replaceTodoInputSchema,
  todoListQuerySchema,
} from "../schemas/todo.schemas.js";
import type { TodoRepository } from "../services/todo.service.js";

function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<void>
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    void fn(req, res, next).catch(next);
  };
}

export function createTodoRouter(repository: TodoRepository): Router {
  const router = Router();

  router.get(
    "/",
    asyncHandler(async (req, res) => {
      const query = todoListQuerySchema.parse(req.query);
      const result = await repository.list(query);
      res.status(200).json({
        success: true,
        data: result.items,
        meta: result.meta,
      });
    })
  );

  // Register static sub-routes before `/:id` so they are never treated as an ID.
  router.patch(
    "/bulk",
    asyncHandler(async (req, res) => {
      const input = bulkPatchInputSchema.parse(req.body);
      const result = await repository.bulkPatch(input);
      res.status(200).json({
        success: true,
        data: result,
      });
    })
  );

  router.delete(
    "/completed",
    asyncHandler(async (_req, res) => {
      const result = await repository.deleteCompleted();
      res.status(200).json({
        success: true,
        data: result,
      });
    })
  );

  router.get(
    "/:id",
    asyncHandler(async (req, res) => {
      const { id } = objectIdParamSchema.parse(req.params);
      const todo = await repository.findById(id);
      if (!todo) {
        throw new AppError(404, "TODO_NOT_FOUND", `Task "${id}" was not found`);
      }
      res.status(200).json({
        success: true,
        data: todo,
      });
    })
  );

  router.post(
    "/",
    asyncHandler(async (req, res) => {
      const input = createTodoInputSchema.parse(req.body);
      const created = await repository.create(input);
      res.status(201).json({
        success: true,
        data: created,
      });
    })
  );

  router.put(
    "/:id",
    asyncHandler(async (req, res) => {
      const { id } = objectIdParamSchema.parse(req.params);
      const input = replaceTodoInputSchema.parse(req.body);
      const updated = await repository.replace(id, input);
      if (!updated) {
        throw new AppError(404, "TODO_NOT_FOUND", `Task "${id}" was not found`);
      }
      res.status(200).json({
        success: true,
        data: updated,
      });
    })
  );

  router.patch(
    "/:id",
    asyncHandler(async (req, res) => {
      const { id } = objectIdParamSchema.parse(req.params);
      const input = patchTodoInputSchema.parse(req.body);
      const updated = await repository.patch(id, input);
      if (!updated) {
        throw new AppError(404, "TODO_NOT_FOUND", `Task "${id}" was not found`);
      }
      res.status(200).json({
        success: true,
        data: updated,
      });
    })
  );

  router.delete(
    "/:id",
    asyncHandler(async (req, res) => {
      const { id } = objectIdParamSchema.parse(req.params);
      const deleted = await repository.deleteById(id);
      if (!deleted) {
        throw new AppError(404, "TODO_NOT_FOUND", `Task "${id}" was not found`);
      }
      res.status(200).json({
        success: true,
        data: { id },
      });
    })
  );

  return router;
}
