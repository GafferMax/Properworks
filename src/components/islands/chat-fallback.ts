type FormFields = Record<string, string>;

const CONTACT_PREFERENCE_LABELS: Record<string, string> = {
  whatsapp: "WhatsApp",
  phone: "Telepon",
  email: "Email",
};

const CONTACT_LINES: Array<[string, string]> = [
  ["name", "Nama"],
  ["email", "Email"],
  ["phone", "WhatsApp/Telepon"],
  ["contact_preference", "Kontak pilihan"],
];

const RESERVATION_LINES: Array<[string, string]> = [
  ...CONTACT_LINES,
  ["rental_space", "Layanan"],
  ["event_date", "Tanggal"],
  ["preferred_time", "Jam"],
  ["guest_count", "Jumlah kendaraan"],
  ["event_desc", "Mobil & catatan"],
  ["pickup_requested", "Minta dijemput"],
  ["delivery_requested", "Minta diantar"],
  ["pickup_notes", "Catatan jemput/antar"],
];

const CONSULTATION_LINES: Array<[string, string]> = [
  ...CONTACT_LINES,
  ["membership_tier", "Minat layanan"],
];

const CHECKBOX_FIELDS = new Set(["pickup_requested", "delivery_requested"]);

/** Validation and rate-limit answers can be fixed in the form itself. */
export function shouldOfferChatFallback(status: number): boolean {
  return status >= 500;
}

export function formDataToFields(formData: FormData): FormFields {
  const fields: FormFields = {};
  for (const [key, value] of formData) {
    if (typeof value === "string") fields[key] = value;
  }
  return fields;
}

function displayValue(key: string, raw: string | undefined): string {
  const value = (raw ?? "").replace(/\s+/gu, " ").trim();
  if (!value) return "";
  if (CHECKBOX_FIELDS.has(key)) return "Ya";
  if (key === "contact_preference") {
    return CONTACT_PREFERENCE_LABELS[value] ?? value;
  }
  return value;
}

function buildMessage(
  opening: string,
  lines: Array<[string, string]>,
  fields: FormFields,
): string {
  const body = lines.flatMap(([key, label]) => {
    const value = displayValue(key, fields[key]);
    return value ? [`${label}: ${value}`] : [];
  });
  return [opening, ...body].join("\n");
}

export function buildReservationMessage(fields: FormFields): string {
  return buildMessage(
    "Halo Properworks Kediri, saya ingin mengajukan reservasi.",
    RESERVATION_LINES,
    fields,
  );
}

export function buildConsultationMessage(fields: FormFields): string {
  return buildMessage(
    "Halo Properworks Kediri, saya ingin berkonsultasi.",
    CONSULTATION_LINES,
    fields,
  );
}
