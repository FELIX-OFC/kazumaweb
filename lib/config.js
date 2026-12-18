const config = {
  app: {
    name: "Lyria API",
    version: "1.0.0",
    environment: process.env.NODE_ENV || "production"
  },
  engines: {
    standard: {
      enabled: true,
      provider: process.env.STANDARD_PROVIDER || "groq"
    },
    pro: {
      enabled: true,
      provider: process.env.PRO_PROVIDER || "unofficial"
    }
  },
  unofficial: {
    endpoint: process.env.UNOFFICIAL_ENDPOINT || "",
    apiKey: process.env.UNOFFICIAL_API_KEY || "",
    timeout: Number(process.env.UNOFFICIAL_TIMEOUT || 60000)
  },
  security: {
    apiKey: process.env.LYRIA_API_KEY || "",
    maxBodySize: 20 * 1024 * 1024
  }
};

export default config;
