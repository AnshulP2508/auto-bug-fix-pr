// ---------------------------------------------------------------------------
// Formats the bug payload into a structured prompt string for the AI agent
// ---------------------------------------------------------------------------

/**
 * @param {object} payload — validated bug payload
 * @returns {string} formatted markdown-like context
 */
export function formatBugContext(payload) {
  const sections = [];

  sections.push(`## Console Logs\n${payload.console_logs || "N/A"}`);

  sections.push(
    `## Network Logs\n${
      payload.network_logs?.length
        ? JSON.stringify(payload.network_logs, null, 2)
        : "N/A"
    }`,
  );

  sections.push(
    `## Reproduction Steps\n${
      payload.steps?.length
        ? payload.steps.map((s, i) => `${i + 1}. ${s}`).join("\n")
        : "N/A"
    }`,
  );

  sections.push(`## Screenshot URL\n${payload.screenshot_url || "N/A"}`);

  sections.push(`## Video Analysis\n${payload.video_analysis || "N/A"}`);

  sections.push(`## User Description\n${payload.audio_transcription || "N/A"}`);

  return sections.join("\n\n");
}
