const ENGINES = {
  groq: {
    name: "groq",
    model: "lyria-1.0",
    module: "../engines/groq"
  },
  unofficial: {
    name: "unofficial",
    model: "lyria-1.0-pro",
    module: "../engines/unofficial"
  }
};

function resolveEngine(options = {}) {
  const requested = String(
    options.engine || options.model || "lyria-1.0"
  ).toLowerCase();

  if (
    requested === "lyria-1.0" ||
    requested === "groq"
  ) {
    return ENGINES.groq;
  }

  if (
    requested === "lyria-1.0-pro" ||
    requested === "pro" ||
    requested === "unofficial"
  ) {
    return ENGINES.unofficial;
  }

  throw Object.assign(
    new Error(`Motor no reconocido: ${requested}`),
    {
      code: "UNKNOWN_ENGINE",
      status: 400
    }
  );
}

function loadEngine(engine) {
  try {
    const loaded = require(engine.module);

    if (typeof loaded.generate !== "function") {
      throw new Error("El motor no implementa generate().");
    }

    return loaded;
  } catch (error) {
    if (error.code === "MODULE_NOT_FOUND") {
      throw Object.assign(
        new Error(`El motor ${engine.name} todavía no está instalado.`),
        {
          code: "ENGINE_NOT_AVAILABLE",
          status: 503
        }
      );
    }

    throw error;
  }
}

async function execute(options = {}) {
  const engine = resolveEngine(options);
  const implementation = loadEngine(engine);

  const result = await implementation.generate({
    messages: options.messages || [],
    prompt: options.prompt || "",
    image: options.image || null,
    conversationId: options.conversationId || null,
    signal: options.signal || null,
    onDelta: typeof options.onDelta === "function"
      ? options.onDelta
      : () => {},
    metadata: options.metadata || {}
  });

  if (!result || typeof result.text !== "string") {
    throw Object.assign(
      new Error("El motor devolvió una respuesta inválida."),
      {
        code: "INVALID_ENGINE_RESPONSE",
        status: 502
      }
    );
  }

  return {
    id: result.id || require("node:crypto").randomUUID(),
    engine: engine.name,
    model: engine.model,
    text: result.text,
    usage: result.usage || null,
    finishReason: result.finishReason || "STOP"
  };
}

module.exports = {
  ENGINES,
  resolveEngine,
  execute
};
