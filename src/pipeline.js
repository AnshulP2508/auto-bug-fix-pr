import fs from "node:fs";
import path from "node:path";
import { getInstallationToken, lookupInstallationId } from "./services/githubAuth.js";
import { cloneRepo, readRepoFiles, commitAndPush, openPullRequest } from "./services/githubOps.js";
import { formatBugContext } from "./services/payloadFormatter.js";
import { analyzeAndFix } from "./services/agent.js";
import { updateJob } from "./core/jobStore.js";
import logger from "./logger.js";

// ---------------------------------------------------------------------------
// Run the full bug-fix pipeline
// ---------------------------------------------------------------------------

/**
 * @param {string} jobId
 * @param {object} payload — validated bug payload
 */
export async function runPipeline(jobId, payload) {
  const { bug_id: bugId, repo } = payload;
  const defaultBranch = payload.default_branch || "main";

  let tmpDir = null;

  try {
    // STEP 1 — Mark running
    await updateJob(jobId, { status: "running" });
    logger.info({ jobId, bugId, step: "pipeline" }, "Pipeline started");

    // STEP 2 — Resolve installation ID (from payload or auto-lookup)
    let installationId = payload.installation_id;
    if (!installationId) {
      logger.info({ jobId, bugId, step: "github_auth" }, `No installation_id provided — resolving from repo "${repo}"`);
      installationId = await lookupInstallationId(repo);
    }

    // STEP 3 — GitHub App auth
    logger.info({ jobId, bugId, step: "github_auth" }, "Acquiring installation token");
    const token = await getInstallationToken(installationId);

    // STEP 3 — Clone repository
    logger.info({ jobId, bugId, step: "clone_repo" }, `Cloning ${repo}`);
    tmpDir = await cloneRepo(repo, token);

    // STEP 4 — Read source files
    logger.info({ jobId, bugId, step: "read_files" }, "Reading repository files");
    const fileMap = readRepoFiles(tmpDir, payload.console_logs);

    // STEP 5 — Format bug context
    logger.info({ jobId, bugId, step: "format_payload" }, "Formatting bug context");
    const bugContext = formatBugContext(payload);

    // STEP 6 — AI agent call
    logger.info({ jobId, bugId, step: "agent_call" }, "Calling AI agent for analysis");
    const result = await analyzeAndFix(bugContext, fileMap, bugId);

    // STEP 7 — Confidence gate
    if (result.confidence === "low") {
      const reason = "Agent confidence too low to auto-fix";
      await updateJob(jobId, { status: "skipped", reason });
      logger.info({ jobId, bugId, step: "agent_call" }, reason);
      return;
    }

    // STEP 8 — Fixes gate
    if (!result.fixes || result.fixes.length === 0) {
      const reason = "Agent returned no file fixes";
      await updateJob(jobId, { status: "skipped", reason });
      logger.info({ jobId, bugId, step: "agent_call" }, reason);
      return;
    }

    // STEP 9 — Apply fixes
    logger.info({ jobId, bugId, step: "apply_fixes" }, `Applying ${result.fixes.length} fix(es)`);
    for (const fix of result.fixes) {
      const resolvedPath = path.resolve(tmpDir, fix.file);

      // Path traversal guard
      if (!resolvedPath.startsWith(tmpDir)) {
        logger.warn(
          { jobId, bugId, step: "apply_fixes", file: fix.file },
          "Skipping file — path traversal detected",
        );
        continue;
      }

      if (!fs.existsSync(resolvedPath)) {
        logger.warn(
          { jobId, bugId, step: "apply_fixes", file: fix.file },
          "Skipping file — does not exist in repo",
        );
        continue;
      }

      fs.writeFileSync(resolvedPath, fix.content, "utf8");
      logger.info({ jobId, bugId, step: "apply_fixes", file: fix.file }, "File patched");
    }

    // STEP 10 — Commit and push
    const timestamp = Date.now();
    const branchName = `auto-fix/bug-${bugId}-${timestamp}`;
    const commitMessage = `fix(auto): resolve ${bugId} - ${result.root_cause}`;

    logger.info({ jobId, bugId, step: "commit_push" }, `Pushing branch ${branchName}`);
    await commitAndPush(tmpDir, repo, branchName, commitMessage, token);

    // STEP 11 — Open Pull Request
    logger.info({ jobId, bugId, step: "open_pr" }, "Opening pull request");
    const prUrl = await openPullRequest(repo, token, {
      bugId,
      branchName,
      defaultBranch,
      rootCause: result.root_cause,
      summary: result.summary,
      confidence: result.confidence,
      payload,
    });

    // STEP 12 — Done
    await updateJob(jobId, { status: "completed", prUrl });
    logger.info({ jobId, bugId, step: "pipeline", prUrl }, "Pipeline completed successfully");
  } catch (err) {
    await updateJob(jobId, { status: "failed", error: err.message });
    logger.error(
      { jobId, bugId, step: "pipeline", errorName: err.name, err },
      `Pipeline failed: ${err.message}`,
    );
  } finally {
    // STEP 12 (always) — Cleanup temp dir
    if (tmpDir) {
      try {
        fs.rmSync(tmpDir, { recursive: true, force: true });
        logger.info({ jobId, bugId, step: "cleanup" }, "Temp directory cleaned up");
      } catch (cleanupErr) {
        logger.warn({ jobId, bugId, step: "cleanup", err: cleanupErr }, "Temp dir cleanup failed");
      }
    }
  }
}
