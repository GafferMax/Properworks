import { useEffect, useState } from "react";
import { Caption } from "./Charts";
import { Icon } from "./Icon";
import { WO_STATUS_LABELS, invoiceDisplayStatus } from "./analytics";
import {
  type BookingItem,
  type InvoiceItem,
  type WorkOrderItem,
  formatIdr,
  formatWibDisplay,
} from "./api-client";
import { scheduledAt, statuses } from "./bookings";

export type LedgerTab = "invoices" | "work-orders" | "bookings";

function csvCell(value: string | number) {
  const raw = String(value);
  const safe = /^\s*[=+@-]|^[\t\r\n]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replaceAll('"', '""')}"`;
}

function downloadCsv(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number>>,
) {
  const csv = [headers, ...rows]
    .map((row) => row.map(csvCell).join(","))
    .join("\r\n");
  const url = URL.createObjectURL(
    new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function bookingColumns(hasCustomers: boolean) {
  return [
    "Referensi",
    hasCustomers ? "Pelanggan" : "Mobil",
    "Layanan",
    "Status",
    "Unit",
    "Sumber",
    "Jadwal WIB",
  ];
}

function bookingCells(row: BookingItem, hasCustomers: boolean) {
  return [
    row.reference_code,
    hasCustomers
      ? row.customer_name || row.guest_name || "—"
      : row.make_model || "—",
    row.service_name,
    statuses[row.status],
    row.vehicle_count,
    row.source === "walk_in" ? "Manual" : "Web",
    formatWibDisplay(scheduledAt(row)).replace(/ WIB$/, ""),
  ];
}

export function exportCsv(rows: BookingItem[], hasCustomers: boolean) {
  downloadCsv(
    "properworks-booking.csv",
    bookingColumns(hasCustomers),
    rows.map((row) => bookingCells(row, hasCustomers)),
  );
}

export function exportInvoicesCsv(rows: InvoiceItem[]) {
  downloadCsv(
    "properworks-invoice-transaksi.csv",
    [
      "No. Invoice",
      "No. WO",
      "Pelanggan",
      "Kendaraan",
      "Status",
      "Total IDR",
      "Terbayar IDR",
      "Sisa IDR",
      "Waktu WIB",
    ],
    rows.map((inv) => [
      inv.invoice_number || "DRAFT",
      inv.wo_number || "—",
      inv.customer_name || "—",
      inv.plate_number
        ? `${inv.plate_number} · ${inv.make_model || ""}`
        : inv.make_model || "—",
      invoiceDisplayStatus(inv).label,
      inv.total_idr,
      inv.paid_idr,
      inv.balance_idr,
      formatWibDisplay(inv.issued_at || inv.created_at).replace(/ WIB$/, ""),
    ]),
  );
}

export function exportWorkOrdersCsv(
  rows: WorkOrderItem[],
  hasCustomers: boolean,
) {
  downloadCsv(
    "properworks-work-order.csv",
    [
      "No. WO",
      hasCustomers ? "Pelanggan & Mobil" : "Mobil",
      "Layanan",
      "Status",
      "Approval",
      "QC",
      "Masuk WIB",
    ],
    rows.map((wo) => [
      wo.wo_number,
      hasCustomers
        ? `${wo.customer_name || "—"} (${wo.plate_number || "—"})`
        : `${wo.plate_number || "—"} · ${wo.make_model || "—"}`,
      wo.service_summary,
      WO_STATUS_LABELS[wo.status],
      wo.job_approved ? "Disetujui" : "Belum",
      wo.qc_passed ? "Lulus QC" : "Belum",
      formatWibDisplay(wo.checked_in_at).replace(/ WIB$/, ""),
    ]),
  );
}

interface Props {
  records: BookingItem[];
  workOrders: WorkOrderItem[];
  invoices: InvoiceItem[];
  search: string;
  pendingOnly: boolean;
  clearPending: () => void;
  canWrite: boolean;
  canCheckIn: boolean;
  canViewFinance: boolean;
  hasCustomers: boolean;
  onOpenWorkOrder: (woId: string) => void;
  onOpenInvoice: (invoiceId: string) => void;
  onStartCheckIn: (bookingId: string) => void;
  onNewBooking: () => void;
  onOpenBooking: (bookingId: string) => void;
}

export function Transactions({
  records,
  workOrders,
  invoices,
  search,
  pendingOnly,
  clearPending,
  hasCustomers,
  canWrite,
  canCheckIn,
  canViewFinance,
  onOpenWorkOrder,
  onOpenInvoice,
  onStartCheckIn,
  onNewBooking,
  onOpenBooking,
}: Props) {
  const [tab, setTab] = useState<LedgerTab>(
    canViewFinance ? "invoices" : "work-orders",
  );
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState({ column: 6, order: -1 });
  const [selected, setSelected] = useState<string[]>([]);

  useEffect(() => {
    if (pendingOnly) {
      setTab("bookings");
    }
  }, [pendingOnly]);

  const activeTab: LedgerTab =
    !canViewFinance && tab === "invoices" ? "work-orders" : tab;

  function switchTab(next: LedgerTab) {
    setTab(next);
    setSelected([]);
    setSort({ column: next === "invoices" ? 7 : 6, order: -1 });
  }

  function changeSelection(ids: string[], checked: boolean) {
    setSelected((current) =>
      checked
        ? [...new Set([...current, ...ids])]
        : current.filter((id) => !ids.includes(id)),
    );
  }

  function sortBy(column: number) {
    setSort({ column, order: sort.column === column ? -sort.order : 1 });
  }

  // Build active dataset
  const filterTerms = [search, query]
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);

  if (activeTab === "invoices") {
    const headers = [
      "Invoice",
      "Pelanggan & Mobil",
      "Layanan",
      "Status",
      "Total",
      "Terbayar",
      "Sisa",
      "Waktu WIB",
    ];
    const woServiceById = new Map(
      workOrders.map((wo) => [wo.id, wo.service_summary]),
    );
    const rows = invoices
      .map((inv) => {
        const st = invoiceDisplayStatus(inv);
        const ts = inv.issued_at || inv.created_at;
        const values = [
          inv.invoice_number || "DRAFT",
          `${inv.customer_name || "—"}${inv.plate_number ? ` · ${inv.plate_number}` : ""}`,
          woServiceById.get(inv.work_order_id) || inv.wo_number || "—",
          st.label,
          formatIdr(inv.total_idr),
          formatIdr(inv.paid_idr),
          formatIdr(inv.balance_idr),
          formatWibDisplay(ts).replace(/ WIB$/, ""),
        ];
        return { row: inv, st, ts, values };
      })
      .filter(({ values, row }) =>
        filterTerms.every((term) =>
          `${values.join(" ")} ${row.wo_number || ""} ${row.external_pos_reference || ""}`
            .toLowerCase()
            .includes(term),
        ),
      )
      .sort((a, b) => {
        if (sort.column === 4)
          return (a.row.total_idr - b.row.total_idr) * sort.order;
        if (sort.column === 5)
          return (a.row.paid_idr - b.row.paid_idr) * sort.order;
        if (sort.column === 6)
          return (a.row.balance_idr - b.row.balance_idr) * sort.order;
        if (sort.column === 7)
          return (Date.parse(a.ts) - Date.parse(b.ts)) * sort.order;
        return (
          String(a.values[sort.column]).localeCompare(
            String(b.values[sort.column]),
            "id",
            { numeric: true },
          ) * sort.order
        );
      });

    const chosen = rows.filter(({ row }) => selected.includes(row.id));
    const all = rows.length > 0 && chosen.length === rows.length;

    return (
      <section className="transactions transactions-wide" id="bookings">
        <header>
          <Caption
            title="Transaksi & operasional"
            info="Daftar invoice, pembayaran, Work Order, dan booking. Klik baris atau ikon aksi untuk membuka detail lengkap."
          />
          <div className="segments ledger-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={true}
              aria-pressed={true}
              onClick={() => switchTab("invoices")}
            >
              Invoice ({invoices.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={false}
              aria-pressed={false}
              onClick={() => switchTab("work-orders")}
            >
              Work Order ({workOrders.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={false}
              aria-pressed={false}
              onClick={() => switchTab("bookings")}
            >
              Booking ({records.length})
            </button>
          </div>
          <label className="search">
            <Icon name="search" />
            <input
              type="search"
              aria-label="Filter transaksi"
              placeholder="Filter invoice / pelanggan..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <button
            type="button"
            className="round"
            aria-label="Ekspor CSV invoice"
            title={`Ekspor ${chosen.length || rows.length} invoice`}
            disabled={!rows.length}
            onClick={() =>
              exportInvoicesCsv(
                (chosen.length ? chosen : rows).map((item) => item.row),
              )
            }
          >
            <Icon name="download" size={18} />
          </button>
        </header>
        <div className="surface">
          <table className="table-invoices">
            <thead>
              <tr>
                <th>
                  <input
                    type="checkbox"
                    aria-label="Pilih semua invoice"
                    checked={all}
                    disabled={!rows.length}
                    onChange={(e) =>
                      changeSelection(
                        rows.map(({ row }) => row.id),
                        e.target.checked,
                      )
                    }
                  />
                </th>
                {headers.map((label, i) => (
                  <th
                    key={label}
                    aria-sort={
                      sort.column === i
                        ? sort.order === 1
                          ? "ascending"
                          : "descending"
                        : "none"
                    }
                  >
                    <button type="button" onClick={() => sortBy(i)}>
                      {label}
                      <Icon name="sort" size={13} />
                    </button>
                  </th>
                ))}
                <th>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ row, st, values }) => (
                <tr key={row.id}>
                  <td>
                    <input
                      type="checkbox"
                      aria-label={`Pilih ${row.invoice_number || row.id}`}
                      checked={selected.includes(row.id)}
                      onChange={(e) =>
                        changeSelection([row.id], e.target.checked)
                      }
                    />
                  </td>
                  {values.map((value, i) => (
                    <td key={headers[i]} data-label={headers[i]}>
                      {i === 3 ? (
                        <span className={`status st-${st.key}`}>
                          <i />
                          {value}
                        </span>
                      ) : (
                        value
                      )}
                    </td>
                  ))}
                  <td>
                    <div className="row-actions-group">
                      <a
                        className="row-action"
                        title="Unduh PDF Invoice"
                        aria-label={`Unduh PDF ${row.invoice_number || "Draft"}`}
                        href={`/api/os/invoices/${encodeURIComponent(row.id)}/pdf`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <Icon name="file" size={16} />
                      </a>
                      <button
                        type="button"
                        className="row-action"
                        title="Buka detail & bayar"
                        aria-label={`Buka invoice ${row.invoice_number || "Draft"}`}
                        onClick={() => onOpenInvoice(row.id)}
                      >
                        <Icon name="right" size={18} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!rows.length && (
            <p>
              {filterTerms.length
                ? "Tidak ada invoice yang cocok."
                : "Belum ada invoice tercatat. Lakukan check-in Work Order untuk membuat draft invoice otomatis."}
            </p>
          )}
        </div>
      </section>
    );
  }

  if (activeTab === "work-orders") {
    const headers = [
      "No. WO",
      hasCustomers ? "Pelanggan & Mobil" : "Kendaraan",
      "Layanan",
      "Status",
      "Approval",
      "QC",
      "Masuk WIB",
    ];
    const rows = workOrders
      .map((wo) => {
        const values = [
          wo.wo_number,
          hasCustomers
            ? `${wo.customer_name || "—"}${wo.plate_number ? ` · ${wo.plate_number}` : ""}`
            : `${wo.plate_number || "—"}${wo.make_model ? ` · ${wo.make_model}` : ""}`,
          wo.service_summary,
          WO_STATUS_LABELS[wo.status],
          wo.job_approved ? "Disetujui" : "Menunggu",
          wo.qc_passed ? "Lulus" : "Belum",
          formatWibDisplay(wo.checked_in_at).replace(/ WIB$/, ""),
        ];
        return { row: wo, values };
      })
      .filter(({ values }) =>
        filterTerms.every((term) =>
          values.join(" ").toLowerCase().includes(term),
        ),
      )
      .sort((a, b) => {
        if (sort.column === 6) {
          return (
            (Date.parse(a.row.checked_in_at) -
              Date.parse(b.row.checked_in_at)) *
            sort.order
          );
        }
        return (
          String(a.values[sort.column]).localeCompare(
            String(b.values[sort.column]),
            "id",
            { numeric: true },
          ) * sort.order
        );
      });

    const chosen = rows.filter(({ row }) => selected.includes(row.id));
    const all = rows.length > 0 && chosen.length === rows.length;

    return (
      <section className="transactions" id="bookings">
        <header>
          <Caption
            title="Transaksi & operasional"
            info="Daftar Work Order aktif maupun selesai. Klik panah untuk membuka approval, progres, QC, dan serah terima."
          />
          <div className="segments ledger-tabs" role="tablist">
            {canViewFinance && (
              <button
                type="button"
                role="tab"
                aria-selected={false}
                aria-pressed={false}
                onClick={() => switchTab("invoices")}
              >
                Invoice ({invoices.length})
              </button>
            )}
            <button
              type="button"
              role="tab"
              aria-selected={true}
              aria-pressed={true}
              onClick={() => switchTab("work-orders")}
            >
              Work Order ({workOrders.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={false}
              aria-pressed={false}
              onClick={() => switchTab("bookings")}
            >
              Booking ({records.length})
            </button>
          </div>
          <label className="search">
            <Icon name="search" />
            <input
              type="search"
              aria-label="Filter Work Order"
              placeholder="Filter WO / plat..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <button
            type="button"
            className="round"
            aria-label="Ekspor CSV Work Order"
            title={`Ekspor ${chosen.length || rows.length} Work Order`}
            disabled={!rows.length}
            onClick={() =>
              exportWorkOrdersCsv(
                (chosen.length ? chosen : rows).map((item) => item.row),
                hasCustomers,
              )
            }
          >
            <Icon name="download" size={18} />
          </button>
        </header>
        <div className="surface">
          <table>
            <thead>
              <tr>
                <th>
                  <input
                    type="checkbox"
                    aria-label="Pilih semua Work Order"
                    checked={all}
                    disabled={!rows.length}
                    onChange={(e) =>
                      changeSelection(
                        rows.map(({ row }) => row.id),
                        e.target.checked,
                      )
                    }
                  />
                </th>
                {headers.map((label, i) => (
                  <th
                    key={label}
                    aria-sort={
                      sort.column === i
                        ? sort.order === 1
                          ? "ascending"
                          : "descending"
                        : "none"
                    }
                  >
                    <button type="button" onClick={() => sortBy(i)}>
                      {label}
                      <Icon name="sort" size={13} />
                    </button>
                  </th>
                ))}
                <th>Buka</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ row, values }) => (
                <tr key={row.id}>
                  <td>
                    <input
                      type="checkbox"
                      aria-label={`Pilih ${row.wo_number}`}
                      checked={selected.includes(row.id)}
                      onChange={(e) =>
                        changeSelection([row.id], e.target.checked)
                      }
                    />
                  </td>
                  {values.map((value, i) => (
                    <td key={headers[i]} data-label={headers[i]}>
                      {i === 3 ? (
                        <span className={`status st-wo-${row.status}`}>
                          <i />
                          {value}
                        </span>
                      ) : (
                        value
                      )}
                    </td>
                  ))}
                  <td>
                    <button
                      type="button"
                      className="row-action"
                      aria-label={`Buka ${row.wo_number}`}
                      onClick={() => onOpenWorkOrder(row.id)}
                    >
                      <Icon name="right" size={18} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!rows.length && (
            <p>
              {filterTerms.length
                ? "Tidak ada Work Order yang cocok."
                : "Belum ada Work Order tercatat."}
            </p>
          )}
        </div>
      </section>
    );
  }

  // Bookings tab (preserves Codex's original booking ledger + direct Check-in action)
  const headers = bookingColumns(hasCustomers);
  const rows = records
    .map((row) => ({ row, values: bookingCells(row, hasCustomers) }))
    .filter(({ values }) =>
      filterTerms.every((term) =>
        values.join(" ").toLowerCase().includes(term),
      ),
    )
    .sort((a, b) => {
      if (sort.column === 6)
        return (
          (Date.parse(scheduledAt(a.row)) - Date.parse(scheduledAt(b.row))) *
          sort.order
        );
      return (
        String(a.values[sort.column]).localeCompare(
          String(b.values[sort.column]),
          "id",
          { numeric: true },
        ) * sort.order
      );
    });
  const chosen = rows.filter(({ row }) => selected.includes(row.id));
  const all = rows.length > 0 && chosen.length === rows.length;

  return (
    <section className="transactions" id="bookings">
      <header>
        <Caption
          title="Transaksi & operasional"
          info="Pilih baris untuk mengekspor booking. Booking terkonfirmasi dapat langsung di-check-in menjadi Work Order."
        />
        <div className="segments ledger-tabs" role="tablist">
          {canViewFinance && (
            <button
              type="button"
              role="tab"
              aria-selected={false}
              aria-pressed={false}
              onClick={() => switchTab("invoices")}
            >
              Invoice ({invoices.length})
            </button>
          )}
          <button
            type="button"
            role="tab"
            aria-selected={false}
            aria-pressed={false}
            onClick={() => switchTab("work-orders")}
          >
            Work Order ({workOrders.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={true}
            aria-pressed={true}
            onClick={() => switchTab("bookings")}
          >
            Booking ({records.length})
          </button>
        </div>
        {pendingOnly && (
          <button
            type="button"
            className="status pending"
            onClick={clearPending}
          >
            Menunggu <Icon name="close" size={14} />
          </button>
        )}
        <label className="search">
          <Icon name="search" />
          <input
            type="search"
            aria-label="Filter daftar"
            placeholder="Filter daftar..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        {canWrite && (
          <button type="button" className="primary" onClick={onNewBooking}>
            <Icon name="plus" size={18} />
            Input booking
          </button>
        )}
        <button
          type="button"
          className="round"
          aria-label="Ekspor hasil atau pilihan"
          title={`Ekspor ${chosen.length || rows.length} booking`}
          disabled={!rows.length}
          onClick={() =>
            exportCsv(
              (chosen.length ? chosen : rows).map((item) => item.row),
              hasCustomers,
            )
          }
        >
          <Icon name="download" size={18} />
        </button>
      </header>
      <div className="mobile-sort">
        <select
          aria-label="Urutkan berdasarkan"
          value={sort.column}
          onChange={(e) => sortBy(Number(e.target.value))}
        >
          {headers.map((label, index) => (
            <option key={label} value={index}>
              {label}
            </option>
          ))}
        </select>
        <button type="button" onClick={() => sortBy(sort.column)}>
          {sort.order === 1 ? "Naik ↑" : "Turun ↓"}
        </button>
      </div>
      <div className="surface">
        <table>
          <thead>
            <tr>
              <th>
                <input
                  type="checkbox"
                  aria-label="Pilih semua hasil"
                  checked={all}
                  disabled={!rows.length}
                  onChange={(e) =>
                    changeSelection(
                      rows.map(({ row }) => row.id),
                      e.target.checked,
                    )
                  }
                />
              </th>
              {headers.map((label, i) => (
                <th
                  key={label}
                  aria-sort={
                    sort.column === i
                      ? sort.order === 1
                        ? "ascending"
                        : "descending"
                      : "none"
                  }
                >
                  <button type="button" onClick={() => sortBy(i)}>
                    {label}
                    <Icon name="sort" size={13} />
                  </button>
                </th>
              ))}
              <th>Aksi</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ row, values }) => (
              <tr key={row.id}>
                <td>
                  <input
                    type="checkbox"
                    aria-label={`Pilih ${row.reference_code}`}
                    checked={selected.includes(row.id)}
                    onChange={(e) =>
                      changeSelection([row.id], e.target.checked)
                    }
                  />
                </td>
                {values.map((value, i) => (
                  <td key={headers[i]} data-label={headers[i]}>
                    {i === 3 ? (
                      <span className={`status ${row.status}`}>
                        <i />
                        {value}
                      </span>
                    ) : (
                      value
                    )}
                  </td>
                ))}
                <td>
                  <div className="row-actions-group">
                    {canCheckIn && row.status === "confirmed" && (
                      <button
                        type="button"
                        className="row-action row-action-accent"
                        title="Check-in & Buat Work Order"
                        aria-label={`Check-in ${row.reference_code}`}
                        onClick={() => onStartCheckIn(row.id)}
                      >
                        <Icon name="wrench" size={16} />
                      </button>
                    )}
                    <button
                      type="button"
                      className="row-action"
                      aria-label={`Detail ${row.reference_code}`}
                      onClick={() => onOpenBooking(row.id)}
                    >
                      <Icon name="right" size={18} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && (
          <p>
            {search || query || pendingOnly
              ? "Tidak ada booking yang cocok."
              : "Belum ada booking pada periode ini."}
          </p>
        )}
      </div>
    </section>
  );
}
