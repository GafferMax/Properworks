import type {
  BookingContactLogItem,
  BookingDetailResponse,
  InvoiceItem,
  QcChecklistItem,
  WorkOrderDetailResponse,
} from "./api-client.ts";

/** Everything staff can type on an open work order. */
export interface WorkOrderForm {
  qcItems: QcChecklistItem[];
  qcNotes: string;
  approvedByName: string;
  approvalNote: string;
  receiverName: string;
  handoverNotes: string;
}

function parseChecklist(json: string): QcChecklistItem[] {
  try {
    const raw: unknown = JSON.parse(json || "[]");
    if (Array.isArray(raw) && raw.length > 0) {
      return raw.map((item) => ({
        item: String(item?.item || ""),
        passed: Boolean(item?.passed),
        note: typeof item?.note === "string" ? item.note : "",
      }));
    }
  } catch {
    // An unreadable checklist starts again from the default line below.
  }
  return [{ item: "Inspeksi akhir kendaraan", passed: false, note: "" }];
}

export function workOrderFormFrom(
  detail: WorkOrderDetailResponse,
): WorkOrderForm {
  const { workOrder, customer } = detail;
  return {
    qcItems: parseChecklist(workOrder.qc_checklist_json),
    qcNotes: workOrder.qc_notes || "",
    approvedByName: workOrder.approved_by_name || customer?.full_name || "",
    approvalNote: workOrder.approval_note || "",
    receiverName: workOrder.handover_receiver_name || customer?.full_name || "",
    handoverNotes: workOrder.handover_notes || "",
  };
}

export function isWorkOrderFormDirty(
  detail: WorkOrderDetailResponse,
  form: WorkOrderForm,
): boolean {
  const saved = workOrderFormFrom(detail);
  return (
    JSON.stringify(form.qcItems) !== JSON.stringify(saved.qcItems) ||
    form.qcNotes !== saved.qcNotes ||
    form.approvedByName !== saved.approvedByName ||
    form.approvalNote !== saved.approvalNote ||
    form.receiverName !== saved.receiverName ||
    form.handoverNotes !== saved.handoverNotes
  );
}

/**
 * Adds a saved contact to the open booking. The booking itself is not read
 * again, so a schedule or note that staff typed but did not send stays.
 */
export function withContactLogged(
  detail: BookingDetailResponse | null,
  contact: BookingContactLogItem,
): BookingDetailResponse | null {
  if (detail?.booking.id !== contact.booking_id) return detail;
  if (detail.contactLogs.some((log) => log.id === contact.id)) return detail;
  return { ...detail, contactLogs: [contact, ...detail.contactLogs] };
}

export function defaultPaymentAmount(
  invoice: Pick<InvoiceItem, "balance_idr">,
): string {
  return invoice.balance_idr > 0 ? String(invoice.balance_idr) : "";
}

export function isPaymentFormDirty(
  invoice: Pick<InvoiceItem, "balance_idr">,
  amount: string,
  reference: string,
): boolean {
  return amount !== defaultPaymentAmount(invoice) || reference.trim() !== "";
}
