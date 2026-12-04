import cors, { type CorsOptions } from "cors";
import express, { type Express } from "express";
import helmet from "helmet";
import { errorHandler, notFoundHandler } from "./middleware/error-handler.js";
import { createHealthRouter } from "./routes/health.routes.js";
import { createTodoRouter } from "./routes/todo.routes.js";
import type { DbState } from "./schemas/todo.schemas.js";
import type { TodoRepository } from "./services/todo.service.js";

export interface CreateAppOptions {
  repository: TodoRepository;
  getDbState: () => DbState;
  corsOrigins: string[];
}

function isOriginAllowed(origin: string, allowedOrigins: string[]): boolean {
  if (allowedOrigins.includes("*")) return true;
  if (allowedOrigins.includes(origin)) return true;

  try {
    const parsed = new URL(origin);
    if (
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1") &&
      parsed.protocol === "http:"
    ) {
      return true;
    }
    if (
      parsed.protocol === "https:" &&
      parsed.hostname.endsWith(".vercel.app") &&
      parsed.hostname.startsWith("cadence-todo-client")
    ) {
      return true;
    }
  } catch {
    return false;
  }

  return false;
}

export function createApp(options: CreateAppOptions): Express {
  const app = express();

  const corsOptions: CorsOptions = {
    origin(origin, callback) {
      if (!origin || isOriginAllowed(origin, options.corsOrigins)) {
        callback(null, true);
        return;
      }
      callback(new Error(`Origin "${origin}" is not allowed by CORS`));
    },
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  };

  app.use(helmet());
  app.use(cors(corsOptions));
  app.use(express.json({ limit: "1mb" }));

  app.get("/", (_req, res) => {
    res.status(200).json({
      success: true,
      data: {
        service: "cadence-todo-server",
        status: "running",
        health: "/api/v1/health",
      },
    });
  });

  app.use(createHealthRouter(options.getDbState));
  app.use("/api/v1/todos", createTodoRouter(options.repository));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
