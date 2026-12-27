import type React from "react";
import { useCallback, useEffect, useRef, useState } from "react";

import {
  type AuthUser,
  type InvoiceDetailResponse,
  type InvoiceItem,
  type InvoiceStatus,
  OsApiError,
  type PaymentMethod,
  formatIdr,
  formatWibDisplay,
  isDraftInvoiceDirty,
  osFetch,
} from "./api-client";

interface InvoicesPanelProps {
  user: AuthUser;
  permissions: string[];
  initialInvoiceId?: string | null;
  onClearInitialInvoice?: () => void;
}

interface DraftLineState {
  key: string;
  description: string;
  quantity: string;
  unitPriceIdr: string;
}

const INV_STATUS_META: Record<
  InvoiceStatus,
  { label: string; badgeClass: string }
> = {
  draft: {
    label: "Draft",
    badgeClass: "bg-amber-500/20 text-amber-200 border border-amber-400/35",
  },
  final: {
    label: "Final",
    badgeClass:
      "bg-emerald-500/20 text-emerald-200 border border-emerald-400/35",
  },
  void: {
    label: "Void",
    badgeClass: "bg-red-500/20 text-red-200 border border-red-400/35",
  },
};

function parseNonNegInt(raw: string): number | null {
  const cleaned = raw.trim();
  if (!/^\d+$/u.test(cleaned)) return null;
  const num = Number(cleaned);
  return Number.isSafeInteger(num) && num >= 0 ? num : null;
}

