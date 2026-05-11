import { Router } from "express";
import { listInstallations, getInstallationId } from "../core/installationStore.js";
import { lookupInstallationId } from "../services/githubAuth.js";
import logger from "../logger.js";

const router = Router();

// ---------------------------------------------------------------------------
// GET /installations — list all known installations
// ---------------------------------------------------------------------------
router.get("/", (_req, res) => {
  const all = listInstallations();
  return res.json({ count: all.length, installations: all });
});

// ---------------------------------------------------------------------------
// GET /installations/:owner — look up installation ID for a specific owner
// ---------------------------------------------------------------------------
router.get("/:owner", async (req, res) => {
  const { owner } = req.params;

  try {
    const installationId = await lookupInstallationId(owner);
    return res.json({ owner, installation_id: installationId });
  } catch (err) {
    logger.warn({ step: "installation_lookup", owner, err }, "Installation lookup failed");
    return res.status(404).json({
      error: "Installation not found",
      message: `No GitHub App installation found for "${owner}". Make sure the app is installed on that account.`,
    });
  }
});

export default router;
