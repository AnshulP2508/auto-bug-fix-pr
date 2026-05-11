import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { simpleGit } from "simple-git";
import axios from "axios";
import { AGENT_CONFIG } from "../config.js";
import { GitOperationError, GitHubAPIError } from "../errors.js";
import logger from "../logger.js";

// ---------------------------------------------------------------------------
// File extensions to include when reading source files
// ---------------------------------------------------------------------------
const INCLUDE_EXTENSIONS = new Set([
  ".js", ".ts", ".jsx", ".tsx", ".py", ".java",
  ".go", ".rb", ".php", ".cs", ".cpp", ".c",
]);

// Directories to skip during recursive walk
const SKIP_DIRS = new Set([
  ".git", "node_modules", "__pycache__", ".venv",
  "dist", "build", ".next", "coverage",
]);

const MAX_FILE_SIZE = 100 * 1024; // 100 KB

// ---------------------------------------------------------------------------
// Clone a repository into a temp directory
// ---------------------------------------------------------------------------
export async function cloneRepo(repo, token) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "agentfix-"));
  const cloneUrl = `https://x-access-token:${token}@github.com/${repo}.git`;

  try {
    const git = simpleGit();
    await git.clone(cloneUrl, tmpDir);
    logger.info({ step: "clone_repo" }, `Cloned ${repo} into temp dir`);
    return tmpDir;
  } catch (err) {
    // Clean up on failure
    fs.rmSync(tmpDir, { recursive: true, force: true });
    throw new GitOperationError(`Failed to clone ${repo}: ${err.message}`);
  }
}

// ---------------------------------------------------------------------------
// Recursively walk directory and gather source file contents
// ---------------------------------------------------------------------------
export function readRepoFiles(repoPath, consoleLogs = "") {
  const fileMap = {};
  const allFiles = [];

  walkDir(repoPath, repoPath, allFiles);

  // Extract keywords from console logs for prioritization
  const keywords = extractKeywords(consoleLogs);

  // Separate priority files (path matches a keyword) from the rest
  const priorityFiles = [];
  const otherFiles = [];

  for (const filePath of allFiles) {
    const relPath = path.relative(repoPath, filePath).replace(/\\/g, "/");
    if (keywords.some((kw) => relPath.toLowerCase().includes(kw.toLowerCase()))) {
      priorityFiles.push({ abs: filePath, rel: relPath });
    } else {
      otherFiles.push({ abs: filePath, rel: relPath });
    }
  }

  let totalChars = 0;
  const maxChars = AGENT_CONFIG.maxRepoContextChars;

  // Include priority files first
  for (const f of [...priorityFiles, ...otherFiles]) {
    if (totalChars >= maxChars) break;

    const content = fs.readFileSync(f.abs, "utf8");
    const remaining = maxChars - totalChars;

    if (content.length <= remaining) {
      fileMap[f.rel] = content;
      totalChars += content.length;
    } else {
      // Include partial content up to the cap
      fileMap[f.rel] = content.slice(0, remaining);
      totalChars += remaining;
    }
  }

  logger.info(
    { step: "read_files", fileCount: Object.keys(fileMap).length, totalChars },
    "Finished reading repo files",
  );

  return fileMap;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function walkDir(root, currentDir, results) {
  const entries = fs.readdirSync(currentDir, { withFileTypes: true });

  for (const entry of entries) {
    const fullPath = path.join(currentDir, entry.name);

    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) {
        walkDir(root, fullPath, results);
      }
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name);
      if (!INCLUDE_EXTENSIONS.has(ext)) continue;

      try {
        const stat = fs.statSync(fullPath);
        if (stat.size > MAX_FILE_SIZE) continue;
      } catch {
        continue;
      }

      results.push(fullPath);
    }
  }
}

function extractKeywords(consoleLogs) {
  if (!consoleLogs) return [];

  const tokens = consoleLogs.split(/[\s:.,;()\[\]{}<>"'`/\\]+/);
  const unique = [...new Set(tokens.filter((t) => t.length > 4))];
  return unique;
}

// ---------------------------------------------------------------------------
// Commit changes and push to a new branch
// ---------------------------------------------------------------------------
export async function commitAndPush(repoPath, repo, branchName, commitMessage, token) {
  const git = simpleGit(repoPath);

  try {
    await git.checkoutLocalBranch(branchName);
    await git.add(".");
    await git.commit(commitMessage);

    const remoteUrl = `https://x-access-token:${token}@github.com/${repo}.git`;
    await git.addRemote("auth-origin", remoteUrl);

    // Attempt to pull existing changes to avoid non-fast-forward issues
    try {
      await git.pull("auth-origin", branchName, ["--rebase"]);
    } catch (pullErr) {
      logger.info({ step: "commit_push", branchName }, "Remote branch not found or pull failed. Proceeding to push.");
    }

    await git.push("auth-origin", branchName);

    logger.info({ step: "commit_push", branchName }, "Pushed branch to remote");
  } catch (err) {
    throw new GitOperationError(`Commit/push failed: ${err.message}`);
  }
}

// ---------------------------------------------------------------------------
// Open a Pull Request via the GitHub API
// ---------------------------------------------------------------------------
export async function openPullRequest(repo, token, opts) {
  const {
    bugId, branchName, defaultBranch,
    rootCause, summary, confidence, payload,
  } = opts;

  const title = `[Auto-Fix] ${bugId}: ${rootCause}`;

  const consolePreview = (payload.console_logs || "").split("\n")[0] || "N/A";
  const networkPreview = payload.network_logs?.length
    ? `${payload.network_logs[0].method} ${payload.network_logs[0].url} → ${payload.network_logs[0].status}`
    : "N/A";
  const stepsPreview = (payload.steps || [])
    .slice(0, 3)
    .map((s, i) => `${i + 1}. ${s}`)
    .join("\n") || "N/A";

  const body = `## Automated Bug Fix

**Bug ID:** ${bugId}
**Confidence:** ${confidence}

## Root Cause
${rootCause}

## Changes Made
${summary}

## Bug Context Summary
- **Console error:** ${consolePreview}
- **Failed request:** ${networkPreview}
- **Steps:**
${stepsPreview}

---
> This PR was auto-generated by Bug Fix Agent.
> Review all changes carefully before merging.`;

  try {
    const { data: pr } = await axios.post(
      `https://api.github.com/repos/${repo}/pulls`,
      { title, body, head: branchName, base: defaultBranch, draft: false },
      {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/vnd.github+json",
        },
      },
    );

    logger.info({ step: "open_pr", prNumber: pr.number }, `PR #${pr.number} created`);

    // Attempt to add the "auto-fix" label — ignore errors if label doesn't exist
    try {
      await axios.post(
        `https://api.github.com/repos/${repo}/issues/${pr.number}/labels`,
        { labels: ["auto-fix"] },
        {
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: "application/vnd.github+json",
          },
        },
      );
    } catch {
      logger.warn({ step: "open_pr" }, "Could not add 'auto-fix' label (may not exist)");
    }

    return pr.html_url;
  } catch (err) {
    const status = err.response?.status;
    const msg = err.response?.data?.message || err.message;
    throw new GitHubAPIError(`Failed to open PR (HTTP ${status}): ${msg}`, status);
  }
}
