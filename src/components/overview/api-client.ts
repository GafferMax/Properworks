export type UserRole = "owner" | "staff" | "technician";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  active: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export type OsNavSection =
  | "dashboard"
  | "bookings"
  | "customers"
  | "work-orders"
  | "invoices"
  | "knowledge"
  | "agent"
  | "settings";

export interface ServiceItem {
  id: string;
  code: string;
  name: string;
  category: "wash" | "detailing" | "coating" | "ppf";
  default_duration_min: number;
  estimated_price_idr: number;
  price_verified: boolean;
  active: boolean;
}

export interface AuditLogEntry {
  id: string;
  actor_user_id: string | null;
  actor_email: string | null;
  actor_name: string | null;
  actor_role: string;
  action: string;
  entity_type: string;
  entity_id: string;
  metadata_json: string;
  created_at: string;
}

export interface BackupItem {
  filename: string;
  bytes: number;
  createdAt: string;
}

export type BookingStatus =
  | "pending"
  | "confirmed"
  | "declined"
  | "rescheduled"
  | "cancelled"
  | "checked_in";

export type WorkOrderStatus =
  | "checked_in"
  | "in_progress"
  | "qc"
  | "ready"
  | "handed_over"
  | "cancelled";

export type InvoiceStatus = "draft" | "final" | "void";

export type PaymentMethod = "cash" | "transfer" | "qris" | "card" | "other";

export interface QcChecklistItem {
  item: string;
  passed: boolean;
  note?: string;
}

export interface WorkOrderItem {
  id: string;
  wo_number: string;
  booking_id: string | null;
  customer_id?: string;
  vehicle_id: string;
  service_id: string | null;
  service_summary: string;
  status: WorkOrderStatus;
  estimated_end_at: string | null;
  job_approved: boolean;
  approved_by_name: string | null;
  approval_note: string;
  approved_at: string | null;
  qc_passed: boolean;
  qc_checklist_json: string;
  qc_notes: string;
  qc_at: string | null;
  handover_receiver_name: string | null;
  handover_notes: string;
  handed_over_at: string | null;
  checked_in_at: string;
  created_at: string;
  updated_at: string;
  plate_number: string | null;
  make_model: string | null;
  vehicle_color: string | null;
  pickup_requested: boolean;
  delivery_requested: boolean;
  customer_name?: string | null;
  customer_phone?: string | null;
}

export interface InvoiceSummaryItem {
  id: string;
  invoice_number: string | null;
  status: InvoiceStatus;
  external_pos_reference: string;
  total_idr: number;
  paid_idr: number;
  balance_idr: number;
}

export interface ArrivalConditionInput {
  scratches: string;
  dents: string;
  belongings: string;
}

export interface ArrivalCondition extends ArrivalConditionInput {
  recordedByName: string | null;
  recordedAt: string;
}

export interface WorkOrderDetailResponse {
  workOrder: WorkOrderItem;
  vehicle: {
    id: string;
    plate_number: string;
    make_model: string;
    color: string;
    year: number | null;
  } | null;
  customer: {
    id: string;
    full_name: string;
    phone_display: string;
    email: string | null;
  } | null;
  pickupNotes: string | null;
  arrivalCondition: ArrivalCondition | null;
  invoiceSummary: InvoiceSummaryItem | null;
}

export interface InvoiceItem {
  id: string;
  work_order_id: string;
  correction_of_invoice_id: string | null;
  invoice_number: string | null;
  status: InvoiceStatus;
  external_pos_reference: string;
  subtotal_idr: number;
  discount_idr: number;
  tax_idr: number;
  total_idr: number;
  paid_idr: number;
  balance_idr: number;
  final_snapshot_json: string | null;
  issued_at: string | null;
  void_reason: string | null;
  voided_at: string | null;
  created_at: string;
  updated_at: string;
  wo_number?: string;
  wo_status?: WorkOrderStatus;
  wo_qc_passed?: boolean;
  customer_name?: string;
  plate_number?: string;
  make_model?: string;
}

export interface InvoiceLineItem {
  id?: string;
  position?: number;
  description: string;
  quantity: number;
  unit_price_idr: number;
  line_total_idr: number;
}

