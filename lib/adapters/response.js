import { randomUUID } from "node:crypto";

export function createResponse({
  model = "lyria-standard",
  content = "",
  usage = null,
  finishReason = "stop",
  metadata = {}
} = {}) {
  return {
    id: `lyria_${randomUUID()}`,
    object: "lyria.message",
    created: Math.floor(Date.now() / 1000),
    model,
    message: {
      id: `msg_${randomUUID()}`,
      role: "assistant",
      content
    },
    finishReason,
    usage,
    metadata
  };
}

export function createErrorResponse(error) {
  return {
    id: `err_${randomUUID()}`,
    object: "lyria.error",
    success: false,
    error: {
      code: error.code || "INTERNAL_ERROR",
      message: error.message || "An unexpected error occurred."
    }
  };
}
