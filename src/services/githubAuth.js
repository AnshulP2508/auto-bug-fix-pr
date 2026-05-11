import fs from "node:fs";
import jwt from "jsonwebtoken";
import axios from "axios";
import { GITHUB_CONFIG } from "../config.js";
import { GitHubAuthError } from "../errors.js";
import { getInstallationId, saveInstallation } from "../core/installationStore.js";
import logger from "../logger.js";

// ---------------------------------------------------------------------------
// Generate a short-lived JWT for the GitHub App
// ---------------------------------------------------------------------------
export function generateAppJWT() {
  let privateKey;
  try {
    privateKey = fs.readFileSync(GITHUB_CONFIG.privateKeyPath, "utf8");
  } catch (err) {
    throw new GitHubAuthError(`Failed to read private key: ${err.message}`);
  }

  const now = Math.floor(Date.now() / 1000);

  const payload = {
    iat: now - 60,   // issued 60 s in the past to cover clock drift
    exp: now + 540,  // expires in 9 minutes (GitHub max is 10)
    iss: GITHUB_CONFIG.appId,
  };

  try {
    return jwt.sign(payload, privateKey, { algorithm: "RS256" });
  } catch (err) {
    throw new GitHubAuthError(`Failed to sign JWT: ${err.message}`);
  }
}

// ---------------------------------------------------------------------------
// Exchange App JWT for an installation-scoped access token
// ---------------------------------------------------------------------------
export async function getInstallationToken(installationId) {
  const appJwt = generateAppJWT();

  try {
    const { data } = await axios.post(
      `https://api.github.com/app/installations/${installationId}/access_tokens`,
      {},
      {
        headers: {
          Authorization: `Bearer ${appJwt}`,
          Accept: "application/vnd.github+json",
        },
      },
    );

    logger.info({ step: "github_auth" }, "Installation token acquired");
    return data.token;
  } catch (err) {
    const status = err.response?.status;
    const msg = err.response?.data?.message || err.message;
    throw new GitHubAuthError(`Failed to get installation token (HTTP ${status}): ${msg}`);
  }
}

// ---------------------------------------------------------------------------
// Look up installation ID for a GitHub owner (user or org)
// Checks the in-memory store first, then falls back to the GitHub API.
// ---------------------------------------------------------------------------
export async function lookupInstallationId(ownerOrRepo) {
  // Extract owner from "owner/repo" format if needed
  const owner = ownerOrRepo.includes("/")
    ? ownerOrRepo.split("/")[0]
    : ownerOrRepo;

  // 1. Check in-memory store
  const cached = getInstallationId(owner);
  if (cached) {
    logger.info({ step: "github_auth", owner }, "Installation ID found in store");
    return cached;
  }

  // 2. Fall back to GitHub API
  const appJwt = generateAppJWT();

  try {
    const { data } = await axios.get(
      `https://api.github.com/users/${owner}/installation`,
      {
        headers: {
          Authorization: `Bearer ${appJwt}`,
          Accept: "application/vnd.github+json",
        },
      },
    );

    // Cache for future use
    saveInstallation(owner, data.id);
    logger.info(
      { step: "github_auth", owner, installationId: data.id },
      "Installation ID resolved via GitHub API and cached",
    );
    return data.id;
  } catch (err) {
    const status = err.response?.status;
    const msg = err.response?.data?.message || err.message;
    throw new GitHubAuthError(
      `Could not find installation for "${owner}" (HTTP ${status}): ${msg}`,
    );
  }
}
