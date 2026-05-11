import { Router } from "express";
import { v4 as uuidv4 } from "uuid";
import { z } from "zod";
import { createJob, getJob } from "../core/jobStore.js";
import { runPipeline } from "../pipeline.js";
import logger from "../logger.js";

const router = Router();

// ---------------------------------------------------------------------------
// Zod schema for the incoming bug payload
// ---------------------------------------------------------------------------
const networkLogSchema = z.object({
  url:           z.string(),
  method:        z.string(),
  status:        z.number(),
  request_body:  z.any().optional(),
  response_body: z.any().optional(),
}).passthrough();

const bugPayloadSchema = z.object({
  bug_id:              z.string().min(1),
  repo:                z.string().min(1),
  installation_id:     z.number().int().optional(),
  default_branch:      z.string().optional().default("main"),
  console_logs:        z.string().optional().default(""),
  network_logs:        z.array(networkLogSchema).optional().default([]),
  steps:               z.array(z.string()).optional().default([]),
  screenshot_url:      z.string().optional().default(""),
  video_analysis:      z.string().optional().default(""),
  audio_transcription: z.string().optional().default(""),
});

// ---------------------------------------------------------------------------
// POST /fix — accept bug payload, kick off pipeline, return 202
// ---------------------------------------------------------------------------
router.post("/", async (req, res) => {
  const parsed = bugPayloadSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(422).json({
      error: "Validation failed",
      details: parsed.error.flatten(),
    });
  }

  const payload = parsed.data;
  const jobId = uuidv4();

  await createJob(jobId, payload.bug_id);

  // Fire-and-forget — do NOT await
  runPipeline(jobId, payload).catch((err) => {
    logger.error({ jobId, err }, "Unhandled pipeline error");
  });

  logger.info({ jobId, bugId: payload.bug_id }, "Job queued");

  return res.status(202).json({ job_id: jobId, status: "queued" });
});

// ---------------------------------------------------------------------------
// GET /fix/:jobId/status — retrieve job status
// ---------------------------------------------------------------------------
router.get("/:jobId/status", async (req, res) => {
  const job = await getJob(req.params.jobId);

  if (!job) {
    return res.status(404).json({ error: "Job not found" });
  }

  return res.json({
    job_id:     job.jobId,
    status:     job.status,
    pr_url:     job.prUrl,
    error:      job.error,
    reason:     job.reason,
    created_at: job.createdAt,
    updated_at: job.updatedAt,
  });
});

export default router;
