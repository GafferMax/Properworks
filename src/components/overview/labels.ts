import type {
  ContactChannel,
  ContactOutcome,
  FollowupList,
  ReferralChannel,
  UserRole,
} from "./api-client";

export const ROLE_LABELS: Record<UserRole, string> = {
  owner: "Owner",
  staff: "Staf",
  technician: "Teknisi",
};

export const REFERRAL_LABELS: Record<ReferralChannel, string> = {
  direct: "Direct / Web",
  whatsapp: "WhatsApp",
  sales_dealer: "Sales Dealer",
  repeat: "Pelanggan Berulang",
};

export const CONTACT_CHANNEL_LABELS: Record<ContactChannel, string> = {
  whatsapp: "WhatsApp",
  phone: "Telepon",
  in_person: "Tatap muka",
};

export const CONTACT_OUTCOME_LABELS: Record<ContactOutcome, string> = {
  sent: "Pesan sudah dikirim",
  replied: "Sudah dibalas",
  no_answer: "Tidak ada jawaban",
  postponed: "Tunda dulu",
};

export function excludedFollowupText(
  list: Pick<FollowupList, "excludedOptOutCount" | "excludedNoConsentCount">,
): string {
  const parts = [
    list.excludedOptOutCount > 0
      ? `${list.excludedOptOutCount} pelanggan menolak promo`
      : "",
    list.excludedNoConsentCount > 0
      ? `${list.excludedNoConsentCount} pelanggan belum memberi izin promo`
      : "",
  ].filter(Boolean);
  return parts.length ? `Tidak ditampilkan: ${parts.join(", ")}.` : "";
}
