import { redactPiiForLlm } from "./agent-guard.mjs";
import { OsError } from "./errors.mjs";

const SAFE_CODE_RE = /^[A-Za-z0-9_.-]{1,64}$/u;
const FALLBACK_LOG_TEXT = "[unserializable error]";

function readSafeStringProp(obj, key) {
  try {
    const val = obj?.[key];
    return typeof val === "string" ? val : "";
  } catch {
    return "";
  }
}

function formatMessageFreeError(err) {
  if (err === null || err === undefined || typeof err !== "object") {
    return "NonError";
  }
  const rawName = readSafeStringProp(err, "name").trim();
  const name = SAFE_CODE_RE.test(rawName) ? rawName : "Error";
  const directCode = readSafeStringProp(err, "code").trim();
  let causeCode = "";
  try {
    if (err.cause && typeof err.cause === "object") {
      causeCode = readSafeStringProp(err.cause, "code").trim();
    }
  } catch {
    causeCode = "";
  }
  const code = SAFE_CODE_RE.test(directCode)
    ? directCode
    : SAFE_CODE_RE.test(causeCode)
      ? causeCode
      : "";
  const header = code ? `${name} (${code})` : name;
  const rawStack = readSafeStringProp(err, "stack");
  const frames = rawStack
    ? rawStack
        .split(/\r?\n/u)
        .filter((line) => /^\s+at\s+/u.test(line))
        .join("\n")
    : "";
  return frames ? `${header}\n${frames}` : header;
}

export function logUnexpectedError(scope, err, options = {}) {
  try {
    if (err instanceof OsError && err.statusCode < 500) {
      return;
    }
    let detail;
    if (options?.omitMessage) {
      detail = formatMessageFreeError(err);
    } else {
      const stack =
        err instanceof Error ? readSafeStringProp(err, "stack") : "";
      if (stack) {
        detail = stack;
      } else {
        try {
          detail = String(err);
        } catch {
          detail = FALLBACK_LOG_TEXT;
        }
      }
    }
    console.error(`[${scope}]`, redactPiiForLlm(detail));
  } catch {
    try {
      console.error(`[${scope}]`, FALLBACK_LOG_TEXT);
    } catch {
      // Never let logging crash a request or fallback handler.
    }
  }
}
