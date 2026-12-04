import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  MONGO_URI: z.string().trim().min(1).optional(),
  MONGODB_URI: z.string().trim().min(1).optional(),
  MONGO_URL: z.string().trim().min(1).optional(),
  CORS_ORIGIN: z
    .string()
    .default("http://localhost:3000,https://cadence-todo-client.vercel.app"),
});

export interface AppEnv {
  nodeEnv: "development" | "test" | "production";
  port: number;
  mongoUri: string;
  corsOrigins: string[];
}

export function loadEnv(source: NodeJS.ProcessEnv = process.env): AppEnv {
  const parsed = envSchema.parse(source);
  const mongoUri = parsed.MONGO_URI ?? parsed.MONGODB_URI ?? parsed.MONGO_URL;

  if (!mongoUri) {
    throw new Error(
      "Missing MongoDB connection string: set MONGO_URI, MONGODB_URI, or MONGO_URL."
    );
  }

  const corsOrigins = parsed.CORS_ORIGIN.split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  return {
    nodeEnv: parsed.NODE_ENV,
    port: parsed.PORT,
    mongoUri,
    corsOrigins,
  };
}
