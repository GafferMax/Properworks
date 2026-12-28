import type React from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "./Icon";
import { PAYMENT_METHOD_LABELS, invoiceDisplayStatus } from "./analytics";
import {
  type InvoiceDetailResponse,
  type InvoiceItem,
  OsApiError,
  type PaymentMethod,
  formatIdr,
  formatWibDisplay,
  generateIdempotencyKey,
  isDraftInvoiceDirty,
  osFetch,
} from "./api-client";
import { defaultPaymentAmount, isPaymentFormDirty } from "./detail-forms";

interface Props {
  invoices: InvoiceItem[];
  permissions: string[];
  search: string;
  initialInvoiceId: string | null;
  onOpenWorkOrder: (woId: string) => void;
  onRefreshAll: () => void;
}

type InvoiceFilter = "all" | "draft" | "unpaid" | "paid" | "void";

interface DraftLineRow {
  key: string;
  description: string;
  quantity: string;
  unitPriceIdr: string;
}

export function InvoicesView({
  invoices,
  permissions,
  search,
  initialInvoiceId,
  onOpenWorkOrder,
  onRefreshAll,
}: Props) {
  const canWriteInvoice = permissions.includes("invoices:write");
  const canVoidInvoice = permissions.includes("invoices:void");
  const canWritePayment = permissions.includes("payments:write");
  const canVoidPayment = permissions.includes("payments:void");

  const [filter, setFilter] = useState<InvoiceFilter>("all");
  const [selectedId, setSelectedId] = useState<string | null>(
    initialInvoiceId || invoices[0]?.id || null,
  );
  const [detail, setDetail] = useState<InvoiceDetailResponse | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const detailReqRef = useRef(0);
  const selectedIdRef = useRef(selectedId);
  selectedIdRef.current = selectedId;
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState<{
    kind: "ok" | "err";
    text: string;
  } | null>(null);

  // Draft editor state
  const [draftLines, setDraftLines] = useState<DraftLineRow[]>([]);
  const [draftDiscount, setDraftDiscount] = useState("0");
  const [draftTax, setDraftTax] = useState("0");
  const [draftPosRef, setDraftPosRef] = useState("");

  // Payment form state
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState<PaymentMethod>("transfer");
  const [payRef, setPayRef] = useState("");
  const [payKey, setPayKey] = useState(() => generateIdempotencyKey("pay"));

  // Void invoice state
  const [showVoidInvoice, setShowVoidInvoice] = useState(false);
  const [voidInvoiceReason, setVoidInvoiceReason] = useState("");
  const [voidCreateReplacement, setVoidCreateReplacement] = useState(true);

  // Void payment state
  const [voidingPaymentId, setVoidingPaymentId] = useState<string | null>(null);
  const [voidPaymentReason, setVoidPaymentReason] = useState("");

  useEffect(() => {
    if (initialInvoiceId) setSelectedId(initialInvoiceId);
  }, [initialInvoiceId]);

  const draftDirty =
    detail?.invoice.status === "draft" &&
    isDraftInvoiceDirty(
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
    );
  const openIdRef = useRef<string | null>(null);
  openIdRef.current = detail?.invoice.id ?? null;
  const loadingIdRef = useRef<string | null>(null);
  const dirtyRef = useRef(false);
  dirtyRef.current =
    draftDirty ||
    (detail !== null && isPaymentFormDirty(detail.invoice, payAmount, payRef));

  /** A background load refreshes the open invoice but never typed input. */
  const loadDetail = useCallback(
    async (invoiceId: string, background = false) => {
      if (selectedIdRef.current !== invoiceId) return;
      // The full load already on its way brings the same fresh answer.
      if (background && loadingIdRef.current === invoiceId) return;
      loadingIdRef.current = background ? null : invoiceId;
      const reqId = ++detailReqRef.current;
      if (!background) {
        setLoadingDetail(true);
        setShowVoidInvoice(false);
        setVoidingPaymentId(null);
      }
      try {
        const res = await osFetch<InvoiceDetailResponse>(
          `/api/os/invoices/${encodeURIComponent(invoiceId)}`,
          { cache: "no-store" },
        );
        if (reqId !== detailReqRef.current) return;
        if (background && dirtyRef.current) return;
        setDetail(res);
        setDraftLines(
          res.lines.map((l, idx) => ({
            key: l.id || `line-${idx}`,
            description: l.description,
            quantity: String(l.quantity),
            unitPriceIdr: String(l.unit_price_idr),
          })),
        );
        setDraftDiscount(String(res.invoice.discount_idr));
        setDraftTax(String(res.invoice.tax_idr));
        setDraftPosRef(res.invoice.external_pos_reference || "");
        setPayAmount(defaultPaymentAmount(res.invoice));
        setPayRef("");
        setPayKey(generateIdempotencyKey("pay"));
      } catch (err) {
        if (reqId !== detailReqRef.current) return;
        if (!(background && dirtyRef.current)) setDetail(null);
        setBanner({
          kind: "err",
          text:
            err instanceof OsApiError
              ? err.message
              : "Gagal memuat detail invoice.",
        });
      } finally {
        if (reqId === detailReqRef.current) {
          loadingIdRef.current = null;
          setLoadingDetail(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    if (!selectedId && invoices.length > 0) {
      setSelectedId(invoices[0].id);
      return;
    }
    if (selectedId) {
      void loadDetail(selectedId, openIdRef.current === selectedId);
    } else {
      detailReqRef.current += 1;
      setDetail(null);
      setLoadingDetail(false);
    }
  }, [selectedId, invoices, loadDetail]);

  const parsedLines = draftLines.map((row) => {
    const qty = Number.parseInt(row.quantity || "0", 10);
    const price = Number.parseInt(row.unitPriceIdr || "0", 10);
    const safeQty = Number.isSafeInteger(qty) && qty > 0 ? qty : 0;
    const safePrice = Number.isSafeInteger(price) && price >= 0 ? price : 0;
    return {
      description: row.description.trim(),
      quantity: safeQty,
      unitPriceIdr: safePrice,
      lineTotalIdr: safeQty * safePrice,
    };
  });
  const liveSubtotal = parsedLines.reduce((sum, l) => sum + l.lineTotalIdr, 0);
  const liveDiscount = Math.max(
    0,
    Number.parseInt(draftDiscount || "0", 10) || 0,
  );
  const liveTax = Math.max(0, Number.parseInt(draftTax || "0", 10) || 0);
  const liveTotal = Math.max(0, liveSubtotal - liveDiscount + liveTax);

  async function handleSaveDraft(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!detail) return;
    setBanner(null);
    setSaving(true);
    try {
      const payloadLines = draftLines.map((row) => ({
        description: row.description.trim(),
        quantity: Number.parseInt(row.quantity, 10),
        unitPriceIdr: Number.parseInt(row.unitPriceIdr, 10),
      }));
      await osFetch(
        `/api/os/invoices/${encodeURIComponent(detail.invoice.id)}/draft`,
        {
          method: "PUT",
          body: JSON.stringify({
            lines: payloadLines,
            discountIdr: Number.parseInt(draftDiscount || "0", 10),
            taxIdr: Number.parseInt(draftTax || "0", 10),
            externalPosReference: draftPosRef.trim(),
          }),
        },
      );
      setBanner({ kind: "ok", text: "Perubahan draft invoice tersimpan." });
      onRefreshAll();
      await loadDetail(detail.invoice.id);
    } catch (err) {
      setBanner({
        kind: "err",
        text:
          err instanceof OsApiError
            ? err.message
            : "Gagal menyimpan draft invoice.",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleFinalize() {
    if (!detail) return;
    if (draftDirty) {
      setBanner({
        kind: "err",
        text: "Simpan perubahan draft terlebih dahulu sebelum menerbitkan invoice final.",
      });
      return;
    }
    setBanner(null);
    setSaving(true);
    try {
      const res = await osFetch<InvoiceDetailResponse>(
        `/api/os/invoices/${encodeURIComponent(detail.invoice.id)}/finalize`,
        {
          method: "POST",
          body: JSON.stringify({}),
        },
      );
      setBanner({
        kind: "ok",
        text: `Invoice final diterbitkan: ${res.invoice.invoice_number}. Invoice kini bersifat permanen.`,
      });
      onRefreshAll();
      await loadDetail(detail.invoice.id);
    } catch (err) {
      setBanner({
        kind: "err",
        text:
          err instanceof OsApiError
            ? err.message
            : "Gagal menerbitkan invoice final.",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleRecordPayment(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!detail) return;
    setBanner(null);
    setSaving(true);
    try {
      const amountIdr = Number.parseInt(payAmount, 10);
      const res = await osFetch<{
        invoice: InvoiceItem;
      }>(`/api/os/invoices/${encodeURIComponent(detail.invoice.id)}/payments`, {
        method: "POST",
        body: JSON.stringify({
          amountIdr,
          method: payMethod,
          idempotencyKey: payKey,
          reference: payRef.trim() || undefined,
        }),
      });
      setBanner({
        kind: "ok",
        text: `Pembayaran ${formatIdr(amountIdr)} tercatat. Sisa tagihan: ${formatIdr(res.invoice.balance_idr)}.`,
      });
      setPayKey(generateIdempotencyKey("pay"));
      onRefreshAll();
      await loadDetail(detail.invoice.id);
    } catch (err) {
      setBanner({
        kind: "err",
        text:
          err instanceof OsApiError
            ? err.message
            : "Gagal mencatat pembayaran.",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleVoidPayment(paymentId: string) {
    if (!detail) return;
    setBanner(null);
    setSaving(true);
    try {
      await osFetch(`/api/os/payments/${encodeURIComponent(paymentId)}/void`, {
        method: "POST",
        body: JSON.stringify({ reason: voidPaymentReason.trim() }),
      });
      setVoidingPaymentId(null);
      setVoidPaymentReason("");
      setBanner({
        kind: "ok",
        text: "Pembayaran di-void dan saldo invoice telah dihitung ulang.",
      });
      onRefreshAll();
      await loadDetail(detail.invoice.id);
    } catch (err) {
      setBanner({
        kind: "err",
        text:
          err instanceof OsApiError
            ? err.message
            : "Gagal mem-void pembayaran.",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleVoidInvoice(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!detail) return;
    setBanner(null);
    setSaving(true);
    try {
      const res = await osFetch<{
        voided: InvoiceDetailResponse;
        replacementDraft: InvoiceDetailResponse | null;
      }>(`/api/os/invoices/${encodeURIComponent(detail.invoice.id)}/void`, {
        method: "POST",
        body: JSON.stringify({
          reason: voidInvoiceReason.trim(),
          createReplacementDraft: voidCreateReplacement,
        }),
      });
      setShowVoidInvoice(false);
      setVoidInvoiceReason("");
      setBanner({
        kind: "ok",
        text: res.replacementDraft
          ? "Invoice di-void dan draft koreksi baru telah dibuat pada Work Order ini."
          : "Invoice berhasil di-void dengan jejak audit.",
      });
      onRefreshAll();
      if (res.replacementDraft) {
        setSelectedId(res.replacementDraft.invoice.id);
        await loadDetail(res.replacementDraft.invoice.id);
      } else {
        await loadDetail(detail.invoice.id);
      }
    } catch (err) {
      setBanner({
        kind: "err",
        text:
          err instanceof OsApiError ? err.message : "Gagal mem-void invoice.",
      });
    } finally {
      setSaving(false);
    }
  }

  const term = search.trim().toLowerCase();
  const visibleInvoices = invoices.filter((inv) => {
    const st = invoiceDisplayStatus(inv).key;
    if (filter !== "all" && st !== filter) return false;
    if (!term) return true;
    return [
      inv.invoice_number || "draft",
      inv.wo_number || "",
      inv.customer_name || "",
      inv.plate_number || "",
      inv.make_model || "",
      inv.external_pos_reference || "",
    ]
      .join(" ")
      .toLowerCase()
      .includes(term);
  });

  const finalInvoices = invoices.filter((i) => i.status === "final");
  const sumBilled = finalInvoices.reduce((s, i) => s + i.total_idr, 0);
  const sumPaid = finalInvoices.reduce((s, i) => s + i.paid_idr, 0);
  const sumBalance = finalInvoices.reduce((s, i) => s + i.balance_idr, 0);

  return (
    <div className="ov-module">
      <div className="heading">
        <h1>Invoice &amp; Pembayaran</h1>
        <div className="ov-pills">
          {(
            [
              ["all", "Semua"],
              ["draft", "Draft"],
              ["unpaid", "Belum Lunas"],
              ["paid", "Lunas"],
              ["void", "Void"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className="ov-pill"
              aria-pressed={filter === id}
              onClick={() => setFilter(id)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="ov-kpi-strip">
        <div className="surface">
          <small>Total Tagihan Final</small>
          <b>{formatIdr(sumBilled)}</b>
        </div>
        <div className="surface">
          <small>Total Terbayar</small>
          <b className="ov-green">{formatIdr(sumPaid)}</b>
        </div>
        <div className="surface">
          <small>Sisa Piutang</small>
          <b className={sumBalance > 0 ? "ov-accent" : ""}>
            {formatIdr(sumBalance)}
          </b>
        </div>
      </div>

      {banner && (
        <div
          role={banner.kind === "err" ? "alert" : "status"}
          className={`ov-banner ov-banner-${banner.kind}`}
        >
          <span>{banner.text}</span>
          <button
            type="button"
            aria-label="Tutup pesan"
            onClick={() => setBanner(null)}
          >
            <Icon name="close" size={16} />
          </button>
        </div>
      )}

      <div className="ov-split">
        <section className="ov-list-pane">
          <header>
            <h2>Daftar Invoice ({visibleInvoices.length})</h2>
          </header>
          <div className="surface ov-list-surface">
            {visibleInvoices.length === 0 ? (
              <p className="empty">Belum ada invoice sesuai filter.</p>
            ) : (
              <ul className="ov-cards">
                {visibleInvoices.map((inv) => {
                  const st = invoiceDisplayStatus(inv);
                  return (
                    <li key={inv.id}>
                      <button
                        type="button"
                        className={`ov-card ${inv.id === selectedId ? "is-active" : ""}`}
                        onClick={() => setSelectedId(inv.id)}
                      >
                        <div className="ov-card-top">
                          <span className="ov-mono">
                            {inv.invoice_number || "DRAFT"}
                          </span>
                          <span className={`status st-${st.key}`}>
                            <i />
                            {st.label}
                          </span>
                        </div>
                        <strong className="ov-card-title">
                          {inv.customer_name || "—"}
                          {inv.plate_number ? ` · ${inv.plate_number}` : ""}
                        </strong>
                        <div className="ov-card-meta">
                          <span>{inv.wo_number || "—"}</span>
                          <span>{inv.make_model || "—"}</span>
                        </div>
                        <div className="ov-card-money">
                          <span>Total {formatIdr(inv.total_idr)}</span>
                          <strong
                            className={
                              inv.balance_idr > 0 ? "ov-accent" : "ov-green"
                            }
                          >
                            Sisa {formatIdr(inv.balance_idr)}
                          </strong>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>

        <section className="ov-detail-pane">
          <header>
            <h2>
              {detail
                ? detail.invoice.invoice_number || "Draft Invoice"
                : "Detail Invoice & Bayar"}
            </h2>
            {detail && (
              <div className="ov-actions">
                {detail.workOrder && (
                  <button
                    type="button"
                    className="ov-btn ov-btn-sm"
                    onClick={() =>
                      detail.workOrder && onOpenWorkOrder(detail.workOrder.id)
                    }
                  >
                    <Icon name="wrench" size={15} />
                    {detail.workOrder.wo_number}
                  </button>
                )}
                <a
                  className="ov-btn ov-btn-sm"
                  href={`/api/os/invoices/${encodeURIComponent(detail.invoice.id)}/print`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Icon name="printer" size={15} />
                  Cetak HTML
                </a>
                <a
                  className="primary ov-btn-sm"
                  href={`/api/os/invoices/${encodeURIComponent(detail.invoice.id)}/pdf`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Icon name="download" size={15} />
                  Unduh PDF
                </a>
              </div>
            )}
          </header>
          <div className="surface ov-detail-surface">
            {!selectedId ? (
              <p className="empty">
                Pilih invoice di sisi kiri untuk mengedit draft, menerbitkan
                invoice final, mencetak PDF, atau mencatat pembayaran manual.
              </p>
            ) : loadingDetail || !detail ? (
              <p className="empty">Memuat detail invoice...</p>
            ) : (
              <div className="ov-detail-body">
                <div className="ov-detail-head">
                  <div>
                    <span className="ov-mono">
                      {detail.invoice.invoice_number || "DRAFT BELUM BERNOMOR"}
                      {detail.workOrder
                        ? ` · ${detail.workOrder.wo_number}`
                        : ""}
                    </span>
                    <h3>
                      {detail.customer?.full_name || "—"} ·{" "}
                      {detail.vehicle?.plate_number || "—"}
                    </h3>
                    <small>
                      {detail.vehicle?.make_model || "—"}
                      {detail.invoice.external_pos_reference
                        ? ` · Ref POS: ${detail.invoice.external_pos_reference}`
                        : ""}
                    </small>
                  </div>
                  <span
                    className={`status st-${invoiceDisplayStatus(detail.invoice).key}`}
                  >
                    <i />
                    {invoiceDisplayStatus(detail.invoice).label}
                  </span>
                </div>

                {detail.invoice.status === "void" && (
                  <div className="ov-banner ov-banner-err">
                    <span>
                      Invoice di-void:{" "}
                      <strong>{detail.invoice.void_reason}</strong> (
                      {detail.invoice.voided_at
                        ? formatWibDisplay(detail.invoice.voided_at)
                        : ""}
                      )
                    </span>
                  </div>
                )}

                {detail.invoice.correction_of_invoice_id && (
                  <p className="ov-hint">
                    Draft koreksi dari invoice sebelumnya (jejak audit
                    terhubung).
                  </p>
                )}

                {/* DRAFT EDITOR */}
                {detail.invoice.status === "draft" && canWriteInvoice ? (
                  <form onSubmit={handleSaveDraft} className="ov-block">
                    <div className="ov-block-head">
                      <h4>Item Layanan (Draft — Integer IDR)</h4>
                      <span
                        className={`ov-chip ${detail.workOrder?.qc_passed ? "ok" : ""}`}
                      >
                        {detail.workOrder?.qc_passed
                          ? "WO Lulus QC · Siap Finalisasi"
                          : "Menunggu QC Lulus di WO"}
                      </span>
                    </div>

                    <div className="ov-line-list">
                      {draftLines.map((row, idx) => (
                        <div key={row.key} className="ov-line-row">
                          <input
                            type="text"
                            required
                            aria-label={`Deskripsi item ${idx + 1}`}
                            placeholder="Deskripsi layanan / item"
                            value={row.description}
                            onChange={(e) => {
                              const next = [...draftLines];
                              next[idx] = {
                                ...row,
                                description: e.target.value,
                              };
                              setDraftLines(next);
                            }}
                          />
                          <input
                            type="number"
                            required
                            min={1}
                            step={1}
                            aria-label={`Qty item ${idx + 1}`}
                            value={row.quantity}
                            onChange={(e) => {
                              const next = [...draftLines];
                              next[idx] = { ...row, quantity: e.target.value };
                              setDraftLines(next);
                            }}
                          />
                          <input
                            type="number"
                            required
                            min={0}
                            step={1}
                            aria-label={`Harga satuan item ${idx + 1}`}
                            value={row.unitPriceIdr}
                            onChange={(e) => {
                              const next = [...draftLines];
                              next[idx] = {
                                ...row,
                                unitPriceIdr: e.target.value,
                              };
                              setDraftLines(next);
                            }}
                          />
                          <button
                            type="button"
                            className="ov-btn ov-btn-icon"
                            aria-label="Hapus item"
                            disabled={draftLines.length <= 1}
                            onClick={() =>
                              setDraftLines(
                                draftLines.filter((_, i) => i !== idx),
                              )
                            }
                          >
                            <Icon name="close" size={14} />
                          </button>
                        </div>
                      ))}
                    </div>

                    <button
                      type="button"
                      className="ov-btn ov-btn-sm"
                      onClick={() =>
                        setDraftLines([
                          ...draftLines,
                          {
                            key: generateIdempotencyKey("ln"),
                            description: "",
                            quantity: "1",
                            unitPriceIdr: "0",
                          },
                        ])
                      }
                    >
                      <Icon name="plus" size={14} />
                      Tambah Item
                    </button>

                    <div className="ov-form-grid">
                      <label className="ov-field">
                        <span>Diskon (IDR)</span>
                        <input
                          type="number"
                          min={0}
                          step={1}
                          value={draftDiscount}
                          onChange={(e) => setDraftDiscount(e.target.value)}
                        />
                      </label>
                      <label className="ov-field">
                        <span>Pajak (IDR)</span>
                        <input
                          type="number"
                          min={0}
                          step={1}
                          value={draftTax}
                          onChange={(e) => setDraftTax(e.target.value)}
                        />
                      </label>
                      <label className="ov-field ov-span-2">
                        <span>Referensi POS Eksternal (opsional · G2)</span>
                        <input
                          type="text"
                          value={draftPosRef}
                          onChange={(e) => setDraftPosRef(e.target.value)}
                          placeholder="Nomor nota aplikasi POS eksisting bila digunakan berdampingan"
                        />
                      </label>
                    </div>

                    <div className="ov-totals-box">
                      <div>
                        <span>Subtotal</span>
                        <strong>{formatIdr(liveSubtotal)}</strong>
                      </div>
                      <div>
                        <span>Diskon</span>
                        <strong>-{formatIdr(liveDiscount)}</strong>
                      </div>
                      <div>
                        <span>Pajak</span>
                        <strong>{formatIdr(liveTax)}</strong>
                      </div>
                      <div className="grand">
                        <span>Total Tagihan</span>
                        <strong>{formatIdr(liveTotal)}</strong>
                      </div>
                    </div>

                    <div className="ov-actions">
                      <button
                        type="submit"
                        className="ov-btn"
                        disabled={saving}
                      >
                        Simpan Draft
                      </button>
                      <button
                        type="button"
                        className="primary"
                        disabled={saving || !detail.workOrder?.qc_passed}
                        title={
                          detail.workOrder?.qc_passed
                            ? "Terbitkan nomor invoice final permanen"
                            : "Selesaikan & luluskan QC Work Order terlebih dahulu"
                        }
                        onClick={() => void handleFinalize()}
                      >
                        <Icon name="shield" size={16} />
                        Terbitkan Invoice Final
                      </button>
                    </div>
                  </form>
                ) : (
                  /* READ-ONLY FINAL / VOID LINES */
                  <div className="ov-block">
                    <h4>Rincian Item Permanen</h4>
                    <ul className="ov-readonly-lines">
                      {detail.lines.map((line) => (
                        <li key={line.id}>
                          <div>
                            <strong>{line.description}</strong>
                            <small>
                              {line.quantity} × {formatIdr(line.unit_price_idr)}
                            </small>
                          </div>
                          <span className="ov-mono">
                            {formatIdr(line.line_total_idr)}
                          </span>
                        </li>
                      ))}
                    </ul>
                    <div className="ov-totals-box">
                      <div>
                        <span>Subtotal</span>
                        <strong>
                          {formatIdr(detail.invoice.subtotal_idr)}
                        </strong>
                      </div>
                      <div>
                        <span>Diskon</span>
                        <strong>
                          -{formatIdr(detail.invoice.discount_idr)}
                        </strong>
                      </div>
                      <div>
                        <span>Pajak</span>
                        <strong>{formatIdr(detail.invoice.tax_idr)}</strong>
                      </div>
                      <div className="grand">
                        <span>Total Tagihan</span>
                        <strong>{formatIdr(detail.invoice.total_idr)}</strong>
                      </div>
                      <div>
                        <span>Terbayar</span>
                        <strong className="ov-green">
                          {formatIdr(detail.invoice.paid_idr)}
                        </strong>
                      </div>
                      <div className="grand">
                        <span>Sisa Tagihan</span>
                        <strong
                          className={
                            detail.invoice.balance_idr > 0
                              ? "ov-accent"
                              : "ov-green"
                          }
                        >
                          {formatIdr(detail.invoice.balance_idr)}
                        </strong>
                      </div>
                    </div>
                  </div>
                )}

                {/* MANUAL PAYMENT FORM */}
                {detail.invoice.status === "final" &&
                  detail.invoice.balance_idr > 0 &&
                  canWritePayment && (
                    <form onSubmit={handleRecordPayment} className="ov-block">
                      <div className="ov-block-head">
                        <h4>Catat Pembayaran Manual</h4>
                        <div className="ov-quick-chips">
                          <button
                            type="button"
                            className="ov-chip"
                            onClick={() =>
                              setPayAmount(String(detail.invoice.balance_idr))
                            }
                          >
                            Lunas ({formatIdr(detail.invoice.balance_idr)})
                          </button>
                          {detail.invoice.balance_idr >= 2 && (
                            <button
                              type="button"
                              className="ov-chip"
                              onClick={() =>
                                setPayAmount(
                                  String(
                                    Math.floor(detail.invoice.balance_idr / 2),
                                  ),
                                )
                              }
                            >
                              50% (
                              {formatIdr(
                                Math.floor(detail.invoice.balance_idr / 2),
                              )}
                              )
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="ov-form-grid">
                        <label className="ov-field">
                          <span>Nominal Pembayaran (IDR) *</span>
                          <input
                            type="number"
                            required
                            min={1}
                            max={detail.invoice.balance_idr}
                            step={1}
                            value={payAmount}
                            onChange={(e) => setPayAmount(e.target.value)}
                          />
                        </label>
                        <label className="ov-field">
                          <span>Metode Pembayaran *</span>
                          <select
                            value={payMethod}
                            onChange={(e) =>
                              setPayMethod(e.target.value as PaymentMethod)
                            }
                          >
                            {(
                              Object.entries(PAYMENT_METHOD_LABELS) as Array<
                                [PaymentMethod, string]
                              >
                            ).map(([k, label]) => (
                              <option key={k} value={k}>
                                {label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="ov-field ov-span-2">
                          <span>Referensi / No. Bukti (opsional)</span>
                          <input
                            type="text"
                            value={payRef}
                            onChange={(e) => setPayRef(e.target.value)}
                            placeholder="Mis. BCA-8899 / QRIS-2026 / Kwitansi Tunai"
                          />
                        </label>
                      </div>
                      <div className="ov-actions">
                        <button
                          type="submit"
                          className="primary"
                          disabled={saving}
                        >
                          <Icon name="cash" size={16} />
                          {saving ? "Menyimpan..." : "Catat Pembayaran"}
                        </button>
                      </div>
                    </form>
                  )}

                {/* PAYMENT HISTORY */}
                <div className="ov-block">
                  <h4>Riwayat Pembayaran ({detail.payments.length})</h4>
                  {detail.payments.length === 0 ? (
                    <p className="ov-hint">
                      {detail.invoice.status === "draft"
                        ? "Pembayaran hanya dapat dicatat setelah invoice berstatus Final (tanpa deposit pada draft)."
                        : "Belum ada pembayaran tercatat untuk invoice ini."}
                    </p>
                  ) : (
                    <ul className="ov-readonly-lines">
                      {detail.payments.map((pay) => (
                        <li
                          key={pay.id}
                          className={pay.status === "voided" ? "is-voided" : ""}
                        >
                          <div>
                            <strong>
                              {PAYMENT_METHOD_LABELS[pay.method] || pay.method}
                              {pay.reference ? ` · ${pay.reference}` : ""}
                            </strong>
                            <small>
                              {formatWibDisplay(pay.paid_at)}
                              {pay.status === "voided"
                                ? ` · VOID: ${pay.void_reason}`
                                : ""}
                            </small>
                          </div>
                          <div className="ov-pay-right">
                            <span className="ov-mono">
                              {formatIdr(pay.amount_idr)}
                            </span>
                            {canVoidPayment && pay.status === "valid" && (
                              <button
                                type="button"
                                className="ov-btn ov-btn-danger ov-btn-sm"
                                onClick={() => {
                                  setVoidingPaymentId(pay.id);
                                  setVoidPaymentReason("");
                                }}
                              >
                                Void
                              </button>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}

                  {voidingPaymentId && canVoidPayment && (
                    <div className="ov-danger-box">
                      <p>
                        Void pembayaran (khusus Owner). Saldo invoice akan
                        dihitung ulang otomatis.
                      </p>
                      <input
                        type="text"
                        className="ov-input"
                        value={voidPaymentReason}
                        onChange={(e) => setVoidPaymentReason(e.target.value)}
                        placeholder="Alasan void pembayaran (min. 3 karakter)..."
                      />
                      <div className="ov-actions">
                        <button
                          type="button"
                          className="ov-btn ov-btn-danger"
                          disabled={
                            saving || voidPaymentReason.trim().length < 3
                          }
                          onClick={() =>
                            void handleVoidPayment(voidingPaymentId)
                          }
                        >
                          Konfirmasi Void Pembayaran
                        </button>
                        <button
                          type="button"
                          className="ov-btn"
                          onClick={() => setVoidingPaymentId(null)}
                        >
                          Batal
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* OWNER-ONLY VOID INVOICE */}
                {canVoidInvoice && detail.invoice.status !== "void" && (
                  <div className="ov-block">
                    {!showVoidInvoice ? (
                      <button
                        type="button"
                        className="ov-btn ov-btn-danger ov-btn-sm"
                        onClick={() => setShowVoidInvoice(true)}
                      >
                        <Icon name="ban" size={15} />
                        Void Invoice (Khusus Owner)
                      </button>
                    ) : (
                      <form
                        onSubmit={handleVoidInvoice}
                        className="ov-danger-box"
                      >
                        <p>
                          Void invoice menyimpan rekam jejak audit permanen
                          (tidak menghapus data).
                        </p>
                        <input
                          type="text"
                          required
                          minLength={3}
                          className="ov-input"
                          value={voidInvoiceReason}
                          onChange={(e) => setVoidInvoiceReason(e.target.value)}
                          placeholder="Alasan pembatalan / koreksi invoice..."
                        />
                        <label className="ov-check-row">
                          <input
                            type="checkbox"
                            checked={voidCreateReplacement}
                            onChange={(e) =>
                              setVoidCreateReplacement(e.target.checked)
                            }
                          />
                          <span>
                            Buat draft koreksi baru pada Work Order ini
                          </span>
                        </label>
                        <div className="ov-actions">
                          <button
                            type="submit"
                            className="ov-btn ov-btn-danger"
                            disabled={
                              saving || voidInvoiceReason.trim().length < 3
                            }
                          >
                            Konfirmasi Void Invoice
                          </button>
                          <button
                            type="button"
                            className="ov-btn"
                            onClick={() => setShowVoidInvoice(false)}
                          >
                            Batal
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
