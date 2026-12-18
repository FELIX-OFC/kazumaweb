export class LyriaError extends Error {
  constructor(message, status = 500, code = "INTERNAL_ERROR", details = null) {
    super(message);
    this.name = "LyriaError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function normalizeError(error) {
  if (error instanceof LyriaError) {
    return {
      status: error.status,
      body: {
        success: false,
        error: {
          code: error.code,
          message: error.message,
          details: error.details
        }
      }
    };
  }

  return {
    status: 500,
    body: {
      success: false,
      error: {
        code: "INTERNAL_ERROR",
        message: "An unexpected error occurred."
      }
    }
  };
}

export function sendError(res, error) {
  const normalized = normalizeError(error);

  return res.status(normalized.status).json(normalized.body);
}
