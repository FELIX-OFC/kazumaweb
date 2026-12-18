const { randomUUID } = require("node:crypto");
const crypto = require("node:crypto");
const runLyria = require("./api");

const SERVER_PRIVATE_B64 = process.env.LYRIA_SERVER_PRIVATE_B64 || "fEA/4upr50WGhN2lRy3kqWhMRZ2n4ZH/Y93Z2iiR2AA=";
const SERVER_PUBLIC_B64 = process.env.LYRIA_SERVER_PUBLIC_B64 || "BBnoe1gd0m4ck7V87nzSf6MCqFN5TxhnHCfSXm/my0TxKQPUxXBdhJj6rc11N+KLP9dxGqTlgfJ4/1FYjoB17XY=";

function b64ToBuf(b64) {
  return Buffer.from(b64, "base64");
}

function bufToB64(buf) {
  return Buffer.from(buf).toString("base64");
}

function getServerECDH() {
  const ecdh = crypto.createECDH("prime256v1");
  ecdh.setPrivateKey(b64ToBuf(SERVER_PRIVATE_B64));
  return ecdh;
}

function deriveSecret(clientPublicB64) {
  const ecdh = getServerECDH();
  const shared = ecdh.computeSecret(b64ToBuf(clientPublicB64));
  return shared;
}

function decryptText(secret, ivB64, dataB64) {
  const iv = b64ToBuf(ivB64);
  const full = b64ToBuf(dataB64);
  const tag = full.subarray(full.length - 16);
  const ct = full.subarray(0, full.length - 16);
  const decipher = crypto.createDecipheriv("aes-256-gcm", secret, iv);
  decipher.setAuthTag(tag);
  const pt = Buffer.concat([decipher.update(ct), decipher.final()]);
  return pt.toString("utf8");
}

function encryptText(secret, text) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", secret, iv);
  const ct = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  const full = Buffer.concat([ct, tag]);
  return { iv: bufToB64(iv), data: bufToB64(full) };
}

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

    if (action === "init") {
      const result = await runLyria({ action, controller });
      return res.status(200).json({
        ...result,
        serverPublicB64: SERVER_PUBLIC_B64
      });
    }

    let prompt = body.prompt || "";
    let secret = null;
    let encryptedMode = false;

    if (body.data && body.iv && body.ephemeralPublic) {
      if (!SERVER_PRIVATE_B64) {
        return res.status(500).json({ error: "Falta LYRIA_SERVER_PRIVATE_B64 en el servidor." });
      }
      secret = deriveSecret(body.ephemeralPublic);
      prompt = decryptText(secret, body.iv, body.data);
      encryptedMode = true;
    }

    const hasPrompt = typeof prompt === "string" && prompt.trim().length > 0;
    const hasImage = Boolean(body.imageBase64 || body.imageUrl);
    if (!hasPrompt && !hasImage) {
      return res.status(400).json({ error: "Escribe un mensaje o envía una imagen para hablar con Lyria." });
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
      prompt,
      chatId: activeChatId,
      controller,
      onDelta: (delta) => {
        if (encryptedMode && secret) {
          const enc = encryptText(secret, delta);
          writeSSE(res, {
            iv: enc.iv,
            data: enc.data,
            encrypted: true,
            chatId: activeChatId,
            parentMessageId: assistantMessageId
          });
        } else {
          writeSSE(res, {
            delta,
            chatId: activeChatId,
            parentMessageId: assistantMessageId
          });
        }
      }
    });

    if (encryptedMode && secret) {
      const enc = encryptText(secret, result.response || "");
      writeSSE(res, {
        done: true,
        iv: enc.iv,
        data: enc.data,
        encrypted: true,
        chatId: result.chatId || activeChatId,
        parentMessageId: result.parentMessageId || assistantMessageId,
        model: result.model,
        auth: result.auth,
        incomplete: result.incomplete
      });
    } else {
      writeSSE(res, {
        done: true,
        response: result.response,
        chatId: result.chatId || activeChatId,
        parentMessageId: result.parentMessageId || assistantMessageId,
        model: result.model,
        auth: result.auth,
        incomplete: result.incomplete
      });
    }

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
