# Agent Runner Service

Automated bug-fix pipeline — receives rich bug reports, uses an OpenAI-spec AI API to
analyze repository code and generate fixes, then opens a Pull Request on GitHub via a
GitHub App.

## Architecture

```
Bug Report ──▶ POST /fix ──▶ Pipeline (async)
                  │
                  ├─ 1. GitHub App Auth (JWT → installation token)
                  ├─ 2. Clone repository
                  ├─ 3. Read & prioritize source files
                  ├─ 4. Format bug context into prompt
                  ├─ 5. Call AI (OpenAI-spec API)
                  ├─ 6. Confidence & fixes gate
                  ├─ 7. Apply code fixes
                  ├─ 8. Commit & push new branch
                  └─ 9. Open Pull Request
                  
GET /fix/:jobId/status ──▶ Poll for result
```

---

## Prerequisites

- **Node.js 20+**
- **A GitHub App** (see setup below)
- **An AI API key** for any OpenAI-spec provider

---

## GitHub App Setup

1. Go to **GitHub → Settings → Developer settings → GitHub Apps → New GitHub App**.
2. Set the following permissions:
   | Permission | Access |
   |---|---|
   | **Repository → Contents** | Read & Write |
   | **Repository → Pull requests** | Read & Write |
   | **Repository → Issues** | Read & Write (for labels) |
   | **Repository → Metadata** | Read-only |
3. Generate a **private key** (.pem file).  
   Save it in the project root (or wherever `GITHUB_PRIVATE_KEY_PATH` points).
4. **Install the App** on the target organization/repositories.  
   Note the **Installation ID** from the URL (used in the bug payload).
5. Note your **App ID** from the App settings page.

---

## Environment Configuration

Copy the template and fill in your values:

```bash
cp .env.example .env
```

### OpenAI

```env
AI_API_KEY=sk-proj-...
AI_BASE_URL=https://api.openai.com/v1
AI_MODEL=gpt-4o
```

### Anthropic (OpenAI-compatible endpoint)

```env
AI_API_KEY=sk-ant-...
AI_BASE_URL=https://api.anthropic.com/v1
AI_MODEL=claude-opus-4-6
```

### Groq

```env
AI_API_KEY=gsk_...
AI_BASE_URL=https://api.groq.com/openai/v1
AI_MODEL=llama-3.3-70b-versatile
```

### Azure OpenAI

```env
AI_API_KEY=your-azure-key
AI_BASE_URL=https://your-resource.openai.azure.com/openai/deployments/your-deployment/
AI_MODEL=gpt-4o
```

> **Note:** Switch providers by changing only env vars — zero code changes required.

---

## Running Locally

```bash
# Install dependencies
npm install

# Copy environment template
cp .env.example .env
# Edit .env with your values

# Place your GitHub App private key
cp ~/Downloads/your-app.private-key.pem ./github-app.private-key.pem

# Start in development mode (auto-reload)
npm run dev

# Or start in production mode
npm start
```

The server starts on the port specified in `.env` (default: `8000`).

---

## API Reference

### `GET /health`

Liveness check.

```bash
curl http://localhost:8000/health
```

```json
{ "status": "ok", "version": "1.0.0" }
```

---

### `POST /fix`

Submit a bug report. Returns immediately with a job ID (HTTP 202).

```bash
curl -X POST http://localhost:8000/fix \
  -H "Content-Type: application/json" \
  -d @test-payload.json
```

**Response (202):**

```json
{
  "job_id": "f47ac10b-58cc-4372-a567-0e02b2c3d479",
  "status": "queued"
}
```

**Validation error (422):**

```json
{
  "error": "Validation failed",
  "details": { ... }
}
```

#### Payload Schema

| Field | Type | Required | Default |
|---|---|---|---|
| `bug_id` | string | ✅ | — |
| `repo` | string (`owner/repo`) | ✅ | — |
| `installation_id` | integer | ✅ | — |
| `default_branch` | string | ❌ | `"main"` |
| `console_logs` | string | ❌ | `""` |
| `network_logs` | array of objects | ❌ | `[]` |
| `steps` | array of strings | ❌ | `[]` |
| `screenshot_url` | string | ❌ | `""` |
| `video_analysis` | string | ❌ | `""` |
| `audio_transcription` | string | ❌ | `""` |

---

### `GET /fix/:jobId/status`

Poll the status of a submitted job.

```bash
curl http://localhost:8000/fix/f47ac10b-58cc-4372-a567-0e02b2c3d479/status
```

**Response (200):**

```json
{
  "job_id": "f47ac10b-58cc-4372-a567-0e02b2c3d479",
  "status": "completed",
  "pr_url": "https://github.com/acme-corp/web-app/pull/42",
  "error": null,
  "reason": null,
  "created_at": "2025-03-16T10:00:00.000Z",
  "updated_at": "2025-03-16T10:01:30.000Z"
}
```

**Possible `status` values:**  
`queued` → `running` → `completed` | `failed` | `skipped`

---

### `POST /webhook/github`

Receives GitHub webhook events. Verifies HMAC SHA-256 signature.

Configure in your GitHub App settings:
- **Webhook URL:** `https://your-domain.com/webhook/github`
- **Content type:** `application/json`
- **Secret:** same as `GITHUB_WEBHOOK_SECRET` in `.env`
- **Events:** Pull requests

---

## Exposing Localhost for Webhooks

Use [ngrok](https://ngrok.com/) to expose your local server:

```bash
# Install ngrok (if not already installed)
# https://ngrok.com/download

# Expose port 8000
ngrok http 8000
```

Copy the `https://xxxx.ngrok-free.app` URL and set it as your GitHub App's
webhook URL:

```
https://xxxx.ngrok-free.app/webhook/github
```

---

## Pipeline Behavior

| Step | What Happens |
|---|---|
| Auth | Generates GitHub App JWT → exchanges for installation token |
| Clone | Clones the repo into a temp directory |
| Read | Walks source files, prioritizes by keyword match, caps at 150 KB |
| Format | Structures bug context into markdown sections |
| AI Call | Sends context + code to AI, expects JSON with fixes |
| Gate | Skips PR if confidence is `low` or no fixes returned |
| Apply | Writes fixed files (with path-traversal protection) |
| Push | Commits to `auto-fix/bug-{id}-{date}` branch |
| PR | Opens pull request with detailed body and `auto-fix` label |
| Cleanup | Removes temp directory (always, via `finally`) |

---

## Project Structure

```
agent-runner/
├── .env.example
├── package.json
├── README.md
├── test-payload.json
├── src/
│   ├── index.js              # Express entry point
│   ├── config.js             # Env validation (zod)
│   ├── logger.js             # Pino logger
│   ├── errors.js             # Custom error classes
│   ├── pipeline.js           # 12-step orchestrator
│   ├── core/
│   │   └── jobStore.js       # In-memory job Map
│   ├── routes/
│   │   ├── fix.js            # POST /fix, GET /fix/:jobId/status
│   │   ├── webhook.js        # POST /webhook/github
│   │   └── health.js         # GET /health
│   └── services/
│       ├── githubAuth.js     # GitHub App JWT + token
│       ├── githubOps.js      # Clone, read, commit, push, PR
│       ├── agent.js          # AI analysis call
│       └── payloadFormatter.js
```

---

## License

MIT
