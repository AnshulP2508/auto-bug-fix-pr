// ---------------------------------------------------------------------------
// Custom error classes for structured pipeline error handling
// ---------------------------------------------------------------------------

export class GitHubAuthError extends Error {
  constructor(message) {
    super(message);
    this.name = "GitHubAuthError";
  }
}

export class GitHubAPIError extends Error {
  constructor(message, status) {
    super(message);
    this.name = "GitHubAPIError";
    this.status = status;
  }
}

export class GitOperationError extends Error {
  constructor(message) {
    super(message);
    this.name = "GitOperationError";
  }
}

export class AgentError extends Error {
  constructor(message) {
    super(message);
    this.name = "AgentError";
  }
}

export class PipelineError extends Error {
  constructor(message) {
    super(message);
    this.name = "PipelineError";
  }
}
