import { Router } from "express";

const router = Router();

// ---------------------------------------------------------------------------
// GET /health — simple liveness check
// ---------------------------------------------------------------------------
router.get("/", (_req, res) => {
  res.json({ status: "ok", version: "1.0.0" });
});

export default router;
