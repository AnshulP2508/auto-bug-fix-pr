import OpenAI from "openai";
import { AI_CONFIG } from "../config.js";
import { AgentError } from "../errors.js";
import logger from "../logger.js";

// ---------------------------------------------------------------------------
// OpenAI-spec client — works with any compatible provider
// ---------------------------------------------------------------------------
const client = new OpenAI({
  apiKey: AI_CONFIG.apiKey,
  baseURL: AI_CONFIG.baseURL,
});

// ---------------------------------------------------------------------------
// System prompt for the bug-fix agent
// ---------------------------------------------------------------------------
const SYSTEM_PROMPT = `You are an expert software engineer specializing in bug diagnosis and automated code fixes.

You will receive:
1. A bug report with console errors, network logs, reproduction steps, and other context.
2. The source code of the repository.

Your task:
- Identify the root cause of the bug.
- Produce the complete fixed version of every file that needs to change.
- Return ONLY a JSON object with no markdown fences, no backticks, no extra text.

Required JSON structure:
{
  "root_cause": "One sentence root cause",
  "summary": "What you changed and why",
  "confidence": "high | medium | low",
  "fixes": [
    {
      "file": "relative/path/to/file.js",
      "content": "COMPLETE fixed file content — not a diff"
    }
  ]
}`;

// ---------------------------------------------------------------------------
// Main analysis function
// ---------------------------------------------------------------------------

/**
 * Send bug context and repo code to the AI and parse a structured JSON response.
 * Retries once if the initial response is not valid JSON.
 *
 * @param {string} bugContext  — formatted bug report
 * @param {object} fileMap     — { "path/file.js": "content" }
 * @param {string} bugId      — for logging
 * @returns {Promise<object>}  — parsed { root_cause, summary, confidence, fixes }
 */
export async function analyzeAndFix(bugContext, fileMap, bugId) {
  const codeBlock = Object.entries(fileMap)
    .map(([filePath, content]) => `--- FILE: ${filePath} ---\n${content}`)
    .join("\n\n");

  const userPrompt = `## Bug Report\n${bugContext}\n\n## Repository Code\n${codeBlock}\n\nReturn ONLY a valid JSON object. No markdown fences. No explanation. Exact structure:\n{\n  "root_cause": "One sentence root cause",\n  "summary": "What you changed and why",\n  "confidence": "high | medium | low",\n  "fixes": [\n    {\n      "file": "relative/path/to/file.js",\n      "content": "COMPLETE fixed file content not a diff"\n    }\n  ]\n}`;

  const messages = [
    { role: "system", content: SYSTEM_PROMPT },
    { role: "user", content: userPrompt },
  ];

  // First attempt
  logger.info({ jobId: bugId, step: "agent_call" }, "Sending analysis request to AI");

  let rawContent = await callAI(messages);
  let parsed = tryParse(rawContent);

  if (parsed) return parsed;

  // Retry once with an explicit nudge
  logger.warn(
    { jobId: bugId, step: "agent_call" },
    "First AI response was not valid JSON — retrying",
  );

  messages.push({ role: "assistant", content: rawContent });
  messages.push({
    role: "user",
    content:
      "Your previous response was not valid JSON. Return ONLY the raw JSON object with no markdown, no backticks, no extra text.",
  });

  rawContent = await callAI(messages);
  parsed = tryParse(rawContent);

  if (parsed) return parsed;

  throw new AgentError("Failed to parse AI response after retry");
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function callAI(messages) {
  const response = await client.chat.completions.create({
    model: AI_CONFIG.model,
    messages,
    temperature: 0,
    max_tokens: 8096,
  });

  return response.choices[0].message.content;
}

function tryParse(raw) {
  try {
    // Strip potential markdown fences the model may have added despite instructions
    const cleaned = raw
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();

    return JSON.parse(cleaned);
  } catch {
    return null;
  }
}