export interface PaymentItem {
  id: string;
  invoice_id: string;
  amount_idr: number;
  method: PaymentMethod;
  idempotency_key: string;
  reference: string;
  status: "valid" | "voided";
  void_reason: string | null;
  voided_at: string | null;
  paid_at: string;
  recorded_by_name?: string | null;
  recorded_by_email?: string | null;
}

export interface InvoiceDetailResponse {
  invoice: InvoiceItem;
  lines: InvoiceLineItem[];
  payments: PaymentItem[];
  workOrder: {
    id: string;
    wo_number: string;
    service_summary: string;
    status: WorkOrderStatus;
    qc_passed: boolean;
    qc_at: string | null;
    job_approved: boolean;
  } | null;
  customer: {
    id: string;
    full_name: string;
    phone_display: string;
    email: string | null;
  } | null;
  vehicle: {
    id: string;
    plate_number: string;
    make_model: string;
    color: string;
    year: number | null;
  } | null;
}

export type BookingSource = "guest_web" | "walk_in";

export type ReferralChannel = "direct" | "whatsapp" | "sales_dealer" | "repeat";

export interface ServiceWorkflowItem {
  category: "wash" | "coating" | "ppf";
  label: string;
  sourceStatus: string;
  verifiedByPic: boolean;
  stages: string[];
}

export interface TeamStructureGroup {
  id: string;
  count: number;
  roleLabel: string;
  authorityVerified: boolean;
}

export interface ReportedProductItem {
  id: string;
  category: string;
  brandReported: string;
  spellingVerified: boolean;
  warrantyYearsReported: number;
  termsVerified: boolean;
  verificationNote: string;
  publishable: boolean;
}

export interface ClientDataGapItem {
  id: string;
  priority: "P0" | "P1" | "P2";
  topic: string;
  status: "BELUM_ADA";
}

export interface CommercialContext {
  bookingPolicy: string;
  bookingPolicyLabel: string;
  monthlyNewCustomersRange: string;
  monthlyRepeatCustomersRange: string;
  primaryPriceObjection: string;
  washPositioning: string;
  qualityComplaintsReported: string;
  marketingSpendIdrReported: number;
  marketingSpendPeriod: string;
  adChannelsReported: string[];
  partnershipsReported: string[];
  invoiceSystemReported: string;
  posAppName: string;
  d31PickupBoundary: string;
}

export interface OperationsProfileResponse {
  sourceDate: string;
  verificationStatus: string;
  g2SignedOff: boolean;
  workflows: {
    wash: ServiceWorkflowItem;
    coating: ServiceWorkflowItem;
    ppf: ServiceWorkflowItem;
  };
  teamStructure: TeamStructureGroup[];
  totalStaffCount: number;
  commercialContext: CommercialContext | null;
  reportedProducts: ReportedProductItem[];
  dataGaps: ClientDataGapItem[];
}

export interface CustomerItem {
  id: string;
  full_name: string;
  phone_display: string;
  phone_normalized: string;
  email: string | null;
  notes: string;
  promo_consent: boolean;
  promo_opt_out: boolean;
  consent_updated_at: string | null;
  consent_updated_by: string | null;
  created_at: string;
  updated_at: string;
  vehicle_count?: number;
}

export type ContactChannel = "whatsapp" | "phone" | "in_person";
export type ContactOutcome = "sent" | "replied" | "no_answer" | "postponed";

export interface CustomerContact {
  id: string;
  customer_id: string;
  channel: ContactChannel;
  outcome: ContactOutcome;
  notes: string;
  snooze_until: string | null;
  actor_name: string | null;
  created_at: string;
}

export interface FollowupCandidate {
  customerId: string;
  fullName: string;
  phoneDisplay: string;
  lastServiceAt: string;
  lastServiceSummary: string;
  completedWoCount: number;
  lastContactAt: string | null;
  promoConsent: boolean;
  whatsappUrl: string;
  message: string;
}

export interface FollowupList {
  candidates: FollowupCandidate[];
  eligibleCount: number;
  excludedOptOutCount: number;
  excludedNoConsentCount: number;
}

