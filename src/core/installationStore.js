// ---------------------------------------------------------------------------
// In-memory store: GitHub account/org → installation ID
// ---------------------------------------------------------------------------

/** @type {Map<string, { installationId: number, installedAt: string }>} */
const installations = new Map();

/**
 * Save (or update) an installation mapping.
 * @param {string} ownerLogin — GitHub account or org login (lowercase)
 * @param {number} installationId
 */
export function saveInstallation(ownerLogin, installationId) {
  installations.set(ownerLogin.toLowerCase(), {
    installationId,
    installedAt: new Date().toISOString(),
  });
}

/**
 * Remove an installation mapping (called on uninstall).
 * @param {string} ownerLogin
 */
export function removeInstallation(ownerLogin) {
  installations.delete(ownerLogin.toLowerCase());
}

/**
 * Look up a stored installation ID by owner login.
 * @param {string} ownerLogin
 * @returns {number | null}
 */
export function getInstallationId(ownerLogin) {
  const entry = installations.get(ownerLogin.toLowerCase());
  return entry ? entry.installationId : null;
}

/**
 * Return all stored installations as an array.
 * @returns {Array<{ owner: string, installationId: number, installedAt: string }>}
 */
export function listInstallations() {
  return Array.from(installations.entries()).map(([owner, data]) => ({
    owner,
    installationId: data.installationId,
    installedAt: data.installedAt,
  }));
}
