import { LyriaError } from "../errors.js";
import { runUnofficial } from "./unofficial.js";

export async function runPro(messages, options = {}) {
  if (process.env.PRO_ENABLED === "false") {
    throw new LyriaError(
      "Lyria Pro is currently disabled.",
      503,
      "PRO_DISABLED"
    );
  }

  try {
    const result = await runUnofficial(messages, options);

    if (!result || typeof result.content !== "string") {
      throw new LyriaError(
        "The Pro engine returned an invalid response.",
        502,
        "INVALID_PRO_RESPONSE"
      );
    }

    return {
      content: result.content,
      finishReason: result.finishReason || "stop",
      usage: result.usage || null,
      provider: "pro"
    };
  } catch (error) {
    if (error instanceof LyriaError) {
      throw error;
    }

    throw new LyriaError(
      "Lyria Pro could not process the request.",
      502,
      "PRO_ENGINE_ERROR"
    );
  }
}
