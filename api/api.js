const { randomUUID } = require("node:crypto");

const GROQ_API_KEY = process.env.GROQ_API_KEY || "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";
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || "AQ.Ab8RN6IVzTY8mgyZuEaPrCku1F_YT2WZ-VW-WqIbVmlnvJjWBw";

const GROQ_MODELS = [
  "openai/gpt-oss-120b",
  "openai/gpt-oss-20b",
  "llama-3.3-70b-versatile",
  "llama-3.1-8b-instant",
  "meta-llama/llama-4-maverick-17b-128e-instruct",
  "meta-llama/llama-4-scout-17b-16e-instruct",
  "moonshotai/kimi-k2-instruct",
  "qwen/qwen3-32b"
];

const GEMINI_MODELS = [
  "gemini-2.5-flash",
  "gemini-2.0-flash",
  "gemini-1.5-flash",
  "gemini-1.5-pro"
];

const IDENTITY_PROMPT = `Eres Lyria 1.0, la inteligencia artificial de NexTrial Labs Corporation. Tu nombre es Lyria. Tu fabricante es NexTrial Labs. Te creó NexTrial Labs, una empresa de inteligencia artificial creada por Anderson, un empresario dominicano. Anderson también te creó a ti. Tu modelo es Lyria 1.0. Tu versión es 1.0. Respondes siempre en español dominicano. Eres una IA conversacional de nivel competitivo.`;

const MAX_CONVERSATION_MESSAGES = 40;

const conversations = new Map();

function buildHistory(chatId) {
  const history = conversations.get(chatId) || [];
  return history.slice(-MAX_CONVERSATION_MESSAGES);
}

function pushHistory(chatId, role, content) {
  const history = conversations.get(chatId) || [];
  history.push({ role, content });
  if (history.length > MAX_CONVERSATION_MESSAGES) {
    history.splice(0, history.length - MAX_CONVERSATION_MESSAGES);
  }
  conversations.set(chatId, history);
}

function resolveRoute({ model, hasImage }) {
  if (model === "lyria-pro") return "pro";
  if (hasImage) return "gemini";
  return "groq";
}

function delay(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      const err = new Error("AbortError");
      err.name = "AbortError";
      return reject(err);
    }
    const timer = setTimeout(() => {
      if (signal) signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      const err = new Error("AbortError");
      err.name = "AbortError";
      reject(err);
    };
    if (signal) signal.addEventListener("abort", onAbort, { once: true });
  });
}

async function fetchWithTimeout(url, options, signal, timeoutMs = 120000) {
  const timeoutController = new AbortController();
  const onAbort = () => timeoutController.abort();
  if (signal) signal.addEventListener("abort", onAbort, { once: true });
  const timer = setTimeout(() => timeoutController.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: timeoutController.signal });
    return res;
  } catch (err) {
    if (err?.name === "AbortError" && signal?.aborted) {
      const e = new Error("AbortError");
      e.name = "AbortError";
      throw e;
    }
    throw err;
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener("abort", onAbort);
  }
}

async function callGroq({ prompt, imageBase64, imageUrl, signal, onDelta, chatId }) {
  if (!GROQ_API_KEY) {
    const err = new Error("Falta GROQ_API_KEY.");
    err.status = 500;
    throw err;
  }
  const history = buildHistory(chatId);
  const userParts = [{ type: "text", text: prompt }];
  if (imageBase64) {
    userParts.push({ type: "image_url", image_url: { url: `data:image/jpeg;base64,${imageBase64}` } });
  } else if (imageUrl) {
    userParts.push({ type: "image_url", image_url: { url: imageUrl } });
  }
  const messages = [
    { role: "system", content: IDENTITY_PROMPT },
    ...history,
    { role: "user", content: userParts }
  ];
  let lastError = null;
  for (const model of GROQ_MODELS) {
    try {
      const res = await fetchWithTimeout("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${GROQ_API_KEY}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model,
          stream: true,
          temperature: 0.7,
          max_completion_tokens: 8192,
          messages
        })
      }, signal);
      if (!res.ok) {
        const txt = await res.text().catch(() => "");
        if (res.status === 429 || res.status === 400 || res.status === 404) {
          lastError = new Error(`Groq ${model} falló: ${res.status} ${txt.slice(0, 200)}`);
          lastError.status = res.status;
          continue;
        }
        const err = new Error(`Groq falló: ${res.status} ${txt.slice(0, 300)}`);
        err.status = res.status;
        throw err;
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let full = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let idx;
        while ((idx = buffer.indexOf("\n\n")) !== -1) {
          const chunk = buffer.slice(0, idx);
          buffer = buffer.slice(idx + 2);
          const lines = chunk.split("\n");
          for (const line of lines) {
            const t = line.trim();
            if (!t.startsWith("data:")) continue;
            const data = t.slice(5).trim();
            if (data === "[DONE]") continue;
            try {
              const json = JSON.parse(data);
              const delta = json.choices?.[0]?.delta?.content || "";
              if (delta) {
                full += delta;
                if (onDelta) onDelta(delta);
              }
            } catch {}
          }
        }
      }
      if (!full.trim()) {
        lastError = new Error(`Groq ${model} devolvió respuesta vacía.`);
        continue;
      }
      pushHistory(chatId, "user", prompt);
      pushHistory(chatId, "assistant", full);
      return { response: full, model: "lyria-1.0" };
    } catch (err) {
      if (err?.name === "AbortError") throw err;
      lastError = err;
      if (err.status && err.status < 500 && err.status !== 429) continue;
    }
  }
  throw lastError || new Error("Groq no respondió.");
}

