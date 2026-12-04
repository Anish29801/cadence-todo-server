import mongoose from "mongoose";
import { createApp } from "./app.js";
import { loadEnv } from "./config/env.js";
import { getMongooseDbState } from "./models/todo.model.js";
import { MongooseTodoRepository } from "./services/todo.service.js";

async function bootstrap(): Promise<void> {
  const env = loadEnv();

  await mongoose.connect(env.mongoUri, {
    serverSelectionTimeoutMS: 10000,
  });

  const app = createApp({
    repository: new MongooseTodoRepository(),
    getDbState: () => getMongooseDbState(),
    corsOrigins: env.corsOrigins,
  });

  const server = app.listen(env.port, "0.0.0.0", () => {
    console.log(
      `[cadence-todo-server] Listening on http://0.0.0.0:${env.port} (${env.nodeEnv})`
    );
  });

  const shutdown = async (signal: string) => {
    console.log(`[cadence-todo-server] Received ${signal}, shutting down...`);
    server.close(async () => {
      await mongoose.disconnect();
      process.exit(0);
    });
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

bootstrap().catch((err) => {
  console.error("[cadence-todo-server] Fatal startup error:", err);
  process.exit(1);
});
