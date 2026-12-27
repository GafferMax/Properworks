import { hasPermission, requirePermission } from "./rbac.mjs";

export const REFERRAL_CHANNELS = Object.freeze([
  "direct",
  "whatsapp",
  "sales_dealer",
  "repeat",
]);

export const SERVICE_WORKFLOWS = Object.freeze({
  wash: Object.freeze({
    category: "wash",
    label: "Premium Wash / Car Wash",
    sourceStatus: "client-reported",
    verifiedByPic: false,
    stages: Object.freeze([
      "pick up + checklist",
      "kaki-kaki, vakum interior, dressing panel",
      "bilas bodi, ruang mesin",
      "foam, bilas",
      "blower",
      "sealant wax, semir ban",
      "antar",
    ]),
  }),
  coating: Object.freeze({
    category: "coating",
    label: "Nano Ceramic Coating",
    sourceStatus: "client-reported",
    verifiedByPic: false,
    stages: Object.freeze([
      "pick up",
      "wash",
      "polishing",
      "detailing eksterior dan interior",
      "nano ceramic coating",
    ]),
  }),
  ppf: Object.freeze({
    category: "ppf",
    label: "Paint Protection Film (PPF)",
    sourceStatus: "client-reported",
    verifiedByPic: false,
    stages: Object.freeze([
      "wash",
      "polishing dan detailing",
      "pasang PPF",
      "curing",
      "antar",
    ]),
  }),
});

export function getServiceWorkflow(category) {
  if (typeof category !== "string") return null;
  const key = category.trim().toLowerCase();
  if (!Object.hasOwn(SERVICE_WORKFLOWS, key)) return null;
  return SERVICE_WORKFLOWS[key];
}

export const TEAM_STRUCTURE = Object.freeze([
  Object.freeze({
    id: "pic_qc",
    count: 1,
    roleLabel: "PIC alur, QC, dan persiapan bahan/alat",
    authorityVerified: false,
  }),
  Object.freeze({
    id: "polishing_coating",
    count: 1,
    roleLabel: "Polishing, detailing, coating",
    authorityVerified: false,
  }),
  Object.freeze({
    id: "wash_detailing_bay",
    count: 3,
    roleLabel: "Bay wash dan detailing",
    authorityVerified: false,
  }),
  Object.freeze({
    id: "marketing_pickup_content",
    count: 1,
    roleLabel: "Marketing, pick up, konten",
    authorityVerified: false,
  }),
]);

export const REPORTED_PRODUCTS = Object.freeze([
  Object.freeze({
    id: "coating-reported",
    category: "coating",
    brandReported: "Crystal Shield",
    spellingVerified: false,
    warrantyYearsReported: 3,
    termsVerified: false,
    verificationNote:
      "Ejaan merek perlu dicek dan syarat & ketentuan garansi 3 tahun belum diterima (belum sign-off G2).",
  }),
  Object.freeze({
    id: "ppf-reported",
    category: "ppf",
    brandReported: "Nippon",
    spellingVerified: true,
    warrantyYearsReported: 5,
    termsVerified: false,
    verificationNote:
      "Syarat & ketentuan garansi 5 tahun belum diterima (belum sign-off G2).",
  }),
]);

export function isProductPubliclyPublishable(product) {
  return Boolean(
    product &&
      product.spellingVerified === true &&
      product.termsVerified === true,
  );
}

