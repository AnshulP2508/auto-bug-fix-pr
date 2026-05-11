import { Router } from "express";
import crypto from "node:crypto";
import { GITHUB_CONFIG } from "../config.js";
import { saveInstallation, removeInstallation } from "../core/installationStore.js";
import logger from "../logger.js";

const router = Router();

// ---------------------------------------------------------------------------
// POST /webhook/github — GitHub webhook receiver with HMAC verification
// ---------------------------------------------------------------------------
router.post("/", (req, res) => {
  const signatureHeader = req.headers["x-hub-signature-256"];

  if (!signatureHeader) {
    logger.warn({ step: "webhook" }, "Missing X-Hub-Signature-256 header");
    return res.status(401).json({ error: "Missing signature" });
  }

  // req.body is a raw Buffer thanks to the middleware in index.js
  const rawBody = req.body;

  const expected = "sha256=" +
    crypto
      .createHmac("sha256", GITHUB_CONFIG.webhookSecret)
      .update(rawBody)
      .digest("hex");

  // Constant-time comparison to prevent timing attacks
  const sigBuffer = Buffer.from(signatureHeader, "utf8");
  const expBuffer = Buffer.from(expected, "utf8");

  if (sigBuffer.length !== expBuffer.length || !crypto.timingSafeEqual(sigBuffer, expBuffer)) {
    logger.warn({ step: "webhook" }, "Invalid webhook signature");
    return res.status(401).json({ error: "Invalid signature" });
  }

  // Parse the verified raw body
  let payload;
  try {
    payload = JSON.parse(rawBody.toString("utf8"));
  } catch {
    return res.status(400).json({ error: "Invalid JSON body" });
  }

  const event = req.headers["x-github-event"];

  // --- Handle installation events (app installed / uninstalled) -----------
  if (event === "installation") {
    const action = payload.action;
    const installationId = payload.installation?.id;
    const owner = payload.installation?.account?.login;

    if (action === "created" && owner && installationId) {
      saveInstallation(owner, installationId);
      logger.info(
        { step: "webhook", owner, installationId },
        `App installed on "${owner}" — stored installation mapping`,
      );
    } else if (action === "deleted" && owner) {
      removeInstallation(owner);
      logger.info(
        { step: "webhook", owner },
        `App uninstalled from "${owner}" — removed installation mapping`,
      );
    }
  }

  // --- Handle pull_request events ----------------------------------------
  if (event === "pull_request" && payload.action === "closed") {
    const pr = payload.pull_request;
    const repo = payload.repository?.full_name || "unknown";

    if (pr.merged) {
      logger.info(
        { step: "webhook", prNumber: pr.number, repo },
        `PR #${pr.number} merged in ${repo}`,
      );
    } else {
      logger.info(
        { step: "webhook", prNumber: pr.number, repo },
        `PR #${pr.number} closed without merge in ${repo}`,
      );
    }
  }

  return res.status(200).json({ ok: true });
});

export default router;

