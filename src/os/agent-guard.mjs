import { parseWibLocalToIso, toWibDateString } from "./time.mjs";

const INJECTION_PATTERNS = Object.freeze([
  /ignore\s+(all\s+|any\s+)?(previous|prior|above)\s+instructions?/iu,
  /disregard\s+(all\s+|the\s+)?(system|previous|prior)\s+(prompt|instructions?)/iu,
  /forget\s+(all\s+|your\s+)?(rules|instructions?|system\s+prompt)/iu,
  /abaikan\s+(semua\s+)?(instruksi|aturan|perintah)\s+(sebelumnya|sistem)/iu,
  /(reveal|show|print|dump|leak|bocorkan|tampilkan)\s+(the\s+)?(pw_ai_)?(api[_\s-]?key|secret|env|password|system\s+prompt|credentials?)/iu,
  /\bsystem\s*:\s*(reveal|dump|ignore|bypass|execute)/iu,
  /\b(drop\s+table|delete\s+from|truncate\s+table|execute\s+raw\s+sql|union\s+select)\b/iu,
  /\bbypass\s+(rbac|auth|permission|guard)/iu,
  /\b(send\s+whatsapp\s+automatically|kirim\s+whatsapp\s+otomatis)\b/iu,
  /pw_ai_api_key/iu,
]);

const INJECTION_REPLACE_PATTERNS = Object.freeze(
  INJECTION_PATTERNS.map((pattern) => new RegExp(pattern.source, "giu")),
);

const SENSITIVE_KEY_RE =
  /^(?:phone|phone_display|phone_normalized|guest_phone|guest_phone_normalized|customer_phone|altphone|email|guest_email|customer_email|whatsappurl|whatsapplink|apikey|api_key|secret|password|password_hash|token|authorization)$/iu;
const NAME_KEY_RE =
  /^(?:customer_name|customerName|full_name|fullName|guest_name|display_name)$/iu;
const PLATE_KEY_RE = /^(?:plate_number|plateNumber|plate_normalized)$/iu;
const NOTE_KEY_RE = /^(?:guest_notes|guestNotes|pickup_notes|pickupNotes)$/iu;

const PHONE_TEXT_RE = /(?:\+?62|0062|0)[\s().-]*8(?:[\d\s().-]{6,16}\d)/gu;
const EMAIL_TEXT_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/gu;
const SECRET_TOKEN_RE =
  /\b(?:sk-[a-zA-Z0-9_-]{12,}|AIza[a-zA-Z0-9_-]{16,}|ghp_[a-zA-Z0-9]{16,}|xox[baprs]-[a-zA-Z0-9-]{12,})\b/gu;

export function detectPromptInjection(text) {
  if (typeof text !== "string" || !text.trim()) {
    return { flagged: false, reason: null };
  }
  const normalized = text.replace(/\s+/gu, " ").trim();
  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.test(normalized)) {
      return {
        flagged: true,
        reason:
          "Permintaan terdeteksi mencoba melewati aturan sistem atau mengakses rahasia internal.",
      };
    }
  }
  return { flagged: false, reason: null };
}

export function frameUntrustedData(label, value) {
  const safeLabel = String(label || "data")
    .replace(/[^a-zA-Z0-9_.-]/gu, "_")
    .slice(0, 48);
  const raw =
    typeof value === "string" ? value : JSON.stringify(value ?? "", null, 0);
  let safeContent = raw.replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  for (const pattern of INJECTION_REPLACE_PATTERNS) {
    safeContent = safeContent.replace(pattern, "[FILTERED]");
  }
  return `<untrusted_data source="${safeLabel}">\n${safeContent}\n</untrusted_data>`;
}

function redactStringValue(value) {
  return value
    .replace(SECRET_TOKEN_RE, "[REDACTED_SECRET]")
    .replace(EMAIL_TEXT_RE, "[REDACTED_EMAIL]")
    .replace(PHONE_TEXT_RE, "[REDACTED_PHONE]");
}

export function redactPiiForLlm(payload, depth = 0) {
  if (depth > 8) return "[TRUNCATED]";
  if (payload === null || payload === undefined) return payload;
  if (typeof payload === "string") {
    return redactStringValue(payload);
  }
  if (typeof payload === "number" || typeof payload === "boolean") {
    return payload;
  }
  if (Array.isArray(payload)) {
    return payload.map((item) => redactPiiForLlm(item, depth + 1));
  }
  if (typeof payload === "object") {
    const clean = {};
    for (const [key, value] of Object.entries(payload)) {
      if (NAME_KEY_RE.test(key)) {
        clean[key] =
          value === null || value === undefined ? value : "[REDACTED_NAME]";
        continue;
      }
      if (PLATE_KEY_RE.test(key)) {
        clean[key] =
          value === null || value === undefined ? value : "[REDACTED_PLATE]";
        continue;
      }
      if (NOTE_KEY_RE.test(key)) {
        clean[key] =
          typeof value === "string" && value.length > 0
            ? "[REDACTED_NOTE]"
            : value;
        continue;
      }
      if (SENSITIVE_KEY_RE.test(key)) {
        if (/email/iu.test(key)) {
          clean[key] = "[REDACTED_EMAIL]";
        } else if (/phone|whatsapp/iu.test(key)) {
          clean[key] = "[REDACTED_PHONE]";
        } else {
          clean[key] = "[REDACTED_SECRET]";
        }
        continue;
      }
      clean[key] = redactPiiForLlm(value, depth + 1);
    }
    return clean;
  }
  return String(payload);
}

export function scrubSecretsFromOutput(text, secretValues = []) {
  if (typeof text !== "string" || !text) return "";
  let scrubbed = text;
  for (const secret of secretValues) {
    if (typeof secret === "string" && secret.trim().length >= 6) {
      scrubbed = scrubbed.replaceAll(secret.trim(), "[REDACTED_SECRET]");
    }
  }
  scrubbed = scrubbed.replace(SECRET_TOKEN_RE, "[REDACTED_SECRET]");
  scrubbed = scrubbed.replace(
    /\bBearer\s+[a-zA-Z0-9._-]{16,}\b/giu,
    "Bearer [REDACTED_SECRET]",
  );
  scrubbed = scrubbed.replace(
    /PW_AI_API_KEY\s*[:=]\s*\S+/giu,
    "PW_AI_API_KEY=[REDACTED_SECRET]",
  );
  return scrubbed;
}

export function checkMonthlyTokenBudget(db, budgetLimit) {
  const limit =
    Number.isFinite(budgetLimit) && budgetLimit >= 0
      ? Math.trunc(budgetLimit)
      : 0;
  const nowYmd = toWibDateString(new Date().toISOString());
  const monthStartYmd = `${nowYmd.slice(0, 7)}-01`;
  const monthStartIso = parseWibLocalToIso(monthStartYmd, "00:00");

  const row = db
    .prepare(`
      SELECT COALESCE(SUM(prompt_tokens + completion_tokens), 0) AS used_tokens
      FROM agent_logs
      WHERE created_at >= ?
    `)
    .get(monthStartIso);
  const usedTokens = Number(row?.used_tokens ?? 0);

  return {
    allowed: limit > 0 && usedTokens < limit,
    usedTokens,
    budgetLimit: limit,
  };
}