export interface VehicleItem {
  id: string;
  customer_id?: string;
  customer_name?: string;
  customer_phone?: string;
  plate_number: string;
  plate_normalized: string;
  make_model: string;
  color: string;
  year: number | null;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface CustomerBookingSummary {
  id: string;
  reference_code: string;
  source: BookingSource;
  status: BookingStatus;
  vehicle_id: string | null;
  plate_number: string | null;
  make_model: string | null;
  service_id: string | null;
  service_name: string;
  preferred_start_at: string;
  confirmed_start_at: string | null;
  estimated_end_at: string | null;
  staff_notes: string;
  created_at: string;
  updated_at: string;
}

export interface CustomerDetailResponse {
  customer: CustomerItem;
  vehicles: VehicleItem[];
  bookings: CustomerBookingSummary[];
}

export interface BookingItem {
  id: string;
  reference_code: string;
  source: BookingSource;
  status: BookingStatus;
  customer_id: string | null;
  vehicle_id: string | null;
  service_id: string | null;
  service_name: string;
  vehicle_count: number;
  referral_channel: ReferralChannel;
  pickup_requested: boolean;
  delivery_requested: boolean;
  pickup_notes?: string;
  guest_notes?: string;
  preferred_start_at: string;
  confirmed_start_at: string | null;
  estimated_end_at: string | null;
  staff_notes?: string;
  version: number;
  confirmed_by: string | null;
  confirmed_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  plate_number: string | null;
  make_model: string | null;
  vehicle_color: string | null;
  guest_name?: string | null;
  guest_phone?: string | null;
  guest_phone_normalized?: string | null;
  guest_email?: string | null;
  contact_preference?: string | null;
  customer_name?: string | null;
  customer_phone?: string | null;
  customer_email?: string | null;
  customer_promo_opt_out?: boolean | null;
}

export interface BookingContactLogItem {
  id: string;
  booking_id: string;
  channel: "whatsapp" | "phone" | "in_person";
  outcome: string;
  notes: string;
  actor_user_id: string | null;
  actor_name: string | null;
  actor_email: string | null;
  actor_role: string;
  created_at: string;
}

export interface BookingDetailResponse {
  booking: BookingItem;
  contactLogs: BookingContactLogItem[];
  whatsappLink: string | null;
}

export interface CalendarItem extends BookingItem {
  calendar_start_at: string;
  calendar_end_at: string;
  isMultiDay: boolean;
  overlapCount: number;
}

export interface CalendarResponse {
  fromDate: string;
  toDate: string;
  items: CalendarItem[];
}

export interface BookingPrefillDraft {
  customerName?: string;
  phone?: string;
  email?: string;
  plateNumber?: string;
  makeModel?: string;
  color?: string;
  serviceName?: string;
  startDate?: string;
  startTime?: string;
  estimatedEndDate?: string;
  estimatedEndTime?: string;
  staffNotes?: string;
  referralChannel?: ReferralChannel;
  pickupRequested?: boolean;
  deliveryRequested?: boolean;
  pickupNotes?: string;
}

export interface DashboardBookingRef {
  id: string;
  reference_code: string;
  status: BookingStatus;
  service_name: string;
  preferred_start_at: string;
  confirmed_start_at: string | null;
  plate_number: string | null;
  make_model: string | null;
  display_name?: string | null;
}

export interface DashboardWoRef {
  id: string;
  wo_number: string;
  status: WorkOrderStatus;
  service_summary: string;
  estimated_end_at: string | null;
  qc_passed: boolean;
  plate_number: string | null;
  make_model: string | null;
  pickup_requested: boolean;
  delivery_requested: boolean;
  customer_name?: string | null;
}

export interface DashboardUnpaidInvoiceRef {
  id: string;
  invoice_number: string | null;
  work_order_id: string;
  wo_number: string;
  customer_name: string;
  plate_number: string;
  total_idr: number;
  paid_idr: number;
  balance_idr: number;
  issued_at: string | null;
}

export interface DashboardSummaryResponse {
  generatedAtWib: string;
  bookings: {
    pendingCount: number;
    todayCount: number;
    pendingItems: DashboardBookingRef[];
  };
  workOrders: {
    activeCount: number;
    overdueCount: number;
    readyCount: number;
    overdueItems: DashboardWoRef[];
    readyItems: DashboardWoRef[];
  };
  finance: {
    unpaidFinalCount: number;
    totalOutstandingIdr: number;
    paymentsTodayIdr: number;
    unpaidInvoices: DashboardUnpaidInvoiceRef[];
  } | null;
}

export type KnowledgeCategory = "sop" | "faq" | "menu_price" | "policy";

export interface KnowledgeArticleItem {
  id: string;
  slug: string;
  category: KnowledgeCategory;
  title: string;
  content: string;
  version: string;
  verified_by_pic: boolean;
  active: boolean;
  updated_by_user_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface AgentCitationItem {
  kind: "booking" | "work_order" | "invoice" | "customer" | "knowledge";
  id: string;
  label: string;
  routeSection: OsNavSection;
}

export interface AgentDraftItem {
  type: "booking_prefill" | "whatsapp_message";
  title: string;
  disclaimer: string;
  payload: Record<string, unknown>;
}

export interface AgentChatResponse {
  reply: string;
  mode: "llm" | "fallback_manual" | "refused" | "blocked_security";
  intent: string;
  citations: AgentCitationItem[];
  drafts: AgentDraftItem[];
  notices: string[];
}

export interface AgentLogEntry {
  id: string;
  actor_user_id: string | null;
  actor_email: string | null;
  actor_role: string;
  intent_category: string;
  tools_called_json: string;
  outcome: "ok" | "fallback_manual" | "refused" | "blocked_security" | "error";
  provider: string;
  model: string;
  prompt_tokens: number;
  completion_tokens: number;
  latency_ms: number;
  created_at: string;
}

export class OsApiError extends Error {
  status: number;
  code: string;
  details?: Record<string, unknown>;