async function callGemini({ prompt, imageBase64, imageUrl, signal, onDelta, chatId, modelOverride }) {
  if (!GEMINI_API_KEY) {
    const err = new Error("Falta GEMINI_API_KEY.");
    err.status = 500;
    throw err;
  }
  const history = buildHistory(chatId);
  const contents = [];
  for (const m of history) {
    contents.push({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] });
  }
  const parts = [{ text: prompt }];
  if (imageBase64) {
    parts.push({ inlineData: { mimeType: "image/jpeg", data: imageBase64 } });
  } else if (imageUrl) {
    parts.push({ text: `Imagen: ${imageUrl}` });
  }
  contents.push({ role: "user", parts });
  let lastError = null;
  const models = modelOverride ? [modelOverride] : GEMINI_MODELS;
  for (const model of models) {
    try {
      const res = await fetchWithTimeout(`https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse&key=${GEMINI_API_KEY}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: IDENTITY_PROMPT }] },
          contents,
          generationConfig: { temperature: 0.7, maxOutputTokens: 8192 }
        })
      }, signal);
      if (!res.ok) {
        const txt = await res.text().catch(() => "");
        lastError = new Error(`Gemini ${model} falló: ${res.status} ${txt.slice(0, 300)}`);
        lastError.status = res.status;
        continue;
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let full = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let idx;
        while ((idx = buffer.indexOf("\n\n")) !== -1) {
          const chunk = buffer.slice(0, idx);
          buffer = buffer.slice(idx + 2);
          const lines = chunk.split("\n");
          for (const line of lines) {
            const t = line.trim();
            if (!t.startsWith("data:")) continue;
            const data = t.slice(5).trim();
            try {
              const json = JSON.parse(data);
              const parts2 = json.candidates?.[0]?.content?.parts || [];
              for (const p of parts2) {
                if (p.text) {
                  full += p.text;
                  if (onDelta) onDelta(p.text);
                }
              }
            } catch {}
          }
        }
      }
      if (!full.trim()) {
        lastError = new Error(`Gemini ${model} devolvió respuesta vacía.`);
        continue;
      }
      pushHistory(chatId, "user", prompt);
      pushHistory(chatId, "assistant", full);
      return { response: full, model: "lyria-1.0" };
    } catch (err) {
      if (err?.name === "AbortError") throw err;
      lastError = err;
    }
  }
  throw lastError || new Error("Gemini no respondió.");
}

async function runLyria({ action, prompt, chatId, model, imageBase64, imageUrl, auth, controller, onDelta }) {
  const signal = controller?.signal;
  if (action === "init") {
    return {
      auth: {
        chatId: randomUUID(),
        deviceId: null,
        cookie: "",
        chatReqToken: "",
        parentMessageId: null,
        conversationId: null
      }
    };
  }
  if (action !== "chat") {
    const err = new Error("Acción no válida.");
    err.status = 400;
    throw err;
  }
  const activeChatId = chatId || randomUUID();
  const hasImage = Boolean(imageBase64 || imageUrl);
  const route = resolveRoute({ model: model || "lyria-1.0", hasImage });
  let result;
  if (route === "groq") {
    result = await callGroq({ prompt, imageBase64, imageUrl, signal, onDelta, chatId: activeChatId });
  } else if (route === "gemini") {
    result = await callGemini({ prompt, imageBase64, imageUrl, signal, onDelta, chatId: activeChatId });
  } else {
    result = await callGroq({ prompt, imageBase64, imageUrl, signal, onDelta, chatId: activeChatId });
  }
  return {
    response: result.response,
    chatId: activeChatId,
    parentMessageId: randomUUID(),
    model: model || "lyria-1.0",
    auth: auth || null,
    incomplete: false
  };
}

module.exports = runLyria;
