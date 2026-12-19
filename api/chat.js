const { randomUUID } = require("node:crypto");

const runLyria = require("../lib/api");

function writeSSE(res, data) {
  if (res.writableEnded || res.destroyed) return false;
  return res.write(`data: ${JSON.stringify(data)}\n\n`);
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, max-age=0");
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST, OPTIONS");
    return res.status(405).json({ error: "Método no permitido." });
  }

  const controller = new AbortController();

  res.on("close", () => {
    if (!res.writableEnded && !controller.signal.aborted) {
      controller.abort();
    }
  });

  try {
    const body = req.body || {};
    const { action } = body;

    if (action !== "init" && action !== "chat") {
      return res.status(400).json({ error: "Acción no válida." });
    }

    if (action === "chat") {
      const hasPrompt = typeof body.prompt === "string" && body.prompt.trim().length > 0;
      const hasImage = Boolean(body.imageBase64 || body.imageUrl);
      if (!hasPrompt && !hasImage) {
        return res.status(400).json({ error: "Escribe un mensaje o envía una imagen para hablar con Lyria." });
      }
    }

    if (action === "init") {
      const result = await runLyria({ action, controller });
      return res.status(200).json(result);
    }

    const activeChatId = body.chatId || randomUUID();
    const assistantMessageId = randomUUID();

    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-store, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no"
    });

    if (typeof res.flushHeaders === "function") {
      res.flushHeaders();
    }

    const result = await runLyria({
      ...body,
      chatId: activeChatId,
      controller,
      onDelta: (delta) => {
        writeSSE(res, {
          delta,
          chatId: activeChatId,
          parentMessageId: assistantMessageId
        });
      }
    });

    writeSSE(res, {
      done: true,
      response: result.response,
      chatId: result.chatId || activeChatId,
      parentMessageId: result.parentMessageId || assistantMessageId,
      model: result.model,
      auth: result.auth,
      incomplete: result.incomplete
    });

    return res.end();
  } catch (error) {
    console.error("[chat.js]", error);
    if (controller.signal.aborted) {
      return;
    }
    const timeout = error?.name === "TimeoutError" || error?.name === "AbortError";
    const message = timeout ? "La solicitud tardó demasiado. Inténtalo de nuevo." : error?.message || "Error interno del servidor.";
    const status = error?.status >= 400 && error?.status < 600 ? error.status : 500;
    if (!res.headersSent) {
      return res.status(status).json({ error: message });
    }
    if (!res.writableEnded && !res.destroyed) {
      writeSSE(res, { error: message, done: true });
      return res.end();
    }
  }
};
