import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import request from "supertest";
import { createApp } from "../app.js";
import { getMongooseDbState } from "../models/todo.model.js";
import type {
  BulkPatchInput,
  CreateTodoInput,
  DbState,
  PatchTodoInput,
  ReplaceTodoInput,
  TodoDto,
  TodoListQuery,
} from "../schemas/todo.schemas.js";
import { sortTodos, type TodoListResult, type TodoRepository } from "../services/todo.service.js";

class InMemoryTodoRepository implements TodoRepository {
  private items: TodoDto[] = [];
  private seq = 1;

  private nextObjectId(): string {
    return (this.seq++).toString(16).padStart(24, "0");
  }

  async list(query: TodoListQuery): Promise<TodoListResult> {
    const filtered = this.items.filter((item) => {
      if (query.status === "active" && item.completed) return false;
      if (query.status === "completed" && !item.completed) return false;
      if (query.priority !== "all" && item.priority !== query.priority) return false;
      if (query.tag && !item.tags.includes(query.tag)) return false;
      if (query.search) {
        const needle = query.search.toLowerCase();
        const hay = `${item.title} ${item.description} ${item.tags.join(" ")}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });

    const sorted = sortTodos(filtered, query.sort);
    const start = (query.page - 1) * query.limit;
    const paged = sorted.slice(start, start + query.limit);

    const allTags = Array.from(new Set(this.items.flatMap((t) => t.tags))).sort((a, b) =>
      a.localeCompare(b)
    );

    return {
      items: paged,
      meta: {
        total: filtered.length,
        page: query.page,
        limit: query.limit,
        totalPages: Math.max(1, Math.ceil(filtered.length / query.limit)),
        counts: {
          all: this.items.length,
          active: this.items.filter((t) => !t.completed).length,
          completed: this.items.filter((t) => t.completed).length,
          highPriority: this.items.filter((t) => !t.completed && t.priority === "high").length,
        },
        tags: allTags,
      },
    };
  }

  async findById(id: string): Promise<TodoDto | null> {
    return this.items.find((t) => t.id === id) ?? null;
  }

  async create(input: CreateTodoInput): Promise<TodoDto> {
    const now = new Date(Date.now() + this.seq).toISOString();
    const created: TodoDto = {
      id: this.nextObjectId(),
      title: input.title,
      description: input.description,
      completed: false,
      priority: input.priority,
      dueDate: input.dueDate,
      tags: input.tags,
      createdAt: now,
      updatedAt: now,
    };
    this.items.push(created);
    return created;
  }

  async replace(id: string, input: ReplaceTodoInput): Promise<TodoDto | null> {
    const idx = this.items.findIndex((t) => t.id === id);
    if (idx === -1) return null;
    const prev = this.items[idx]!;
    const updated: TodoDto = {
      ...prev,
      title: input.title,
      description: input.description,
      completed: input.completed,
      priority: input.priority,
      dueDate: input.dueDate,
      tags: input.tags,
      updatedAt: new Date(Date.now() + 1000).toISOString(),
    };
    this.items[idx] = updated;
    return updated;
  }

  async patch(id: string, input: PatchTodoInput): Promise<TodoDto | null> {
    const idx = this.items.findIndex((t) => t.id === id);
    if (idx === -1) return null;
    const prev = this.items[idx]!;
    const updated: TodoDto = {
      ...prev,
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.completed !== undefined ? { completed: input.completed } : {}),
      ...(input.priority !== undefined ? { priority: input.priority } : {}),
      ...(input.dueDate !== undefined ? { dueDate: input.dueDate } : {}),
      ...(input.tags !== undefined ? { tags: input.tags } : {}),
      updatedAt: new Date(Date.now() + 1000).toISOString(),
    };
    this.items[idx] = updated;
    return updated;
  }

  async bulkPatch(
    input: BulkPatchInput
  ): Promise<{ matchedCount: number; modifiedCount: number }> {
    let matchedCount = 0;
    let modifiedCount = 0;

    this.items = this.items.map((item) => {
      if (input.ids && !input.ids.includes(item.id)) return item;
      matchedCount++;
      if (item.completed !== input.completed) {
        modifiedCount++;
        return { ...item, completed: input.completed };
      }
      return item;
    });

    return { matchedCount, modifiedCount };
  }

  async deleteById(id: string): Promise<boolean> {
    const before = this.items.length;
    this.items = this.items.filter((t) => t.id !== id);
    return this.items.length < before;
  }

  async deleteCompleted(): Promise<{ deletedCount: number }> {
    const before = this.items.length;
    this.items = this.items.filter((t) => !t.completed);
    return { deletedCount: before - this.items.length };
  }
}

describe("Cadence Todo API", () => {
  let repo: InMemoryTodoRepository;
  let dbState: DbState;
  let app: ReturnType<typeof createApp>;

  beforeEach(() => {
    repo = new InMemoryTodoRepository();
    dbState = "connected";
    app = createApp({
      repository: repo,
      getDbState: () => dbState,
      corsOrigins: ["http://localhost:3000", "https://cadence-todo-client.vercel.app"],
    });
  });

  it("returns health status and maps mongoose readyState values", async () => {
    const okRes = await request(app).get("/api/v1/health");
    assert.equal(okRes.status, 200);
    assert.equal(okRes.body.success, true);
    assert.equal(okRes.body.data.status, "ok");
    assert.equal(okRes.body.data.dbState, "connected");

    dbState = "disconnected";
    const degradedRes = await request(app).get("/api/v1/health");
    assert.equal(degradedRes.status, 200);
    assert.equal(degradedRes.body.data.status, "degraded");

    assert.equal(getMongooseDbState(0), "disconnected");
    assert.equal(getMongooseDbState(1), "connected");
    assert.equal(getMongooseDbState(2), "connecting");
    assert.equal(getMongooseDbState(3), "disconnecting");
  });

  it("supports full CRUD lifecycle (POST, GET, PUT, PATCH, DELETE)", async () => {
    const createRes = await request(app)
      .post("/api/v1/todos")
      .set("Origin", "https://cadence-todo-client.vercel.app")
      .send({
        title: "Ship Railway backend",
        description: "Deploy Express + Mongo",
        priority: "high",
        dueDate: "2026-12-10",
        tags: ["api", "railway", "api"],
      });

    assert.equal(createRes.status, 201);
    assert.equal(
      createRes.headers["access-control-allow-origin"],
      "https://cadence-todo-client.vercel.app"
    );
    assert.equal(createRes.body.success, true);
    assert.equal(createRes.body.data.title, "Ship Railway backend");
    assert.equal(createRes.body.data.description, "Deploy Express + Mongo");
    assert.equal(createRes.body.data.completed, false);
    assert.equal(createRes.body.data.priority, "high");
    assert.equal(createRes.body.data.dueDate, "2026-12-10T00:00:00.000Z");
    assert.deepEqual(createRes.body.data.tags, ["api", "railway"]);

    const id = createRes.body.data.id as string;

    const getRes = await request(app).get(`/api/v1/todos/${id}`);
    assert.equal(getRes.status, 200);
    assert.equal(getRes.body.data.id, id);

    const patchRes = await request(app)
      .patch(`/api/v1/todos/${id}`)
      .send({ completed: true });
    assert.equal(patchRes.status, 200);
    assert.equal(patchRes.body.data.completed, true);

    const putRes = await request(app)
      .put(`/api/v1/todos/${id}`)
      .send({
        title: "Shipped Railway backend",
        description: "Connected to Vercel",
        completed: false,
        priority: "medium",
        dueDate: null,
        tags: ["vercel"],
      });
    assert.equal(putRes.status, 200);
    assert.equal(putRes.body.data.title, "Shipped Railway backend");
    assert.equal(putRes.body.data.completed, false);
    assert.equal(putRes.body.data.priority, "medium");
    assert.equal(putRes.body.data.dueDate, null);
    assert.deepEqual(putRes.body.data.tags, ["vercel"]);

    const deleteRes = await request(app).delete(`/api/v1/todos/${id}`);
    assert.equal(deleteRes.status, 200);
    assert.deepEqual(deleteRes.body.data, { id });

    const afterDelete = await request(app).get(`/api/v1/todos/${id}`);
    assert.equal(afterDelete.status, 404);
    assert.equal(afterDelete.body.error.code, "TODO_NOT_FOUND");
  });

  it("filters, sorts, computes counts/tags, and handles bulk & clear completed", async () => {
    await request(app).post("/api/v1/todos").send({
      title: "Low priority task",
      priority: "low",
      tags: ["docs"],
    });
    await request(app).post("/api/v1/todos").send({
      title: "Urgent API fix",
      priority: "high",
      dueDate: "2026-12-05",
      tags: ["api", "urgent"],
    });

    const listRes = await request(app)
      .get("/api/v1/todos")
      .query({ status: "all", priority: "all", sort: "priority" });

    assert.equal(listRes.status, 200);
    assert.deepEqual(
      listRes.body.data.map((t: TodoDto) => t.title),
      ["Urgent API fix", "Low priority task"]
    );
    assert.deepEqual(listRes.body.meta.counts, {
      all: 2,
      active: 2,
      completed: 0,
      highPriority: 1,
    });
    assert.deepEqual(listRes.body.meta.tags, ["api", "docs", "urgent"]);

    const searchRes = await request(app)
      .get("/api/v1/todos")
      .query({ search: "urgent", tag: "api" });
    assert.equal(searchRes.status, 200);
    assert.equal(searchRes.body.data.length, 1);

    const bulkRes = await request(app)
      .patch("/api/v1/todos/bulk")
      .send({ completed: true });
    assert.equal(bulkRes.status, 200);
    assert.deepEqual(bulkRes.body.data, { matchedCount: 2, modifiedCount: 2 });

    const clearRes = await request(app).delete("/api/v1/todos/completed");
    assert.equal(clearRes.status, 200);
    assert.deepEqual(clearRes.body.data, { deletedCount: 2 });
  });

  it("returns structured 400 validation errors for bad payloads and invalid ids", async () => {
    const emptyTitle = await request(app).post("/api/v1/todos").send({ title: "   " });
    assert.equal(emptyTitle.status, 400);
    assert.equal(emptyTitle.body.success, false);
    assert.equal(emptyTitle.body.error.code, "VALIDATION_ERROR");

    const badId = await request(app).get("/api/v1/todos/not-an-object-id");
    assert.equal(badId.status, 400);
    assert.equal(badId.body.error.code, "VALIDATION_ERROR");

    const emptyPatch = await request(app)
      .patch("/api/v1/todos/000000000000000000000001")
      .send({});
    assert.equal(emptyPatch.status, 400);
  });
});
