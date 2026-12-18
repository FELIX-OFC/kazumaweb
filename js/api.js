// Cliente mínimo para solicitudes POST a la API pública observada.
// No obtiene ni revela código del servidor: solo muestra la respuesta HTTP.
const DEFAULT_ENDPOINT = "https://nextrial-labs.vercel.app/api/chat";

export class LyriaAPI {
  constructor(endpoint = DEFAULT_ENDPOINT) {
    this.endpoint = endpoint;
  }

  async request(payload, { timeoutMs = 120000, onChunk = () => {} } = {}) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(this.endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: controller.signal
      });

      const contentType = response.headers.get("content-type") || "";
      const status = response.status;
      const statusText = response.statusText;

      // JSON convencional: conserva el texto exacto y además intenta parsearlo
      // para poder rellenar auth/chatId en el formulario.
      if (contentType.includes("application/json")) {
        const raw = await response.text();
        let json = null;
        try { json = JSON.parse(raw); } catch {}
        onChunk(raw);
        if (!response.ok) {
          throw new Error(`HTTP ${status}: ${raw || statusText}`);
        }
        return { status, statusText, contentType, raw, json };
      }

      // Respuesta en streaming (por ejemplo, eventos "data: ...").
      if (!response.body) {
        const raw = await response.text();
        onChunk(raw);
        if (!response.ok) throw new Error(`HTTP ${status}: ${raw}`);
        return { status, statusText, contentType, raw, json: null };
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let raw = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        const piece = decoder.decode(value, { stream: true });
        raw += piece;
        onChunk(piece);
      }
      const tail = decoder.decode();
      if (tail) {
        raw += tail;
        onChunk(tail);
      }

      if (!response.ok) throw new Error(`HTTP ${status}: ${raw || statusText}`);

      // Extrae JSON SSE solo para detectar auth/chatId; la salida visible
      // sigue siendo el texto crudo recibido.
      let json = null;
      for (const line of raw.split(/\r?\n/)) {
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        try {
          const parsed = JSON.parse(data);
          if (parsed && typeof parsed === "object") json = { ...(json || {}), ...parsed };
        } catch {}
      }

      return { status, statusText, contentType, raw, json };
    } finally {
      clearTimeout(timeout);
    }
  }
}
