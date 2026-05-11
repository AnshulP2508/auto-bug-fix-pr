import express from "express";
import swaggerUi from "swagger-ui-express";
import { APP_CONFIG } from "./config.js";
import logger from "./logger.js";
import swaggerSpec from "./swagger.js";

import fixRouter from "./routes/fix.js";
import webhookRouter from "./routes/webhook.js";
import healthRouter from "./routes/health.js";
import installationsRouter from "./routes/installations.js";

const app = express();

// ---------------------------------------------------------------------------
// Middleware
// ---------------------------------------------------------------------------

// Webhook route needs raw body for HMAC verification — register BEFORE json()
app.use(
  "/webhook/github",
  express.raw({ type: "application/json" }),
);

// All other routes use parsed JSON
app.use(express.json());

// Request logging
app.use((req, _res, next) => {
  logger.info({ method: req.method, url: req.originalUrl }, "Incoming request");
  next();
});

// ---------------------------------------------------------------------------
// API Documentation
// ---------------------------------------------------------------------------
app.get("/api-docs.json", (_req, res) => {
  res.json(swaggerSpec);
});

app.use(
  "/api-docs",
  swaggerUi.serve,
  swaggerUi.setup(swaggerSpec, {
    explorer: true,
    swaggerOptions: {
      url: "/api-docs.json",
    },
  }),
);

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------
app.use("/fix", fixRouter);
app.use("/webhook/github", webhookRouter);
app.use("/health", healthRouter);
app.use("/installations", installationsRouter);

// ---------------------------------------------------------------------------
// Global error handler
// ---------------------------------------------------------------------------
app.use((err, _req, res, _next) => {
  logger.error({ err }, "Unhandled error");
  res.status(500).json({ error: "Internal server error" });
});

// ---------------------------------------------------------------------------
// Start server
// ---------------------------------------------------------------------------
app.listen(APP_CONFIG.port, () => {
  logger.info(
    { port: APP_CONFIG.port, env: APP_CONFIG.nodeEnv },
    `Server listening on port ${APP_CONFIG.port}`,
  );
});

export default app;