export const CLIENT_DATA_GAPS = Object.freeze([
  Object.freeze({
    id: "p0-business-identity",
    priority: "P0",
    topic:
      "Nama legal/usaha resmi, alamat jalan lengkap, jam operasional, dan nomor WhatsApp bisnis resmi",
    status: "BELUM_ADA",
  }),
  Object.freeze({
    id: "p0-pricing-duration",
    priority: "P0",
    topic: "Daftar harga resmi & durasi standar per layanan / ukuran kendaraan",
    status: "BELUM_ADA",
  }),
  Object.freeze({
    id: "p0-product-warranty",
    priority: "P0",
    topic:
      "Verifikasi ejaan merek coating (Crystal Shield?) serta dokumen syarat & ketentuan garansi 3 tahun / 5 tahun",
    status: "BELUM_ADA",
  }),
  Object.freeze({
    id: "p0-marketing-spend-period",
    priority: "P0",
    topic:
      "Periode biaya pemasaran Rp650.000 (bulanan / per kampanye / lainnya)",
    status: "BELUM_ADA",
  }),
  Object.freeze({
    id: "p0-pos-system",
    priority: "P0",
    topic:
      "Nama aplikasi POS eksisting dan keputusan pemakaian berdampingan dengan Properworks OS",
    status: "BELUM_ADA",
  }),
  Object.freeze({
    id: "p1-social-insights",
    priority: "P1",
    topic: "Insight IG/FB/TikTok 90 hari",
    status: "BELUM_ADA",
  }),
  Object.freeze({
    id: "p1-wa-leads",
    priority: "P1",
    topic:
      "Data lead WhatsApp (response time, penawaran, booking, batal, alasan tidak beli)",
    status: "BELUM_ADA",
  }),
  Object.freeze({
    id: "p1-visit-history",
    priority: "P1",
    topic: "Histori kunjungan pelanggan",
    status: "BELUM_ADA",
  }),
  Object.freeze({
    id: "p1-competitor-prices",
    priority: "P1",
    topic: "Contoh harga kompetitor",
    status: "BELUM_ADA",
  }),
  Object.freeze({
    id: "p1-payment-steps",
    priority: "P1",
    topic: "Langkah pembayaran aktual",
    status: "BELUM_ADA",
  }),
  Object.freeze({
    id: "p2-staff-authority",
    priority: "P2",
    topic: "Kewenangan tiap staf (mapping role & batas persetujuan)",
    status: "BELUM_ADA",
  }),
  Object.freeze({
    id: "p2-invoice-format",
    priority: "P2",
    topic: "Format invoice resmi",
    status: "BELUM_ADA",
  }),
  Object.freeze({
    id: "p2-extra-work-complaints",
    priority: "P2",
    topic: "Aturan persetujuan kerja tambahan dan penanganan komplain",
    status: "BELUM_ADA",
  }),
  Object.freeze({
    id: "p2-consent-retention-access",
    priority: "P2",
    topic:
      "Izin komunikasi (consent), masa simpan (retensi), dan aturan akses data",
    status: "BELUM_ADA",
  }),
  Object.freeze({
    id: "p2-infra-integrations",
    priority: "P2",
    topic:
      "Keputusan payment gateway, WhatsApp API, hosting, backup, dan domain",
    status: "BELUM_ADA",
  }),
  Object.freeze({
    id: "p2-pilot-training-uat",
    priority: "P2",
    topic: "Kriteria pilot, pelatihan, dan penanggung jawab UAT",
    status: "BELUM_ADA",
  }),
]);

const COMMERCIAL_CONTEXT = Object.freeze({
  bookingPolicy: "all_services_require_booking",
  bookingPolicyLabel: "Semua perawatan wajib booking",
  monthlyNewCustomersRange: "1-5 / bulan",
  monthlyRepeatCustomersRange: "5-20 / bulan",
  primaryPriceObjection: "mahal",
  washPositioning:
    "Hanya car wash / premium wash (kompetitor memiliki cuci reguler)",
  qualityComplaintsReported: "Belum ada komplain kualitas",
  marketingSpendIdrReported: 650_000,
  marketingSpendPeriod: "BELUM_ADA",
  adChannelsReported: Object.freeze(["WhatsApp (utama)", "FB/IG (jarang)"]),
  partnershipsReported: Object.freeze(["Sales dealer"]),
  invoiceSystemReported: "aplikasi POS",
  posAppName: "BELUM_ADA",
  d31PickupBoundary:
    "Pick-up & antar hanya dicatat sebagai preferensi manual pada booking (tanpa modul driver/trip/GPS sesuai D31)",
});

export function getOperationsProfile(actor) {
  requirePermission(actor, "dashboard:read");
  const includeCommercial = hasPermission(actor.role, "customers:read");
  const totalStaffCount = TEAM_STRUCTURE.reduce((sum, g) => sum + g.count, 0);

  return {
    sourceDate: "2026-12-27",
    verificationStatus: "client-reported",
    g2SignedOff: false,
    workflows: SERVICE_WORKFLOWS,
    teamStructure: TEAM_STRUCTURE,
    totalStaffCount,
    commercialContext: includeCommercial ? COMMERCIAL_CONTEXT : null,
    reportedProducts: includeCommercial
      ? REPORTED_PRODUCTS.map((product) => ({
          ...product,
          publishable: isProductPubliclyPublishable(product),
        }))
      : [],
    dataGaps: includeCommercial ? CLIENT_DATA_GAPS : [],
  };
}
