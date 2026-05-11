import "dotenv/config";
import { z } from "zod";

// ---------------------------------------------------------------------------
// Schema — validates all environment variables at startup
// ---------------------------------------------------------------------------
const envSchema = z.object({
  // GitHub App
  GITHUB_APP_ID:            z.string().min(1, "GITHUB_APP_ID is required"),
  GITHUB_PRIVATE_KEY_PATH:  z.string().min(1, "GITHUB_PRIVATE_KEY_PATH is required"),
  GITHUB_WEBHOOK_SECRET:    z.string().min(1, "GITHUB_WEBHOOK_SECRET is required"),

  // AI Provider
  AI_API_KEY:   z.string().min(1, "AI_API_KEY is required"),
  AI_BASE_URL:  z.string().url("AI_BASE_URL must be a valid URL"),
  AI_MODEL:     z.string().min(1, "AI_MODEL is required"),

  // Agent settings
  MAX_REPO_CONTEXT_CHARS: z
    .string()
    .default("150000")
    .transform(Number)
    .pipe(z.number().int().positive()),

  // App
  PORT:     z.string().default("8000").transform(Number).pipe(z.number().int().positive()),
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error("❌ Invalid environment variables:\n", parsed.error.format());
  process.exit(1);
}

const env = parsed.data;

// ---------------------------------------------------------------------------
// Exported config objects
// ---------------------------------------------------------------------------
export const GITHUB_CONFIG = {
  appId:          env.GITHUB_APP_ID,
  privateKeyPath: env.GITHUB_PRIVATE_KEY_PATH,
  webhookSecret:  env.GITHUB_WEBHOOK_SECRET,
};

export const AI_CONFIG = {
  apiKey:  env.AI_API_KEY,
  baseURL: env.AI_BASE_URL,
  model:   env.AI_MODEL,
};

export const AGENT_CONFIG = {
  maxRepoContextChars: env.MAX_REPO_CONTEXT_CHARS,
};

export const APP_CONFIG = {
  port:    env.PORT,
  nodeEnv: env.NODE_ENV,
  isDev:   env.NODE_ENV === "development",
};