export default function InvoicesPanel({
  permissions,
  initialInvoiceId,
  onClearInitialInvoice,
}: InvoicesPanelProps) {
  const canWrite = permissions.includes("invoices:write");
  const canVoidInvoice = permissions.includes("invoices:void");
  const canWritePayment = permissions.includes("payments:write");
  const canVoidPayment = permissions.includes("payments:void");

  const listReqRef = useRef(0);
  const detailReqRef = useRef(0);
  const activeIdRef = useRef<string | null>(null);

  const [statusFilter, setStatusFilter] = useState("");
  const [unpaidOnly, setUnpaidOnly] = useState(false);
  const [invoices, setInvoices] = useState<InvoiceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(
    initialInvoiceId || null,
  );
  const [detail, setDetail] = useState<InvoiceDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [banner, setBanner] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  // Draft editor state
  const [draftLines, setDraftLines] = useState<DraftLineState[]>([]);
  const [draftDiscount, setDraftDiscount] = useState("0");
  const [draftTax, setDraftTax] = useState("0");
  const [draftPosRef, setDraftPosRef] = useState("");
  const [savingDraft, setSavingDraft] = useState(false);
  const [finalizing, setFinalizing] = useState(false);

  // Payment form state
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState<PaymentMethod>("transfer");
  const [payRef, setPayRef] = useState("");
  const [payKey, setPayKey] = useState(() => crypto.randomUUID());
  const [savingPay, setSavingPay] = useState(false);

  // Void states (inline accessible forms)
  const [showVoidInvoice, setShowVoidInvoice] = useState(false);
  const [voidInvReason, setVoidInvReason] = useState("");
  const [voidCreateReplacement, setVoidCreateReplacement] = useState(true);
  const [voidingInv, setVoidingInv] = useState(false);

  const [voidingPaymentId, setVoidingPaymentId] = useState<string | null>(null);
  const [voidPayReason, setVoidPayReason] = useState("");
  const [savingVoidPay, setSavingVoidPay] = useState(false);

  const loadInvoices = useCallback(async () => {
    const reqId = ++listReqRef.current;
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter) params.set("status", statusFilter);
      if (unpaidOnly) params.set("unpaidOnly", "1");
      const query = params.toString();
      const res = await osFetch<{ invoices: InvoiceItem[] }>(
        `/api/os/invoices${query ? `?${query}` : ""}`,
      );
      if (reqId !== listReqRef.current) return;
      setInvoices(res.invoices);
    } catch (err) {
      if (reqId !== listReqRef.current) return;
      setInvoices([]);
      setBanner({
        kind: "error",
        text:
          err instanceof OsApiError
            ? err.message
            : "Gagal memuat daftar invoice.",
      });
    } finally {
      if (reqId === listReqRef.current) setLoading(false);
    }
  }, [statusFilter, unpaidOnly]);

  const loadDetail = useCallback(async (id: string) => {
    const reqId = ++detailReqRef.current;
    setDetailLoading(true);
    setShowVoidInvoice(false);
    setVoidingPaymentId(null);
    try {
      const res = await osFetch<InvoiceDetailResponse>(
        `/api/os/invoices/${encodeURIComponent(id)}`,
      );
      if (reqId !== detailReqRef.current || activeIdRef.current !== id) return;
      setDetail(res);
      setDraftLines(
        res.lines.map((line, idx) => ({
          key: line.id || `line-${idx}`,
          description: line.description,
          quantity: String(line.quantity),
          unitPriceIdr: String(line.unit_price_idr),
        })),
      );
      setDraftDiscount(String(res.invoice.discount_idr));
      setDraftTax(String(res.invoice.tax_idr));
      setDraftPosRef(res.invoice.external_pos_reference || "");
      setPayAmount(
        res.invoice.balance_idr > 0 ? String(res.invoice.balance_idr) : "",
      );
      setPayKey(crypto.randomUUID());
    } catch (err) {
      if (reqId !== detailReqRef.current) return;
      setDetail(null);
      setBanner({
        kind: "error",
        text:
          err instanceof OsApiError
            ? err.message
            : "Gagal memuat detail invoice.",
      });
    } finally {
      if (reqId === detailReqRef.current) setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadInvoices();
  }, [loadInvoices]);

  useEffect(() => {
    if (initialInvoiceId) {
      setSelectedId(initialInvoiceId);
      onClearInitialInvoice?.();
    }
  }, [initialInvoiceId, onClearInitialInvoice]);

  useEffect(() => {
    activeIdRef.current = selectedId;
    if (selectedId) {
      void loadDetail(selectedId);
    } else {
      setDetail(null);
    }
  }, [selectedId, loadDetail]);

  async function handleSaveDraft(event: React.SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!detail) return;
    setBanner(null);

    const parsedLines = [];
    for (const line of draftLines) {
      const qty = parseNonNegInt(line.quantity);
      const price = parseNonNegInt(line.unitPriceIdr);
      if (!line.description.trim() || !qty || qty <= 0 || price === null) {
        setBanner({
          kind: "error",
          text: "Pastikan setiap item memiliki deskripsi, kuantitas bulat > 0, dan harga integer IDR.",
        });
        return;
      }
      parsedLines.push({
        description: line.description.trim(),
        quantity: qty,
        unitPriceIdr: price,
      });
    }
    const discountIdr = parseNonNegInt(draftDiscount);
    const taxIdr = parseNonNegInt(draftTax);
    if (discountIdr === null || taxIdr === null) {
      setBanner({
        kind: "error",
        text: "Diskon dan pajak harus bilangan bulat IDR non-negatif.",
      });
      return;
    }

    setSavingDraft(true);
    try {
      await osFetch(
        `/api/os/invoices/${encodeURIComponent(detail.invoice.id)}/draft`,
        {
          method: "PUT",
          body: JSON.stringify({
            lines: parsedLines,
            discountIdr,
            taxIdr,
            externalPosReference: draftPosRef.trim(),
          }),
        },
      );
      setBanner({ kind: "success", text: "Draft invoice diperbarui." });
      await Promise.all([loadDetail(detail.invoice.id), loadInvoices()]);
    } catch (err) {
      setBanner({
        kind: "error",
        text:
          err instanceof OsApiError
            ? err.message
            : "Gagal menyimpan draft invoice.",
      });
    } finally {
      setSavingDraft(false);
    }
  }

  const draftDirty =
    detail && detail.invoice.status === "draft"
      ? isDraftInvoiceDirty(
          {
            lines: detail.lines,
            discountIdr: detail.invoice.discount_idr,
            taxIdr: detail.invoice.tax_idr,
            externalPosReference: detail.invoice.external_pos_reference || "",
          },
          {
            lines: draftLines,
            discount: draftDiscount,
            tax: draftTax,
            externalPosReference: draftPosRef,
          },
        )
      : false;

  async function handleFinalize() {
    if (!detail) return;
    if (draftDirty) {
      setBanner({
        kind: "error",
        text: "Simpan perubahan draft terlebih dahulu sebelum menerbitkan invoice final.",
      });
      return;
    }
    setBanner(null);
    setFinalizing(true);
    try {
      const res = await osFetch<InvoiceDetailResponse>(
        `/api/os/invoices/${encodeURIComponent(detail.invoice.id)}/finalize`,
        { method: "POST", body: JSON.stringify({}) },
      );
      setBanner({
        kind: "success",
        text: `Invoice final diterbitkan: ${res.invoice.invoice_number}.`,
      });
      await Promise.all([loadDetail(detail.invoice.id), loadInvoices()]);
    } catch (err) {
      setBanner({
        kind: "error",
        text:
          err instanceof OsApiError
            ? err.message
            : "Gagal menerbitkan invoice final.",
      });
    } finally {
      setFinalizing(false);
    }
  }

  async function handleRecordPayment(
    event: React.SyntheticEvent<HTMLFormElement>,
  ) {
    event.preventDefault();
    if (!detail) return;
    setBanner(null);
    const amountIdr = parseNonNegInt(payAmount);
    if (amountIdr === null || amountIdr <= 0) {
      setBanner({
        kind: "error",
        text: "Nominal pembayaran harus bilangan bulat IDR positif.",
      });
      return;
    }
    setSavingPay(true);
    try {
      const res = await osFetch<{ invoice: InvoiceItem }>(
        `/api/os/invoices/${encodeURIComponent(detail.invoice.id)}/payments`,
        {
          method: "POST",
          body: JSON.stringify({
            amountIdr,
            method: payMethod,
            reference: payRef.trim(),
            idempotencyKey: payKey,
          }),
        },
      );
      setPayRef("");
      setPayKey(crypto.randomUUID());
      setBanner({
        kind: "success",
        text: `Pembayaran tercatat. Sisa tagihan: ${formatIdr(res.invoice.balance_idr)}.`,
      });
      await Promise.all([loadDetail(detail.invoice.id), loadInvoices()]);
    } catch (err) {
      setBanner({
        kind: "error",
        text:
          err instanceof OsApiError
            ? err.message
            : "Gagal mencatat pembayaran.",
      });
    } finally {
      setSavingPay(false);
    }
  }

  async function handleVoidInvoice(
    event: React.SyntheticEvent<HTMLFormElement>,
  ) {
    event.preventDefault();
    if (!detail) return;
    setBanner(null);
    setVoidingInv(true);
    try {
      const res = await osFetch<{
        voided: InvoiceDetailResponse;
        replacementDraft: InvoiceDetailResponse | null;
      }>(`/api/os/invoices/${encodeURIComponent(detail.invoice.id)}/void`, {
        method: "POST",
        body: JSON.stringify({
          reason: voidInvReason.trim(),
          createReplacementDraft: voidCreateReplacement,
        }),
      });
      setVoidInvReason("");
      setShowVoidInvoice(false);
      setBanner({
        kind: "success",
        text: res.replacementDraft
          ? "Invoice di-void dan draft pengganti telah dibuat."
          : "Invoice berhasil di-void.",
      });
      await loadInvoices();
      setSelectedId(res.replacementDraft?.invoice.id || detail.invoice.id);
      await loadDetail(res.replacementDraft?.invoice.id || detail.invoice.id);
    } catch (err) {
      setBanner({
        kind: "error",
        text:
          err instanceof OsApiError
            ? err.message
            : "Gagal melakukan void invoice.",
      });
    } finally {
      setVoidingInv(false);
    }
  }

  async function handleVoidPayment(
    event: React.SyntheticEvent<HTMLFormElement>,
  ) {
    event.preventDefault();
    if (!detail || !voidingPaymentId) return;
    setBanner(null);
    setSavingVoidPay(true);
    try {
      const res = await osFetch<{ invoice: InvoiceItem }>(
        `/api/os/payments/${encodeURIComponent(voidingPaymentId)}/void`,
        {
          method: "POST",
          body: JSON.stringify({ reason: voidPayReason.trim() }),
        },
      );
      setVoidingPaymentId(null);
      setVoidPayReason("");
      setBanner({
        kind: "success",
        text: `Pembayaran di-void. Sisa tagihan dihitung ulang: ${formatIdr(res.invoice.balance_idr)}.`,
      });
      await Promise.all([loadDetail(detail.invoice.id), loadInvoices()]);
    } catch (err) {
      setBanner({
        kind: "error",
        text:
          err instanceof OsApiError
            ? err.message
            : "Gagal melakukan void pembayaran.",
      });
    } finally {
      setSavingVoidPay(false);
    }
  }

  return (
    <div className="space-y-[1.25rem]">
      {banner ? (
        <div
          role={banner.kind === "error" ? "alert" : "status"}
          className={`rounded-[0.3125rem] border px-[1rem] py-[0.75rem] text-[0.875rem] ${
            banner.kind === "error"
              ? "border-red-400/40 bg-red-500/15 text-red-100"
              : "border-[#eaff00]/40 bg-[#eaff00]/10 text-[#f3ff9c]"
          }`}
        >
          {banner.text}
        </div>
      ) : null}

      <section className="rounded-[0.5rem] border border-white/10 bg-[#121215] p-[1.25rem]">
        <h2 className="text-[1.25rem] font-semibold text-white">
          Invoice &amp; Pembayaran Manual
        </h2>
        <p className="mt-[0.2187rem] text-[0.875rem] text-white/65">
          Seluruh nominal menggunakan integer IDR. Finalisasi hanya diizinkan
          setelah QC Work Order lulus (D28). Pembayaran penuh/parsial hanya
          untuk invoice final (D29).
        </p>

        <div className="mt-[0.875rem] flex flex-wrap items-center gap-[0.5rem]">
          {[
            ["", "Semua"],
            ["draft", "Draft"],
            ["final", "Final"],
            ["void", "Void"],
          ].map(([value, label]) => (
            <button
              key={value || "all"}
              type="button"
              onClick={() => setStatusFilter(value)}
              className={`cursor-pointer rounded-[0.25rem] px-[0.75rem] py-[0.375rem] text-[0.8125rem] font-medium transition ${
                statusFilter === value
                  ? "bg-[#eaff00] font-semibold text-black"
                  : "border border-white/15 bg-white/5 text-white/80 hover:border-white/30"
              }`}
            >
              {label}
            </button>
          ))}
          <label className="ml-[0.375rem] flex cursor-pointer items-center gap-[0.375rem] text-[0.8125rem] text-white/80">
            <input
              type="checkbox"
              checked={unpaidOnly}
              onChange={(e) => setUnpaidOnly(e.target.checked)}
              className="h-[0.9375rem] w-[0.9375rem] accent-[#eaff00]"
            />
            <span>Belum Lunas saja</span>
          </label>
        </div>
      </section>

      <div className="grid gap-[1.25rem] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
        <section className="rounded-[0.5rem] border border-white/10 bg-[#121215] p-[1.25rem]">
          <h3 className="text-[1.0312rem] font-semibold text-white">
            Daftar Invoice ({invoices.length})
          </h3>
          {loading ? (
            <p className="mt-[0.875rem] text-[0.875rem] text-white/60">
              Memuat daftar invoice...
            </p>
          ) : invoices.length === 0 ? (
            <p className="mt-[0.875rem] text-[0.875rem] text-white/60">
              Belum ada invoice pada filter ini.
            </p>
          ) : (
            <ul className="mt-[0.875rem] space-y-[0.5625rem]">
              {invoices.map((inv) => {
                const statusInfo = INV_STATUS_META[inv.status];
                const isSelected = inv.id === selectedId;
                return (
                  <li key={inv.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(inv.id)}
                      className={`w-full cursor-pointer rounded-[0.3438rem] border p-[0.8125rem] text-left transition ${
                        isSelected
                          ? "border-[#eaff00] bg-[#eaff00]/10"
                          : "border-white/10 bg-[#18181c] hover:border-white/30"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-[0.375rem]">
                        <span className="font-mono text-[0.8125rem] text-[#eaff00]">
                          {inv.invoice_number || "DRAFT (Belum Bernomor)"}
                        </span>
                        <span
                          className={`rounded-[0.1875rem] px-[0.4375rem] py-[0.125rem] font-mono text-[0.75rem] uppercase ${statusInfo.badgeClass}`}
                        >
                          {statusInfo.label}
                        </span>
                      </div>
                      <div className="mt-[0.2187rem] text-[0.9375rem] font-semibold text-white">
                        {formatIdr(inv.total_idr)}{" "}
                        <span className="text-[0.8125rem] font-normal text-white/70">
                          · Sisa {formatIdr(inv.balance_idr)}
                        </span>
                      </div>
                      <div className="mt-[0.1563rem] text-[0.8125rem] text-white/65">
                        {inv.wo_number} · {inv.customer_name || "-"} ·{" "}
                        {inv.plate_number || "-"}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="rounded-[0.5rem] border border-white/10 bg-[#121215] p-[1.25rem]">
          {!selectedId ? (
            <p className="text-[0.9375rem] text-white/60">
              Pilih invoice untuk mengedit draft, menerbitkan invoice final,
              cetak/unduh PDF, atau mencatat pembayaran manual.
            </p>
          ) : detailLoading || !detail ? (
            <p className="text-[0.9375rem] text-white/60">
              Memuat detail invoice...
            </p>
          ) : (
            <div className="space-y-[1.25rem]">
              <div className="flex flex-wrap items-start justify-between gap-[0.625rem]">
                <div>
                  <span className="font-mono text-[0.8125rem] text-[#eaff00]">
                    {detail.invoice.invoice_number || "DRAFT (Belum Bernomor)"}
                  </span>
                  <h3 className="mt-[0.1875rem] text-[1.25rem] font-semibold text-white">
                    {detail.customer?.full_name || "-"} ·{" "}
                    {detail.vehicle?.plate_number || "-"}
                  </h3>
                  <p className="mt-[0.125rem] text-[0.8125rem] text-white/70">
                    WO: {detail.workOrder?.wo_number || "-"}
                    {detail.invoice.external_pos_reference
                      ? ` · Ref POS: ${detail.invoice.external_pos_reference}`
                      : ""}
                  </p>
                </div>
                <div className="flex flex-wrap gap-[0.4375rem]">
                  <a
                    href={`/api/os/invoices/${encodeURIComponent(detail.invoice.id)}/print`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-[0.25rem] border border-white/20 px-[0.75rem] py-[0.4063rem] text-[0.8125rem] text-white hover:border-[#eaff00] hover:text-[#eaff00]"
                  >
                    Cetak HTML
                  </a>
                  <a
                    href={`/api/os/invoices/${encodeURIComponent(detail.invoice.id)}/pdf`}
                    className="rounded-[0.25rem] bg-white/15 px-[0.75rem] py-[0.4063rem] text-[0.8125rem] font-semibold text-white hover:bg-[#eaff00] hover:text-black"
                  >
                    Unduh PDF
                  </a>
                </div>
              </div>

              <div className="grid gap-[0.625rem] rounded-[0.375rem] border border-white/10 bg-[#18181c] p-[0.875rem] text-[0.875rem] sm:grid-cols-3">
                <div>
                  <span className="block text-[0.75rem] text-white/55 uppercase">
                    Total
                  </span>
                  <strong className="text-[1rem] text-white">
                    {formatIdr(detail.invoice.total_idr)}
                  </strong>
                </div>
                <div>
                  <span className="block text-[0.75rem] text-white/55 uppercase">
                    Terbayar
                  </span>
                  <strong className="text-[1rem] text-emerald-300">
                    {formatIdr(detail.invoice.paid_idr)}
                  </strong>
                </div>
                <div>
                  <span className="block text-[0.75rem] text-white/55 uppercase">
                    Sisa Tagihan
                  </span>
                  <strong className="text-[1rem] text-[#eaff00]">
                    {formatIdr(detail.invoice.balance_idr)}
                  </strong>
                </div>
              </div>

              {detail.invoice.status === "void" &&
              detail.invoice.void_reason ? (
                <div className="rounded-[0.3125rem] border border-red-400/40 bg-red-500/15 p-[0.75rem] text-[0.8125rem] text-red-100">
                  <strong>Invoice Void:</strong> {detail.invoice.void_reason}
                </div>
              ) : null}

              {detail.invoice.status === "draft" && canWrite ? (
                <form
                  onSubmit={handleSaveDraft}
                  className="space-y-[0.75rem] rounded-[0.375rem] border border-white/10 bg-[#18181c] p-[1rem]"
                >
                  <h4 className="text-[1rem] font-semibold text-white">
                    Edit Item Draft Invoice
                  </h4>
                  {draftLines.map((line, idx) => (
                    <div
                      key={line.key}
                      className="grid gap-[0.5rem] sm:grid-cols-[1fr_8rem_14rem_auto]"
                    >
                      <input
                        type="text"
                        required
                        aria-label={`Deskripsi item ${idx + 1}`}
                        value={line.description}
                        onChange={(e) =>
                          setDraftLines(
                            draftLines.map((it, i) =>
                              i === idx
                                ? { ...it, description: e.target.value }
                                : it,
                            ),
                          )
                        }
                        placeholder="Deskripsi layanan"
                        className="pw-input"
                      />
                      <input
                        type="number"
                        min={1}
                        step={1}
                        required
                        aria-label={`Kuantitas item ${idx + 1}`}
                        value={line.quantity}
                        onChange={(e) =>
                          setDraftLines(
                            draftLines.map((it, i) =>
                              i === idx
                                ? { ...it, quantity: e.target.value }
                                : it,
                            ),
                          )
                        }
                        className="pw-input"
                      />
                      <input
                        type="number"
                        min={0}
                        step={1}
                        required
                        aria-label={`Harga satuan IDR item ${idx + 1}`}
                        value={line.unitPriceIdr}
                        onChange={(e) =>
                          setDraftLines(
                            draftLines.map((it, i) =>
                              i === idx
                                ? { ...it, unitPriceIdr: e.target.value }
                                : it,
                            ),
                          )
                        }
                        className="pw-input"
                      />
                      <button
                        type="button"
                        disabled={draftLines.length <= 1}
                        onClick={() =>
                          setDraftLines(draftLines.filter((_, i) => i !== idx))
                        }
                        className="cursor-pointer rounded-[0.25rem] border border-red-400/35 px-[0.625rem] py-[0.375rem] text-[0.8125rem] text-red-200 disabled:opacity-40"
                      >
                        Hapus
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() =>
                      setDraftLines([
                        ...draftLines,
                        {
                          key: crypto.randomUUID(),
                          description: "",
                          quantity: "1",
                          unitPriceIdr: "0",
                        },
                      ])
                    }
                    className="cursor-pointer rounded-[0.25rem] border border-white/20 px-[0.75rem] py-[0.3438rem] text-[0.8125rem] text-white"
                  >
                    + Tambah Baris Item
                  </button>

                  <div className="grid gap-[0.625rem] sm:grid-cols-3">
                    <label className="grid gap-[0.2187rem]">
                      <span className="text-[0.8125rem] text-white/70">
                        Diskon (IDR)
                      </span>
                      <input
                        type="number"
                        min={0}
                        step={1}
                        value={draftDiscount}
                        onChange={(e) => setDraftDiscount(e.target.value)}
                        className="pw-input"
                      />
                    </label>
                    <label className="grid gap-[0.2187rem]">
                      <span className="text-[0.8125rem] text-white/70">
                        Pajak (IDR)
                      </span>
                      <input
                        type="number"
                        min={0}
                        step={1}
                        value={draftTax}
                        onChange={(e) => setDraftTax(e.target.value)}
                        className="pw-input"
                      />
                    </label>
                    <label className="grid gap-[0.2187rem]">
                      <span className="text-[0.8125rem] text-white/70">
                        Ref POS Eksternal (opsional)
                      </span>
                      <input
                        type="text"
                        maxLength={120}
                        value={draftPosRef}
                        onChange={(e) => setDraftPosRef(e.target.value)}
                        placeholder="No. struk POS eksisting"
                        className="pw-input"
                      />
                    </label>
                  </div>

                  <div className="flex flex-wrap gap-[0.5625rem]">
                    <button
                      type="submit"
                      disabled={savingDraft}
                      className="cursor-pointer rounded-[0.25rem] bg-white/15 px-[0.875rem] py-[0.4688rem] text-[0.8125rem] font-semibold text-white hover:bg-white/25 disabled:opacity-60"
                    >
                      {savingDraft ? "Menyimpan..." : "Simpan Draft"}
                    </button>
                    <button
                      type="button"
                      disabled={
                        finalizing || draftDirty || !detail.workOrder?.qc_passed
                      }
                      title={
                        draftDirty
                          ? "Simpan perubahan draft terlebih dahulu"
                          : !detail.workOrder?.qc_passed
                            ? "Finalisasi hanya diizinkan setelah QC Work Order lulus"
                            : undefined
                      }
                      onClick={() => void handleFinalize()}
                      className="cursor-pointer rounded-[0.25rem] bg-[#eaff00] px-[0.9375rem] py-[0.4688rem] text-[0.8125rem] font-semibold text-black disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {finalizing
                        ? "Menerbitkan..."
                        : "Terbitkan Invoice Final"}
                    </button>
                  </div>
                  {draftDirty ? (
                    <p className="text-[0.8125rem] text-amber-200">
                      Ada perubahan draft belum disimpan. Klik &quot;Simpan
                      Draft&quot; terlebih dahulu sebelum menerbitkan invoice
                      final.
                    </p>
                  ) : null}
                </form>
              ) : (
                <div className="overflow-x-auto rounded-[0.375rem] border border-white/10 bg-[#18181c] p-[0.875rem]">
                  <table className="w-full border-collapse text-left text-[0.8125rem]">
                    <thead>
                      <tr className="border-b border-white/10 text-white/60">
                        <th className="py-[0.4375rem] pr-[0.625rem]">Item</th>
                        <th className="py-[0.4375rem] pr-[0.625rem] text-right">
                          Qty
                        </th>
                        <th className="py-[0.4375rem] pr-[0.625rem] text-right">
                          Harga
                        </th>
                        <th className="py-[0.4375rem] text-right">Jumlah</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detail.lines.map((line, idx) => (
                        <tr
                          key={line.id || idx}
                          className="border-b border-white/5 text-white/90"
                        >
                          <td className="py-[0.4375rem] pr-[0.625rem]">
                            {line.description}
                          </td>
                          <td className="py-[0.4375rem] pr-[0.625rem] text-right font-mono">
                            {line.quantity}
                          </td>
                          <td className="py-[0.4375rem] pr-[0.625rem] text-right font-mono">
                            {formatIdr(line.unit_price_idr)}
                          </td>
                          <td className="py-[0.4375rem] text-right font-mono">
                            {formatIdr(line.line_total_idr)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {detail.invoice.status === "final" &&
              detail.invoice.balance_idr > 0 &&
              canWritePayment ? (
                <form
                  onSubmit={handleRecordPayment}
                  className="space-y-[0.6875rem] rounded-[0.375rem] border border-emerald-400/30 bg-emerald-500/10 p-[0.9375rem]"
                >
                  <h4 className="text-[1rem] font-semibold text-emerald-100">
                    Catat Pembayaran Manual
                  </h4>
                  <div className="grid gap-[0.625rem] sm:grid-cols-3">
                    <label className="grid gap-[0.2187rem]">
                      <span className="text-[0.8125rem] text-emerald-100/80">
                        Nominal (IDR)
                      </span>
                      <input
                        type="number"
                        min={1}
                        step={1}
                        required
                        value={payAmount}
                        onChange={(e) => setPayAmount(e.target.value)}
                        className="pw-input"
                      />
                    </label>
                    <label className="grid gap-[0.2187rem]">
                      <span className="text-[0.8125rem] text-emerald-100/80">
                        Metode
                      </span>
                      <select
                        value={payMethod}
                        onChange={(e) =>
                          setPayMethod(e.target.value as PaymentMethod)
                        }
                        className="pw-input"
                      >
                        <option value="transfer">Transfer</option>
                        <option value="cash">Cash</option>
                        <option value="qris">QRIS</option>
                        <option value="card">Kartu</option>
                        <option value="other">Lainnya</option>
                      </select>
                    </label>
                    <label className="grid gap-[0.2187rem]">
                      <span className="text-[0.8125rem] text-emerald-100/80">
                        Referensi (opsional)
                      </span>
                      <input
                        type="text"
                        maxLength={120}
                        value={payRef}
                        onChange={(e) => setPayRef(e.target.value)}
                        placeholder="No. bukti / mutasi"
                        className="pw-input"
                      />
                    </label>
                  </div>
                  <button
                    type="submit"
                    disabled={savingPay}
                    className="cursor-pointer rounded-[0.25rem] bg-emerald-400 px-[0.9375rem] py-[0.4688rem] text-[0.8125rem] font-semibold text-black disabled:opacity-60"
                  >
                    {savingPay ? "Menyimpan..." : "Simpan Pembayaran"}
                  </button>
                </form>
              ) : null}

              <div className="space-y-[0.625rem]">
                <h4 className="text-[1rem] font-semibold text-white">
                  Riwayat Pembayaran ({detail.payments.length})
                </h4>
                {detail.payments.length === 0 ? (
                  <p className="text-[0.8125rem] text-white/60">
                    Belum ada pembayaran tercatat.
                  </p>
                ) : (
                  <ul className="space-y-[0.4375rem]">
                    {detail.payments.map((p) => (
                      <li
                        key={p.id}
                        className="rounded-[0.3125rem] border border-white/10 bg-[#18181c] p-[0.75rem] text-[0.8125rem]"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-[0.5rem]">
                          <div>
                            <strong
                              className={
                                p.status === "voided"
                                  ? "text-white/45 line-through"
                                  : "text-white"
                              }
                            >
                              {formatIdr(p.amount_idr)} ·{" "}
                              {p.method.toUpperCase()}
                            </strong>
                            <span className="ml-[0.5rem] font-mono text-[0.75rem] text-white/60">
                              {formatWibDisplay(p.paid_at)}
                            </span>
                          </div>
                          <div className="flex items-center gap-[0.4375rem]">
                            <span
                              className={`rounded-[0.1563rem] px-[0.375rem] py-[0.0937rem] font-mono text-[0.75rem] uppercase ${
                                p.status === "voided"
                                  ? "bg-red-500/20 text-red-200"
                                  : "bg-emerald-500/20 text-emerald-200"
                              }`}
                            >
                              {p.status}
                            </span>
                            {canVoidPayment && p.status === "valid" ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setVoidingPaymentId(p.id);
                                  setVoidPayReason("");
                                }}
                                className="cursor-pointer rounded-[0.2187rem] border border-red-400/40 px-[0.5625rem] py-[0.1875rem] text-[0.75rem] text-red-200 hover:bg-red-500/15"
                              >
                                Void
                              </button>
                            ) : null}
                          </div>
                        </div>
                        {p.reference ? (
                          <p className="mt-[0.1563rem] text-white/65">
                            Ref: {p.reference}
                          </p>
                        ) : null}
                        {p.void_reason ? (
                          <p className="mt-[0.1563rem] text-red-200">
                            Alasan void: {p.void_reason}
                          </p>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                )}

                {voidingPaymentId ? (
                  <form
                    onSubmit={handleVoidPayment}
                    className="space-y-[0.5625rem] rounded-[0.3438rem] border border-red-400/40 bg-red-500/10 p-[0.8125rem]"
                  >
                    <label className="grid gap-[0.2187rem]">
                      <span className="text-[0.8125rem] font-semibold text-red-100">
                        Alasan Void Pembayaran (Wajib — Owner)
                      </span>
                      <input
                        type="text"
                        required
                        minLength={3}
                        value={voidPayReason}
                        onChange={(e) => setVoidPayReason(e.target.value)}
                        placeholder="Mis. Salah nominal input transfer"
                        className="pw-input"
                      />
                    </label>
                    <div className="flex gap-[0.5rem]">
                      <button
                        type="submit"
                        disabled={savingVoidPay}
                        className="cursor-pointer rounded-[0.25rem] bg-red-400 px-[0.8125rem] py-[0.375rem] text-[0.8125rem] font-semibold text-black disabled:opacity-60"
                      >
                        Konfirmasi Void Pembayaran
                      </button>
                      <button
                        type="button"
                        onClick={() => setVoidingPaymentId(null)}
                        className="cursor-pointer rounded-[0.25rem] border border-white/20 px-[0.75rem] py-[0.375rem] text-[0.8125rem] text-white"
                      >
                        Batal
                      </button>
                    </div>
                  </form>
                ) : null}
              </div>

              {canVoidInvoice && detail.invoice.status !== "void" ? (
                <div className="border-t border-white/10 pt-[0.875rem]">
                  {!showVoidInvoice ? (
                    <button
                      type="button"
                      onClick={() => setShowVoidInvoice(true)}
                      className="cursor-pointer rounded-[0.25rem] border border-red-400/40 px-[0.75rem] py-[0.375rem] text-[0.8125rem] text-red-200 hover:bg-red-500/15"
                    >
                      Void Invoice (Owner)
                    </button>
                  ) : (
                    <form
                      onSubmit={handleVoidInvoice}
                      className="space-y-[0.625rem] rounded-[0.3438rem] border border-red-400/40 bg-red-500/10 p-[0.875rem]"
                    >
                      <label className="grid gap-[0.2187rem]">
                        <span className="text-[0.8125rem] font-semibold text-red-100">
                          Alasan Void Invoice (Wajib)
                        </span>
                        <input
                          type="text"
                          required
                          minLength={3}
                          value={voidInvReason}
                          onChange={(e) => setVoidInvReason(e.target.value)}
                          placeholder="Mis. Koreksi diskon / item"
                          className="pw-input"
                        />
                      </label>
                      <label className="flex cursor-pointer items-center gap-[0.4063rem] text-[0.8125rem] text-white/90">
                        <input
                          type="checkbox"
                          checked={voidCreateReplacement}
                          onChange={(e) =>
                            setVoidCreateReplacement(e.target.checked)
                          }
                          className="h-[0.9062rem] w-[0.9062rem] accent-[#eaff00]"
                        />
                        <span>
                          Buat draft pengganti pada Work Order yang sama
                        </span>
                      </label>
                      <div className="flex gap-[0.5rem]">
                        <button
                          type="submit"
                          disabled={voidingInv}
                          className="cursor-pointer rounded-[0.25rem] bg-red-400 px-[0.8125rem] py-[0.375rem] text-[0.8125rem] font-semibold text-black disabled:opacity-60"
                        >
                          Konfirmasi Void Invoice
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowVoidInvoice(false)}
                          className="cursor-pointer rounded-[0.25rem] border border-white/20 px-[0.75rem] py-[0.375rem] text-[0.8125rem] text-white"
                        >
                          Batal
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              ) : null}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
