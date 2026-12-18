const { randomUUID } = require("node:crypto");

class Message {
  constructor({
    id,
    chatId,
    role,
    content,
    timestamp,
    parentMessageId = null,
    metadata = {}
  }) {
    this.id = id || randomUUID();
    this.chatId = chatId || randomUUID();
    this.role = role || "user";
    this.content = content || "";
    this.timestamp = timestamp || Date.now();
    this.parentMessageId = parentMessageId;
    this.metadata = metadata;
  }

  reply(content, options = {}) {
    if (typeof content !== "string" || !content.trim()) {
      throw new TypeError("El contenido de la respuesta no es válido.");
    }

    return new Message({
      id: randomUUID(),
      chatId: this.chatId,
      role: "assistant",
      content: content.trim(),
      timestamp: Date.now(),
      parentMessageId: this.id,
      metadata: options.metadata || {}
    });
  }

  toJSON() {
    return {
      id: this.id,
      chatId: this.chatId,
      role: this.role,
      content: this.content,
      timestamp: this.timestamp,
      parentMessageId: this.parentMessageId,
      metadata: this.metadata
    };
  }

  static fromJSON(data) {
    return new Message(data);
  }
}

module.exports = Message;