  constructor(
    status: number,
    code: string,
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "OsApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let unauthorizedHandler: (() => void) | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

export async function osFetch<T>(
  url: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("X-Requested-With", "ProperworksOS");
  if (typeof init.body === "string" && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(url, {
    ...init,
    credentials: "same-origin",
    headers,
  });

  let payload: unknown = null;
  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const errObj =
      payload && typeof payload === "object" && "error" in payload
        ? (payload as { error?: Record<string, unknown> }).error
        : undefined;
    const code =
      typeof errObj?.code === "string" ? errObj.code : "REQUEST_FAILED";
    const message =
      typeof errObj?.message === "string"
        ? errObj.message
        : `Permintaan gagal (HTTP ${response.status}).`;
    const details =
      errObj?.details && typeof errObj.details === "object"
        ? (errObj.details as Record<string, unknown>)
        : undefined;

    if (response.status === 401 && url !== "/api/os/auth/login") {
      unauthorizedHandler?.();
    }

    throw new OsApiError(response.status, code, message, details);
  }

  return payload as T;
}

const wibDateTimeFormatter = new Intl.DateTimeFormat("id-ID", {
  timeZone: "Asia/Jakarta",
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

export function formatWibDisplay(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${wibDateTimeFormatter.format(date)} WIB`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export interface SessionBootstrapResult {
  authenticated: boolean;
  user: AuthUser | null;
  permissions: string[];
  services: ServiceItem[];
  servicesError: string | null;
}

export async function fetchSessionBootstrap(
  fetcher: <T>(url: string, init?: RequestInit) => Promise<T> = osFetch,
): Promise<SessionBootstrapResult> {
  let me: { user: AuthUser; permissions: string[] };
  try {
    me = await fetcher<{ user: AuthUser; permissions: string[] }>(
      "/api/os/auth/me",
    );
  } catch {
    return {
      authenticated: false,
      user: null,
      permissions: [],
      services: [],
      servicesError: null,
    };
  }

  try {
    const svcRes = await fetcher<{ services: ServiceItem[] }>(
      "/api/os/services",
    );
    return {
      authenticated: true,
      user: me.user,
      permissions: me.permissions,
      services: svcRes.services,
      servicesError: null,
    };
  } catch (err) {
    if (err instanceof OsApiError && err.status === 401) {
      return {
        authenticated: false,
        user: null,
        permissions: [],
        services: [],
        servicesError: null,
      };
    }
    return {
      authenticated: true,
      user: me.user,
      permissions: me.permissions,
      services: [],
      servicesError:
        err instanceof OsApiError
          ? err.message
          : "Gagal memuat daftar layanan workshop.",
    };
  }
}

export async function runPostRestoreRefresh(
  refreshSession: () => Promise<boolean>,
  reloadAdminData: () => Promise<void>,
): Promise<boolean> {
  const stillAuthenticated = await refreshSession();
  if (stillAuthenticated) {
    await reloadAdminData();
  }
  return stillAuthenticated;
}

const wibDateInputFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Jakarta",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const wibTimeInputFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Jakarta",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

export function todayWibDateInput(): string {
  return wibDateInputFormatter.format(new Date());
}

export function addDaysWibDateInput(baseYmd: string, days: number): string {
  const baseMs = Date.parse(`${baseYmd}T12:00:00+07:00`);
  if (Number.isNaN(baseMs)) return todayWibDateInput();
  return wibDateInputFormatter.format(new Date(baseMs + days * 86_400_000));
}

export function isoToWibInputParts(iso: string | null | undefined): {
  date: string;
  time: string;
} {
  if (!iso) {
    return { date: todayWibDateInput(), time: "09:00" };
  }
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) {
    return { date: todayWibDateInput(), time: "09:00" };
  }
  const rawTime = wibTimeInputFormatter.format(dt);
  return {
    date: wibDateInputFormatter.format(dt),
    time: rawTime.startsWith("24:") ? `00:${rawTime.slice(3)}` : rawTime,
  };
}

export function formatIdr(amount: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatIdrCompact(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? "-" : "";
  if (abs >= 1_000_000_000) {
    return `${sign}Rp${(abs / 1_000_000_000).toFixed(1).replace(/\.0$/u, "").replace(".", ",")}M`;
  }
  if (abs >= 1_000_000) {
    return `${sign}Rp${(abs / 1_000_000).toFixed(1).replace(/\.0$/u, "").replace(".", ",")}jt`;
  }
  if (abs >= 1_000) {
    return `${sign}Rp${Math.round(abs / 1_000)}rb`;
  }
  return `${sign}Rp${abs}`;
}

export function generateIdempotencyKey(prefix = "key"): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function resolveManualPickupNotes(
  pickupRequested: boolean,
  deliveryRequested: boolean,
  rawNotes: string,
): string | undefined {
  if (!pickupRequested && !deliveryRequested) {
    return undefined;
  }
  const trimmed = rawNotes.trim();
  return trimmed || undefined;
}

export function isDraftInvoiceDirty(
  saved: {
    lines: Array<{
      description: string;
      quantity: number;
      unit_price_idr: number;
    }>;
    discountIdr: number;
    taxIdr: number;
    externalPosReference: string;
  },
  current: {
    lines: Array<{
      description: string;
      quantity: string;
      unitPriceIdr: string;
    }>;
    discount: string;
    tax: string;
    externalPosReference: string;
  },
): boolean {
  if (saved.lines.length !== current.lines.length) {
    return true;
  }
  for (let i = 0; i < saved.lines.length; i += 1) {
    const s = saved.lines[i];
    const c = current.lines[i];
    if (s.description.trim() !== c.description.trim()) return true;
    if (String(s.quantity) !== c.quantity.trim()) return true;
    if (String(s.unit_price_idr) !== c.unitPriceIdr.trim()) return true;
  }
  if (String(saved.discountIdr) !== current.discount.trim()) return true;
  if (String(saved.taxIdr) !== current.tax.trim()) return true;
  if (
    (saved.externalPosReference || "").trim() !==
    current.externalPosReference.trim()
  ) {
    return true;
  }
  return false;
}

export function canRescheduleBooking(status: string): boolean {
  return status === "pending" || status === "confirmed";
}

export function canStartWork(wo: {
  status: string;
  job_approved: boolean;
}): boolean {
  return (
    Boolean(wo.job_approved) &&
    (wo.status === "checked_in" || wo.status === "qc")
  );
}

export function canSaveQc(status: string): boolean {
  return status === "in_progress" || status === "qc";
}
