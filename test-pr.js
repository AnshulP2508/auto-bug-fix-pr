// test-pr.js
import jwt from "jsonwebtoken";
import fs from "fs";
import os from "os";
import path from "path";
import axios from "axios";
import simpleGit from "simple-git";

const APP_ID          = "3103051";
const INSTALLATION_ID = "116712372";
const REPO            = "Madhav-Gohel/Covid-Tracker"; // e.g. "madhav/test-repo"
const DEFAULT_BRANCH  = "main";

// Step 1: Generate installation token
const privateKey = fs.readFileSync("./bug-fix-agent.2026-03-15.private-key.pem", "utf8");
const now = Math.floor(Date.now() / 1000);
const appJWT = jwt.sign(
  { iat: now - 60, exp: now + 540, iss: APP_ID },
  privateKey,
  { algorithm: "RS256" }
);

const tokenRes = await axios.post(
  `https://api.github.com/app/installations/${INSTALLATION_ID}/access_tokens`,
  {},
  { headers: { Authorization: `Bearer ${appJWT}`, Accept: "application/vnd.github+json" } }
);
const token = tokenRes.data.token;
console.log("Got installation token");

// Step 2: Clone the repo
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "agenttest-"));
const cloneUrl = `https://x-access-token:${token}@github.com/${REPO}.git`;
const git = simpleGit();
await git.clone(cloneUrl, tmpDir);
console.log("Cloned to", tmpDir);

// Step 3: Create a branch and a test file
const repoGit = simpleGit(tmpDir);
const branchName = `test/github-app-check-${Date.now()}`;
await repoGit.checkoutLocalBranch(branchName);

fs.writeFileSync(
  path.join(tmpDir, "AGENT_TEST.md"),
  `# Agent Test\n\nThis file was created by the GitHub App test script.\nTimestamp: ${new Date().toISOString()}\n`
);
console.log("Created test file");

// Step 4: Commit and push
await repoGit.add(".");
await repoGit.commit("test: verify GitHub App can push branches");
const remoteUrl = `https://x-access-token:${token}@github.com/${REPO}.git`;
await repoGit.addRemote("auth-origin", remoteUrl);
await repoGit.push("auth-origin", branchName);
console.log("Pushed branch:", branchName);

// Step 5: Open a Pull Request
const prRes = await axios.post(
  `https://api.github.com/repos/${REPO}/pulls`,
  {
    title: "[Test] GitHub App credential check",
    body: "This PR was auto-created by the test script to verify the GitHub App is set up correctly.\n\n**Safe to close and delete.**",
    head: branchName,
    base: DEFAULT_BRANCH,
    draft: false,
  },
  {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
    },
  }
);

console.log("PR opened successfully:", prRes.data.html_url);

// Step 6: Clean up temp directory
fs.rmSync(tmpDir, { recursive: true, force: true });
console.log("Cleaned up temp dir");