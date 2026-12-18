const { randomUUID } = require("node:crypto");
const Message = require("../lib/message");

const MAX_MESSAGE_LENGTH = 50000;

function send(res, status, data) {
  return res.status(status).json(data);
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");

  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST, OPTIONS");

    return send(res, 405, {
      success: false,
      error: {
        code: "METHOD_NOT_ALLOWED",
        message: "Método no permitido."
      }
    });
  }

  try {
    const body = req.body || {};

    const content = typeof body.message === "string"
      ? body.message.trim()
      : typeof body.message?.content === "string"
        ? body.message.content.trim()
        : "";

    if (!content) {
      return send(res, 400, {
        success: false,
        error: {
          code: "EMPTY_MESSAGE",
          message: "El mensaje no puede estar vacío."
        }
      });
    }

    if (content.length > MAX_MESSAGE_LENGTH) {
      return send(res, 413, {
        success: false,
        error: {
          code: "MESSAGE_TOO_LONG",
          message: "El mensaje supera el límite permitido."
        }
      });
    }

    const chatId = typeof body.chatId === "string" && body.chatId.length <= 128
      ? body.chatId
      : randomUUID();

    const message = new Message({
      id: randomUUID(),
      chatId,
      role: "user",
      content,
      timestamp: Date.now(),
      metadata: {
        model: body.model || "lyria-1.0",
        source: "api"
      }
    });

    return send(res, 503, {
      success: false,
      error: {
        code: "ENGINE_NOT_CONNECTED",
        message: "El motor de conversación todavía no está conectado."
      },
      message: message.toJSON()
    });
  } catch {
    return send(res, 500, {
      success: false,
      error: {
        code: "INTERNAL_ERROR",
        message: "Error interno del servidor."
      }
    });
  }
};
