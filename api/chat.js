const { randomUUID } = require("node:crypto");

const apiHandler = require("./api");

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

  try {
    const body = req.body || {};
    const { action } = body;

    if (action !== "init" && action !== "chat") {
      return res.status(400).json({
        error: "No pude procesar tu solicitud. Acción no válida."
      });
    }

    if (action === "chat") {
      const hasPrompt = typeof body.prompt === "string" && body.prompt.trim().length > 0;
      const hasImage = Boolean(body.imageBase64 || body.imageUrl);
      if (!hasPrompt && !hasImage) {
        return res.status(400).json({
          error: "Escribe un mensaje o envía una imagen para hablar con Lyria."
        });
      }
    }

    return await apiHandler(req, res);
  } catch (error) {
    if (!res.headersSent) {
      return res.status(500).json({
        error: "Hubo un fallo al comunicarse con Lyria. Inténtalo de nuevo en unos momentos."
      });
    }

    if (!res.writableEnded && !res.destroyed) {
      writeSSE(res, {
        error: "Hubo un fallo al comunicarse con Lyria. Inténtalo de nuevo en unos momentos.",
        done: true
      });
      return res.end();
    }
  }
};
