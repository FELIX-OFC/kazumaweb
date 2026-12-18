const { randomUUID } = require("node:crypto");

const MAX_MESSAGES = 100;
const SESSION_TTL = 24 * 60 * 60 * 1000;

class Conversation {
  constructor(options = {}) {
    this.id = options.id || randomUUID();
    this.messages = options.messages || [];
    this.createdAt = options.createdAt || Date.now();
    this.updatedAt = Date.now();
    this.metadata = options.metadata || {};
  }

  addMessage(message) {
    const entry = typeof message.toJSON === "function"
      ? message.toJSON()
      : message;

    this.messages.push(entry);

    if (this.messages.length > MAX_MESSAGES) {
      this.messages = this.messages.slice(-MAX_MESSAGES);
    }

    this.updatedAt = Date.now();

    return entry;
  }

  getMessage(messageId) {
    return this.messages.find(message => message.id === messageId) || null;
  }

  getHistory(limit = MAX_MESSAGES) {
    const safeLimit = Math.max(
      1,
      Math.min(Number(limit) || MAX_MESSAGES, MAX_MESSAGES)
    );

    return this.messages.slice(-safeLimit);
  }

  updateMessage(messageId, updates = {}) {
    const index = this.messages.findIndex(
      message => message.id === messageId
    );

    if (index === -1) return null;

    this.messages[index] = {
      ...this.messages[index],
      ...updates,
      id: messageId
    };

    this.updatedAt = Date.now();

    return this.messages[index];
  }

  removeMessage(messageId) {
    const index = this.messages.findIndex(
      message => message.id === messageId
    );

    if (index === -1) return false;

    this.messages.splice(index, 1);
    this.updatedAt = Date.now();

    return true;
  }

  clear() {
    this.messages = [];
    this.updatedAt = Date.now();
  }

  isExpired() {
    return Date.now() - this.updatedAt > SESSION_TTL;
  }

  toJSON() {
    return {
      id: this.id,
      messages: this.messages,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt,
      metadata: this.metadata
    };
  }

  static fromJSON(data) {
    return new Conversation(data);
  }
}

const conversations = new Map();

function create(options = {}) {
  const conversation = new Conversation(options);

  conversations.set(conversation.id, conversation);

  return conversation;
}

function get(id) {
  if (!id) return null;

  const conversation = conversations.get(id);

  if (!conversation) return null;

  if (conversation.isExpired()) {
    conversations.delete(id);
    return null;
  }

  return conversation;
}

function getOrCreate(id) {
  return get(id) || create({ id });
}

function remove(id) {
  return conversations.delete(id);
}

function cleanup() {
  for (const [id, conversation] of conversations) {
    if (conversation.isExpired()) {
      conversations.delete(id);
    }
  }
}

module.exports = {
  Conversation,
  create,
  get,
  getOrCreate,
  remove,
  cleanup
};
