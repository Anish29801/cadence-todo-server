import { Router } from "express";
import type { DbState } from "../schemas/todo.schemas.js";

export function createHealthRouter(getDbState: () => DbState): Router {
  const router = Router();

  const handleHealth = (_req: unknown, res: { status: (code: number) => { json: (body: unknown) => void } }) => {
    const dbState = getDbState();
    const status = dbState === "connected" ? "ok" : "degraded";

    res.status(200).json({
      success: true,
      data: {
        status,
        dbState,
        uptimeSeconds: Math.floor(process.uptime()),
        timestamp: new Date().toISOString(),
      },
    });
  };

  router.get("/api/v1/health", handleHealth);
  router.get("/api/health", handleHealth);
  router.get("/health", handleHealth);

  return router;
}
