import { randomUUID } from "node:crypto";
import { LyriaError } from "../errors.js";

const VALID_ROLES = ["system", "user", "assistant"];

export function createMessage(data = {}) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new LyriaError("Invalid message format.", 400, "INVALID_MESSAGE");
  }

  const role = data.role || "user";

  if (!VALID_ROLES.includes(role)) {
    throw new LyriaError("Invalid message role.", 400, "INVALID_ROLE");
  }

  const content = data.content;

  if (
    typeof content !== "string" &&
    !Array.isArray(content)
  ) {
    throw new LyriaError("Message content must be a string or an array.", 400, "INVALID_CONTENT");
  }

  return {
    id: `msg_${randomUUID()}`,
    role,
    content,
    createdAt: new Date().toISOString()
  };
}

export function normalizeMessages(messages) {
  if (!Array.isArray(messages) || messages.length === 0) {
    throw new LyriaError("At least one message is required.", 400, "EMPTY_MESSAGES");
  }

  return messages.map(createMessage);
}

export function toProviderMessages(messages) {
  return messages.map(({ role, content }) => ({
    role,
    content
  }));
}
