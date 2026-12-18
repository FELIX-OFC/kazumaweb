import config from "../config.js";
import { LyriaError } from "../errors.js";

export async function runStandard(messages, options = {}) {
  const apiKey = process.env.GROQ_API_KEY;

  if (!apiKey) {
    throw new LyriaError(
      "Standard engine is not configured.",
      503,
      "ENGINE_NOT_CONFIGURED"
    );
  }

  const model = options.providerModel || process.env.STANDARD_MODEL || "llama-3.3-70b-versatile";

  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    config.unofficial.timeout
  );

  try {
    const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model,
        messages,
        temperature: options.temperature ?? 0.7,
        max_tokens: options.maxTokens ?? 4096,
        stream: false
      }),
      signal: controller.signal
    });

    const data = await response.json();

    if (!response.ok) {
      throw new LyriaError(
        data.error?.message || "Standard engine request failed.",
        response.status,
        "STANDARD_ENGINE_ERROR"
      );
    }

    return {
      content: data.choices?.[0]?.message?.content || "",
      finishReason: data.choices?.[0]?.finish_reason || "stop",
      usage: data.usage || null,
      provider: "standard"
    };
  } catch (error) {
    if (error instanceof LyriaError) {
      throw error;
    }

    throw new LyriaError(
      error.name === "AbortError"
        ? "Standard engine request timed out."
        : "Could not connect to the standard engine.",
      502,
      "STANDARD_CONNECTION_ERROR"
    );
  } finally {
    clearTimeout(timeout);
  }
}
