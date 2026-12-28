import type { BookingPrefillDraft, ReferralChannel } from "./api-client";

const TEXT_FIELDS = [
  "serviceName",
  "startDate",
  "startTime",
  "estimatedEndDate",
  "estimatedEndTime",
  "staffNotes",
] as const;

const REFERRAL_CHANNELS: ReferralChannel[] = [
  "direct",
  "whatsapp",
  "sales_dealer",
  "repeat",
];

/** The assistant writes this payload, so only a real WhatsApp link may pass. */
export function safeWhatsappUrl(
  payload: Record<string, unknown>,
): string | null {
  const url = payload.whatsappUrl;
  return typeof url === "string" && url.startsWith("https://wa.me/")
    ? url
    : null;
}

export function toBookingPrefill(
  payload: Record<string, unknown>,
): BookingPrefillDraft {
  const draft: BookingPrefillDraft = {};
  for (const field of TEXT_FIELDS) {
    const value = payload[field];
    if (typeof value === "string" && value.trim()) draft[field] = value.trim();
  }
  const referral = REFERRAL_CHANNELS.find(
    (channel) => channel === payload.referralChannel,
  );
  if (referral) draft.referralChannel = referral;
  return draft;
}
