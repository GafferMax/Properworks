const SUPPORTED_PROVIDERS = new Set([
  "openai",
  "anthropic",
  "gemini",
  "disabled",
]);

const DEFAULT_MODELS = Object.freeze({
  openai: "gpt-4o-mini",
  anthropic: "claude-3-5-haiku-latest",
  gemini: "gemini-2.0-flash",
  disabled: "none",
});

const DEFAULT_BASE_URLS = Object.freeze({
  openai: "https://api.openai.com",
  anthropic: "https://api.anthropic.com",
  gemini: "https://generativelanguage.googleapis.com",
  disabled: "",
});

function sanitizeBaseUrl(rawUrl, fallbackUrl) {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) {
    return fallbackUrl;
  }
  const trimmed = rawUrl.trim().replace(/\/+$/u, "");
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    const isLoopback =
      host === "127.0.0.1" || host === "localhost" || host === "[::1]";
    if (
      parsed.protocol === "https:" ||
      (parsed.protocol === "http:" && isLoopback)
    ) {
      return trimmed;
    }
    return fallbackUrl;
  } catch {
    return fallbackUrl;
  }
}

export function readAgentConfig(env = process.env) {
  const rawProvider = String(env?.PW_AI_PROVIDER || "disabled")
    .trim()
    .toLowerCase();
  const provider = SUPPORTED_PROVIDERS.has(rawProvider)
    ? rawProvider
    : "disabled";
  const apiKey =
    typeof env?.PW_AI_API_KEY === "string" ? env.PW_AI_API_KEY.trim() : "";
  const model =
    typeof env?.PW_AI_MODEL === "string" && env.PW_AI_MODEL.trim()
      ? env.PW_AI_MODEL.trim()
      : DEFAULT_MODELS[provider];
  const rawBaseUrl = sanitizeBaseUrl(
    env?.PW_AI_BASE_URL,
    DEFAULT_BASE_URLS[provider],
  );
  const rawBudget = Number.parseInt(
    String(env?.PW_AI_MONTHLY_TOKEN_BUDGET ?? "250000"),
    10,
  );
  const monthlyTokenBudget =
    Number.isFinite(rawBudget) && rawBudget >= 0 ? rawBudget : 250_000;

  return {
    provider,
    apiKey,
    model,
    baseUrl: rawBaseUrl,
    monthlyTokenBudget,
  };
}

function toNonNegativeInt(value) {
  return Number.isFinite(value) && value >= 0 ? Math.trunc(value) : 0;
}

export class LlmProviderError extends Error {
  constructor(message) {
    super(message);
    this.name = "LlmProviderError";
  }
}

export async function callLlmProvider({
  config,
  systemPrompt,
  userPrompt,
  fetchImpl = globalThis.fetch,
  timeoutMs = 15_000,
}) {
  if (!config || config.provider === "disabled" || !config.apiKey) {
    throw new LlmProviderError("Provider LLM belum dikonfigurasi.");
  }
  if (typeof fetchImpl !== "function") {
    throw new LlmProviderError("Implementasi fetch tidak tersedia.");
  }

  const signal = AbortSignal.timeout(timeoutMs);

  if (config.provider === "openai") {
    const res = await fetchImpl(`${config.baseUrl}/v1/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model: config.model,
        temperature: 0.1,
        max_tokens: 450,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
      }),
      signal,
    });
    if (!res.ok) {
      throw new LlmProviderError(
        `Provider OpenAI mengembalikan HTTP ${res.status}.`,
      );
    }
    const payload = await res.json();
    const text = payload?.choices?.[0]?.message?.content;
    if (typeof text !== "string" || !text.trim()) {
      throw new LlmProviderError("Respons OpenAI kosong atau tidak valid.");
    }
    return {
      text: text.trim(),
      promptTokens: toNonNegativeInt(payload?.usage?.prompt_tokens),
      completionTokens: toNonNegativeInt(payload?.usage?.completion_tokens),
    };
  }

  if (config.provider === "anthropic") {
    const res = await fetchImpl(`${config.baseUrl}/v1/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": config.apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: config.model,
        max_tokens: 450,
        temperature: 0.1,
        system: systemPrompt,
        messages: [{ role: "user", content: userPrompt }],
      }),
      signal,
    });
    if (!res.ok) {
      throw new LlmProviderError(
        `Provider Anthropic mengembalikan HTTP ${res.status}.`,
      );
    }
    const payload = await res.json();
    const textBlock = Array.isArray(payload?.content)
      ? payload.content.find((item) => item?.type === "text" && item?.text)
      : null;
    if (!textBlock || typeof textBlock.text !== "string") {
      throw new LlmProviderError("Respons Anthropic kosong atau tidak valid.");
    }
    return {
      text: textBlock.text.trim(),
      promptTokens: toNonNegativeInt(payload?.usage?.input_tokens),
      completionTokens: toNonNegativeInt(payload?.usage?.output_tokens),
    };
  }

  if (config.provider === "gemini") {
    const endpoint = `${config.baseUrl}/v1beta/models/${encodeURIComponent(config.model)}:generateContent`;
    const res = await fetchImpl(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": config.apiKey,
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: systemPrompt }],
        },
        contents: [
          {
            role: "user",
            parts: [{ text: userPrompt }],
          },
        ],
        generationConfig: {
          temperature: 0.1,
          maxOutputTokens: 450,
        },
      }),
      signal,
    });
    if (!res.ok) {
      throw new LlmProviderError(
        `Provider Gemini mengembalikan HTTP ${res.status}.`,
      );
    }
    const payload = await res.json();
    const text = payload?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (typeof text !== "string" || !text.trim()) {
      throw new LlmProviderError("Respons Gemini kosong atau tidak valid.");
    }
    return {
      text: text.trim(),
      promptTokens: toNonNegativeInt(payload?.usageMetadata?.promptTokenCount),
      completionTokens: toNonNegativeInt(
        payload?.usageMetadata?.candidatesTokenCount,
      ),
    };
  }

  throw new LlmProviderError("Provider LLM tidak dikenali.");
}
