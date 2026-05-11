// ---------------------------------------------------------------------------
// OpenAPI 3.0 specification for the Agent Runner API
// ---------------------------------------------------------------------------

const swaggerSpec = {
  openapi: "3.0.3",
  info: {
    title: "Agent Runner API",
    version: "1.0.0",
    description:
      "Automated bug-fix agent — receives bug reports with rich context, " +
      "uses AI to analyze and fix code, and opens Pull Requests via a GitHub App.",
  },
  servers: [
    {
      url: "{server_url}",
      description: "Local development",
      variables: {
        server_url: {
          default: "http://localhost:8000",
          description: "Base URL",
        },
      },
    },
  ],
  tags: [
    { name: "Fix", description: "Bug-fix pipeline operations" },
    { name: "Installations", description: "GitHub App installation management" },
    { name: "Webhook", description: "GitHub webhook receiver" },
    { name: "Health", description: "Service health" },
  ],

  paths: {
    // -----------------------------------------------------------------------
    // POST /fix
    // -----------------------------------------------------------------------
    "/fix": {
      post: {
        tags: ["Fix"],
        summary: "Submit a bug report for automated fixing",
        description:
          "Validates the payload, creates a job, and kicks off the fix pipeline " +
          "asynchronously. Returns immediately with a 202 and a job ID.",
        operationId: "createFix",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/BugPayload" },
            },
          },
        },
        responses: {
          202: {
            description: "Job accepted and queued",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/JobAccepted" },
              },
            },
          },
          422: {
            description: "Validation failed",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ValidationError" },
              },
            },
          },
        },
      },
    },

    // -----------------------------------------------------------------------
    // GET /fix/{jobId}/status
    // -----------------------------------------------------------------------
    "/fix/{jobId}/status": {
      get: {
        tags: ["Fix"],
        summary: "Get job status",
        description: "Retrieve the current status of a previously submitted fix job.",
        operationId: "getJobStatus",
        parameters: [
          {
            name: "jobId",
            in: "path",
            required: true,
            description: "UUID of the job returned by POST /fix",
            schema: { type: "string", format: "uuid" },
          },
        ],
        responses: {
          200: {
            description: "Job status",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/JobStatus" },
              },
            },
          },
          404: {
            description: "Job not found",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/Error" },
              },
            },
          },
        },
      },
    },

    // -----------------------------------------------------------------------
    // POST /webhook/github
    // -----------------------------------------------------------------------
    "/webhook/github": {
      post: {
        tags: ["Webhook"],
        summary: "GitHub webhook receiver",
        description:
          "Receives GitHub webhook events. Verifies the HMAC-SHA256 signature " +
          "using the configured webhook secret before processing. Handles " +
          "`installation` (created/deleted) and `pull_request` (closed/merged) events.",
        operationId: "githubWebhook",
        parameters: [
          {
            name: "X-Hub-Signature-256",
            in: "header",
            required: true,
            description: "HMAC-SHA256 signature of the raw request body",
            schema: { type: "string" },
          },
          {
            name: "X-GitHub-Event",
            in: "header",
            required: true,
            description: "GitHub event type (e.g. pull_request)",
            schema: { type: "string" },
          },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                description: "GitHub webhook event payload (varies by event type)",
              },
            },
          },
        },
        responses: {
          200: {
            description: "Webhook processed",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    ok: { type: "boolean", example: true },
                  },
                },
              },
            },
          },
          400: {
            description: "Invalid JSON body",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/Error" },
              },
            },
          },
          401: {
            description: "Missing or invalid signature",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/Error" },
              },
            },
          },
        },
      },
    },

    // -----------------------------------------------------------------------
    // GET /installations
    // -----------------------------------------------------------------------
    "/installations": {
      get: {
        tags: ["Installations"],
        summary: "List all known installations",
        description:
          "Returns all GitHub App installations currently stored in memory. " +
          "Installations are captured automatically via the webhook when users install the app.",
        operationId: "listInstallations",
        responses: {
          200: {
            description: "List of installations",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/InstallationList" },
              },
            },
          },
        },
      },
    },

    // -----------------------------------------------------------------------
    // GET /installations/{owner}
    // -----------------------------------------------------------------------
    "/installations/{owner}": {
      get: {
        tags: ["Installations"],
        summary: "Look up installation ID for an owner",
        description:
          "Resolves the installation ID for a GitHub user or org. Checks " +
          "the in-memory store first, then falls back to the GitHub API.",
        operationId: "getInstallation",
        parameters: [
          {
            name: "owner",
            in: "path",
            required: true,
            description: "GitHub user or organization login",
            schema: { type: "string" },
          },
        ],
        responses: {
          200: {
            description: "Installation found",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/InstallationLookup" },
              },
            },
          },
          404: {
            description: "Installation not found",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/Error" },
              },
            },
          },
        },
      },
    },

    // -----------------------------------------------------------------------
    // GET /health
    // -----------------------------------------------------------------------
    "/health": {
      get: {
        tags: ["Health"],
        summary: "Liveness check",
        description: "Returns a simple JSON indicating the service is alive.",
        operationId: "healthCheck",
        responses: {
          200: {
            description: "Service is healthy",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    status:  { type: "string", example: "ok" },
                    version: { type: "string", example: "1.0.0" },
                  },
                },
              },
            },
          },
        },
      },
    },
  },

  // -------------------------------------------------------------------------
  // Shared schemas
  // -------------------------------------------------------------------------
  components: {
    schemas: {
      NetworkLog: {
        type: "object",
        required: ["url", "method", "status"],
        properties: {
          url:           { type: "string", example: "https://api.example.com/users" },
          method:        { type: "string", example: "GET" },
          status:        { type: "integer", example: 500 },
          request_body:  { description: "Arbitrary request body", nullable: true },
          response_body: { description: "Arbitrary response body", nullable: true },
        },
        additionalProperties: true,
      },

      BugPayload: {
        type: "object",
        required: ["bug_id", "repo"],
        properties: {
          bug_id:              { type: "string", minLength: 1, example: "bug-123" },
          repo:                { type: "string", minLength: 1, example: "owner/repo" },
          installation_id:     { type: "integer", example: 12345678, description: "Optional — auto-resolved from repo owner if omitted" },
          default_branch:      { type: "string", default: "main", example: "main" },
          console_logs:        { type: "string", default: "", example: "Error: foo is not defined" },
          network_logs: {
            type: "array",
            items: { $ref: "#/components/schemas/NetworkLog" },
            default: [],
          },
          steps: {
            type: "array",
            items: { type: "string" },
            default: [],
            example: ["Click login button", "Enter credentials"],
          },
          screenshot_url:      { type: "string", default: "", example: "https://cdn.example.com/screenshot.png" },
          video_analysis:      { type: "string", default: "" },
          audio_transcription: { type: "string", default: "" },
        },
      },

      JobAccepted: {
        type: "object",
        properties: {
          job_id: { type: "string", format: "uuid", example: "a1b2c3d4-e5f6-7890-abcd-ef1234567890" },
          status: { type: "string", example: "queued" },
        },
      },

      JobStatus: {
        type: "object",
        properties: {
          job_id:     { type: "string", format: "uuid" },
          status:     { type: "string", enum: ["queued", "running", "done", "failed", "skipped"], example: "done" },
          pr_url:     { type: "string", nullable: true, example: "https://github.com/owner/repo/pull/42" },
          error:      { type: "string", nullable: true },
          reason:     { type: "string", nullable: true },
          created_at: { type: "string", format: "date-time" },
          updated_at: { type: "string", format: "date-time" },
        },
      },

      ValidationError: {
        type: "object",
        properties: {
          error:   { type: "string", example: "Validation failed" },
          details: { type: "object", description: "Zod flattened error output" },
        },
      },

      Error: {
        type: "object",
        properties: {
          error: { type: "string", example: "Job not found" },
        },
      },

      InstallationList: {
        type: "object",
        properties: {
          count: { type: "integer", example: 2 },
          installations: {
            type: "array",
            items: {
              type: "object",
              properties: {
                owner:          { type: "string", example: "acme-corp" },
                installationId: { type: "integer", example: 12345678 },
                installedAt:    { type: "string", format: "date-time" },
              },
            },
          },
        },
      },

      InstallationLookup: {
        type: "object",
        properties: {
          owner:           { type: "string", example: "acme-corp" },
          installation_id: { type: "integer", example: 12345678 },
        },
      },
    },
  },
};

export default swaggerSpec;
