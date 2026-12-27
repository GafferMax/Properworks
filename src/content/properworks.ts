/**
 * Properworks Autodetailing Kediri — Single Source of Truth (SPDS v2.5)
 *
 * Guardrails:
 * - No fabricated street address, WhatsApp/phone number, pricing tiers, warranty years,
 *   scratch-proof claims, or unverified Google star counts before G2 client sign-off.
 * - All 50 image slots across the 8 pages + api/car-of-the-month map 1-to-1 to 50 unique files.
 */

export type IconName =
  | "logo"
  | "arrow-outward"
  | "arrow-inward"
  | "menu"
  | "close"
  | "car"
  | "social"
  | "calendar"
  | "membership"
  | "map-pointer"
  | "star"
  | "instagram"
  | "facebook"
  | "pin"
  | "verified";

export interface MediaAsset {
  src: string;
  srcset?: string;
  alt: string;
}

export const SITE = {
  brand: "Properworks Autodetailing",
  shortBrand: "Properworks",
  city: "Kota Kediri",
  province: "Jawa Timur",
  country: "ID",
  tenure: "~4 tahun",
  segment: "medium-high",
  canonicalOrigin: "https://properworks.id",
  defaultOgImage: "/images/12-bumper-1920.webp",
  coordinates: {
    label: "7°49′S 112°01′E",
    lat: -7.8166,
    lng: 112.0114,
  },
  social: {
    instagram: "https://www.instagram.com/properworks.id",
    instagramHandle: "@properworks.id",
    facebook: "https://www.facebook.com/properworks",
    tiktok: "https://www.tiktok.com/@properworks.id",
    googleMaps:
      "https://www.google.com/maps/search/?api=1&query=Properworks+Kediri",
    googleReviews:
      "https://www.google.com/maps/search/?api=1&query=Properworks+Kediri+reviews",
  },
  prototypeBadge: {
    tag: "PROTOTYPE",
    byline: "By Sentra Artificial Intelligence",
  },
  routes: {
    home: "/",
    dashboard: "/dashboard/",
    about: "/tentang/",
    services: "/layanan/",
    process: "/standar-proses/",
    packages: "/paket/",
    booking: "/reservasi/",
    events: "/edukasi/",
  },
  legacyRedirects: {
    "/about": "/tentang/",
    "/about/": "/tentang/",
    "/vehicle-amenities": "/layanan/",
    "/vehicle-amenities/": "/layanan/",
    "/social-amenities": "/standar-proses/",
    "/social-amenities/": "/standar-proses/",
    "/membership": "/paket/",
    "/membership/": "/paket/",
    "/rent-the-space": "/reservasi/",
    "/rent-the-space/": "/reservasi/",
    "/upcoming-events": "/edukasi/",
    "/upcoming-events/": "/edukasi/",
  } as Record<string, string>,
} as const;

export const HOME_CONTENT = {
  title: "Beranda — Properworks Autodetailing Kediri",
  description:
    "Workshop autodetailing premium di Kediri, Jawa Timur: Premium Wash, Detailing, Nano Ceramic Coating, dan PPF.",
  eyebrow: "Properworks Autodetailing · Kediri",
  kineticHeadlines: [
    "Presisi untuk Setiap Detail",
    "Kilap Terukur, Proteksi Nyata",
    "Standar Studio untuk Mobil Anda",
    "Dirawat Teliti, Terjaga Lama",
  ],
  subtitle:
    "Premium Wash, Detailing, Nano Ceramic Coating, dan PPF dengan standar pengerjaan terukur di Kota Kediri, Jawa Timur.",
};

export type ServiceDemoKey = "wash" | "detailing" | "coating" | "ppf";

export interface ServiceDemoOption {
  id: ServiceDemoKey;
  label: string;
  shortLabel: string;
  caption: string;
}

export const DASHBOARD_CONTENT = {
  title: "Menu Utama — Properworks Autodetailing Kediri",
  description:
    "Jelajahi layanan autodetailing, standar workshop, paket perawatan, dan reservasi Properworks Kediri.",
  heroAbout: {
    index: "01 · Studio Detailing · Kediri",
    displayLine1: "Presisi untuk",
    displayLine2: "Setiap Detail.",
    supportingText:
      "Perawatan dan proteksi kendaraan dengan standar pengerjaan studio di Kediri.",
    ctaLabel: "Tentang Properworks",
    heading: "Tentang Properworks",
    summary:
      "Workshop autodetailing premium di Kota Kediri, Jawa Timur. Sekitar 4 tahun mengutamakan ketelitian proses, transparansi layanan, dan hasil akhir yang terjaga.",
    href: SITE.routes.about,
    image: {
      src: "/images/10-door-1920.webp",
      srcset:
        "/images/10-door-1280.webp 1280w, /images/10-door-1920.webp 1920w, /images/10-door-2560.webp 2560w",
      alt: "Teknisi Properworks mengerjakan poles panel pintu di studio Kediri",
    } satisfies MediaAsset,
  },
  serviceDemos: [
    {
      id: "detailing",
      label: "Detailing",
      shortLabel: "Detailing",
      caption: "Ilustrasi lampu inspeksi & koreksi kejernihan permukaan cat.",
    },
    {
      id: "wash",
      label: "Premium Wash",
      shortLabel: "Wash",
      caption: "Ilustrasi butiran air terkontrol & bilas aman pada clearcoat.",
    },
    {
      id: "coating",
      label: "Nano Ceramic Coating",
      shortLabel: "Coating",
      caption: "Ilustrasi efek beading & kedalaman refleksi lapisan proteksi.",
    },
    {
      id: "ppf",
      label: "PPF",
      shortLabel: "PPF",
      caption: "Ilustrasi tepi film transparan mengikuti kontur panel bodi.",
    },
  ] satisfies ServiceDemoOption[],
  processTile: {
    index: "02 · Workshop",
    heading: "Standar Proses",
    summary:
      "Inspeksi 1:1, tahapan kerja transparan, dan pemeriksaan Quality Control akhir.",
    href: SITE.routes.process,
    image: {
      src: "/images/13-mercedes-1920.webp",
      srcset:
        "/images/13-mercedes-1280.webp 1280w, /images/13-mercedes-1920.webp 1920w, /images/13-mercedes-2560.webp 2560w",
      alt: "Presisi detailing dan poles di sekitar emblem Mercedes-Benz",
    } satisfies MediaAsset,
  },
  servicesTile: {
    index: "03 · 4 Layanan Inti",
    heading: "Layanan Detailing",
    summary:
      "Cakupan perawatan terukur sesuai karakter cat dan kebutuhan pemakaian kendaraan.",
    tags: ["Wash", "Detailing", "Coating", "PPF"],
    href: SITE.routes.services,
    image: {
      src: "/images/12-bumper-1920.webp",
      srcset:
        "/images/12-bumper-1280.webp 1280w, /images/12-bumper-1920.webp 1920w, /images/12-bumper-2560.webp 2560w",
      alt: "Paint correction presisi di area lampu dan bumper hitam mengilap",
    } satisfies MediaAsset,
  },
  reservationCta: {
    index: "06 · Jadwal Studio",
    heading: "Reservasi Jadwal",
    summary:
      "Ajukan preferensi jadwal tanpa akun. Konfirmasi langsung oleh staf Kediri.",
    href: SITE.routes.booking,
  },
  packagesTile: {
    index: "04 · Konsultasi",
    heading: "Paket & Konsultasi",
    summary: "Bandingkan cakupan layanan atau diskusikan kondisi mobil Anda.",
    href: SITE.routes.packages,
  },
  eventsTile: {
    index: "05 · Jurnal & Sesi",
    heading: "Edukasi & Acara",
    summary:
      "Panduan perawatan berkala, aftercare clearcoat, dan jadwal sesi studio.",
    href: SITE.routes.events,
  },
  quickTiles: [
    {
      index: "04",
      label: "Paket & Konsultasi",
      href: SITE.routes.packages,
      icon: "membership" as const,
    },
    {
      index: "05",
      label: "Edukasi & Acara",
      href: SITE.routes.events,
      icon: "calendar" as const,
    },
    {
      index: "06",
      label: "Reservasi Jadwal",
      href: SITE.routes.booking,
      icon: "map-pointer" as const,
      primary: true,
    },
  ],
  row2: {
    kediri: {
      index: "07 · Kediri",
      heading: "Kota Kediri",
      description:
        "Beroperasi ~4 tahun di Kediri, Jawa Timur melayani autodetailing segmen medium–high.",
      tags: ["7°49′S 112°01′E", "WIB", "Jatim"],
      href: SITE.routes.about,
    },
    garageMap: {
      index: "08 · Peta Garage",
      heading: "Lokasi Garage",
      description:
        "Rute presisi via Google Maps. Alamat detail dikonfirmasi staf saat reservasi.",
      ctaLabel: "Buka Google Maps",
      href: SITE.social.googleMaps,
    },
    googleReviews: {
      index: "09 · Google Business Profile",
      heading: "Review Google",
      badgeText: "Ulasan Asli Google Maps",
      description:
        "Baca ulasan pelanggan dan hasil pengerjaan langsung di Google Business Profile resmi Properworks Kediri.",
      href: SITE.social.googleReviews,
    },
    studioFlow: {
      index: "10",
      heading: "Alur Studio",
      steps: [
        { num: "01", label: "Inspeksi 1:1" },
        { num: "02", label: "Cakupan Jelas" },
        { num: "03", label: "Proses & QC" },
        { num: "04", label: "Aftercare" },
      ],
      href: SITE.routes.booking,
    },
  },
};

export const ABOUT_CONTENT = {
  title: "Tentang Kami — Properworks Autodetailing Kediri",
  description:
    "Mengenal Properworks, workshop autodetailing segmen medium-high yang beroperasi sekitar 4 tahun di Kota Kediri, Jawa Timur.",
  heading: "Tentang Properworks",
  lead: "Properworks adalah workshop autodetailing premium di Kota Kediri, Jawa Timur. Beroperasi sekitar 4 tahun melayani pemilik kendaraan segmen medium-high dengan proses kerja yang rapi, transparan, dan terukur.",
  heroImage: {
    src: "/images/pw-ai-bay.webp",
    alt: "Teknisi Properworks melakukan paint correction presisi di studio Kediri",
  } satisfies MediaAsset,
  craftSection: {
    heading: "Ketelitian Proses, Bukan Sekadar Janji",
    body: "Kami memahami pemilik mobil tidak hanya membandingkan harga—melainkan kejelasan tahapan pengerjaan, keamanan material, dan perawatan jangka panjang.",
    images: [
      {
        src: "/images/01-pearl-1536.webp",
        srcset:
          "/images/01-pearl-768.webp 768w, /images/01-pearl-1536.webp 1536w, /images/01-pearl-2304.webp 2304w",
        alt: "Detail kilap satin permukaan depan kendaraan di Properworks",
      },
      {
        src: "/images/pw-hand-coating.png",
        alt: "Aplikasi perawatan permukaan cat dengan spons aplikator halus",
      },
      {
        src: "/images/03-rear-1536.webp",
        srcset:
          "/images/03-rear-768.webp 768w, /images/03-rear-1536.webp 1536w, /images/03-rear-2304.webp 2304w",
        alt: "Proses poles teliti pada panel pilar belakang kendaraan",
      },
    ] satisfies MediaAsset[],
  },
  philosophy: {
    heading: "Filosofi Properworks",
    subheading: "Prinsip kerja kami di Kediri:",
    body: "Memberikan perawatan kendaraan yang jujur dan presisi—mulai dari inspeksi awal, pemilihan metode dan produk yang tepat, pengerjaan bertahap, hingga edukasi aftercare agar kondisi mobil tetap optimal.",
    image: {
      src: "/images/11-innova-1920.webp",
      srcset:
        "/images/11-innova-1280.webp 1280w, /images/11-innova-1920.webp 1920w, /images/11-innova-2560.webp 2560w",
      alt: "Finishing kilap cat dan lampu belakang Toyota Innova di studio Properworks",
    } satisfies MediaAsset,
  },
  standards: {
    heading: "Standar Workshop",
    body: "Setiap kendaraan yang masuk ke Properworks diperlakukan melalui alur yang jelas: konsultasi kebutuhan, pengecekan kondisi permukaan cat dan interior, pengerjaan sesuai cakupan yang disepakati, serta pemeriksaan Quality Control sebelum serah terima kepada pemilik.",
    image: {
      src: "/images/pw-tech-polishing.png",
      alt: "Teknisi Properworks mengerjakan poles panel bodi di bawah lampu studio",
    } satisfies MediaAsset,
  },
  cta: {
    heading:
      "Perawatan tepat berawal dari konsultasi yang jelas tentang kondisi mobil Anda.",
    buttonLabel: "Ajukan Reservasi",
    href: SITE.routes.booking,
    image: {
      src: "/images/pw-vid-coat-fender.webp",
      alt: "Koreksi cat detail di area bumper dan headlamp kendaraan",
    } satisfies MediaAsset,
  },
};

export const SERVICES_CONTENT = {
  title: "Layanan Detailing & Proteksi — Properworks Kediri",
  description:
    "Empat layanan utama Properworks Kediri: Premium Wash, Detailing, Nano Ceramic Coating, dan PPF (Paint Protection Film).",
  heading: "Layanan Detailing & Proteksi",
  lead: "Empat layanan utama Properworks di Kediri—Premium Wash, Detailing, Nano Ceramic Coating, dan PPF—dirancang untuk menjaga estetika dan kenyamanan kendaraan Anda secara terukur.",
  heroImage: {
    src: "/images/pw-ai-coating.webp",
    alt: "Layanan detailing dan paint correction presisi di Properworks Kediri",
  } satisfies MediaAsset,
  whySection: {
    heading: "Mengapa Properworks",
    intro:
      "Setiap tahap pengerjaan dijelaskan secara transparan sejak awal agar Anda mengetahui ruang lingkup layanan dan perawatan lanjutannya.",
    highlights: [
      "Inspeksi kondisi permukaan cat & interior sebelum rekomendasi paket.",
      "Penjelasan tahapan kerja, bahan yang digunakan, dan ekspektasi hasil yang realistis.",
      "Pemeriksaan Quality Control menyeluruh sebelum kendaraan diserahterimakan.",
      "Edukasi aftercare & opsi konsultasi perawatan berkala via WhatsApp.",
    ],
    footnote:
      "Ingin mengetahui layanan paling sesuai untuk mobil Anda? Konsultasikan kondisi kendaraan atau ajukan preferensi jadwal.",
    image: {
      src: "/images/pw-ai-wash.webp",
      alt: "Hasil finishing proteksi cat kendaraan di workshop Properworks",
    } satisfies MediaAsset,
  },
  coreIntro: {
    heading: "Empat Layanan Utama Properworks",
    tagline: "Teliti. Terukur. Disesuaikan kondisi kendaraan Anda.",
    paragraphs: [
      "Baik untuk mobil harian maupun koleksi khusus, setiap kendaraan memiliki karakter cat dan tingkat pemakaian yang berbeda.",
      "Kami menjelaskan perbedaan nyata antara cuci rutin, detailing, nano ceramic coating, dan PPF secara objektif tanpa klaim berlebihan.",
      "Berikut cakupan layanan yang tersedia di workshop Properworks Kediri:",
    ],
  },
  cards: [
    {
      index: "01",
      title: "Premium Wash",
      body: "Bukan cuci reguler kilat: perawatan multi-tahap yang dimulai dari checklist awal, pembersihan kaki-kaki, vakum interior, dressing panel, bilas bodi dan ruang mesin, foam & bilas aman, pengeringan blower, sealant wax, hingga semir ban. Semua perawatan dilakukan melalui reservasi (booking) dengan opsi pick-up dan antar yang dikonfirmasi manual oleh staf.",
      image: {
        src: "/images/pw-vid-foam-hood.webp",
        alt: "Premium Wash dan perawatan permukaan cat dengan teknik aman",
      } satisfies MediaAsset,
    },
    {
      index: "02",
      title: "Detailing & Paint Correction",
      body: "Pembersihan mendalam pada eksterior, ruang kabin interior, velg, dan sela panel, dipadukan dekontaminasi serta paint correction terukur untuk membantu mengurangi swirl mark dan mengembalikan kejernihan warna cat.",
      image: {
        src: "/images/pw-bmw-polisher.png",
        alt: "Detailing dan paint correction presisi pada kap mesin BMW",
      } satisfies MediaAsset,
    },
    {
      index: "03",
      title: "Nano Ceramic Coating",
      body: "Pelapisan proteksi berbasis nano ceramic melalui tahapan wash, polishing, serta detailing eksterior dan interior terlebih dahulu untuk menambah kedalaman kilap, efek hidrofobik, dan kemudahan pembersihan harian. Perawatan rutin tetap dianjurkan dan bukan perlindungan terhadap benturan batu.",
      image: {
        src: "/images/pw-mac-coat-macro.webp",
        alt: "Hasil kedalaman kilap Nano Ceramic Coating pada panel pintu gelap",
      } satisfies MediaAsset,
    },
    {
      index: "04",
      title: "Paint Protection Film (PPF)",
      body: "Perlindungan lapisan film fisik transparan melalui tahapan wash, polishing dan detailing, pasang PPF pada panel rawan maupun seluruh bodi, dilanjutkan tahap curing terkontrol. Memberikan lapisan proteksi fisik tambahan terhadap gesekan ringan dan kerikil sesuai cakupan panel yang dipilih.",
      image: {
        src: "/images/pw-vid-ppf-trim.webp",
        alt: "Tampilan panel depan bersih dan terlindungi Paint Protection Film (PPF)",
      } satisfies MediaAsset,
    },
    {
      index: "05",
      title: "Perawatan Interior & Aftercare Berkala",
      body: "Perawatan material kabin, jok, dasbor, serta pengecekan berkala pasca-detailing atau coating agar tampilan interior dan eksterior kendaraan harian Anda tetap bersih, nyaman, dan terjaga.",
      image: {
        src: "/images/pw-ai-interior.webp",
        alt: "Perawatan detail interior, trim, dan proteksi masking presisi",
      } satisfies MediaAsset,
    },
  ],
  cta: {
    heading: "Konsultasikan kebutuhan perawatan mobil Anda bersama tim kami.",
    note: "Estimasi biaya, durasi pengerjaan, dan cakupan layanan dikonfirmasi setelah inspeksi kondisi kendaraan.",
    buttonLabel: "Bandingkan Paket",
    href: SITE.routes.packages,
    image: {
      src: "/images/pw-mac-ppf-film.webp",
      alt: "Ketelitian pengerjaan area emblem dan panel bodi Mercedes-Benz",
    } satisfies MediaAsset,
  },
};

export const PROCESS_CONTENT = {
  title: "Standar Proses & Edukasi — Properworks Kediri",
  description:
    "Bagaimana Properworks Kediri mengerjakan inspeksi, persiapan cat, Quality Control, dan edukasi perawatan kendaraan.",
  heading: "Standar Proses & Edukasi",
  lead: "Nilai layanan detailing terlihat dari disiplin proses di balik layar—mulai dari inspeksi pencahayaan, persiapan permukaan, pengerjaan teliti, hingga panduan perawatan setelah serah terima.",
  heroImage: {
    src: "/images/pw-ai-inspect.webp",
    alt: "Standar proses pengerjaan detailing presisi di studio Properworks",
  } satisfies MediaAsset,
  introGalleryHeading: "Alur pengerjaan terstruktur di setiap kendaraan",
  introGallery: [
    {
      src: "/images/pw-masked-fender.png",
      alt: "Masking presisi pada fender sebelum tahap paint correction",
    },
    {
      src: "/images/pw-mac-bmw-pad.webp",
      alt: "Tahap koreksi cat terukur di bawah lampu studio Properworks",
    },
    {
      src: "/images/pw-mac-door-reflection.webp",
      alt: "Pengerjaan poles panel pintu gelap di bawah pencahayaan studio",
    },
  ] satisfies MediaAsset[],
  stages: [
    {
      step: "Tahap 01",
      title: "Reservasi, Checklist Awal & Konsultasi",
      body: "Semua perawatan wajib reservasi (booking) agar pengerjaan tetap teliti, dengan opsi pick-up yang dikonfirmasi manual oleh staf. Sebelum mulai, tim melakukan checklist kendaraan serta memeriksa kondisi cat, swirl mark, dan kabin secara transparan.",
      image: {
        src: "/images/pw-vid-prewash.webp",
        alt: "Inspeksi kondisi permukaan cat oleh teknisi Properworks",
      } satisfies MediaAsset,
    },
    {
      step: "Tahap 02",
      title: "Premium Wash Multi-Tahap & Persiapan",
      body: "Berbeda dari cuci reguler, tahapan cuci mencakup kaki-kaki, vakum interior, dressing panel, bilas bodi dan ruang mesin, foam & bilas, pengeringan blower, sealant wax, hingga semir ban—dilanjutkan polishing dan detailing eksterior dan interior sebelum proteksi lanjutan.",
      image: {
        src: "/images/pw-mac-mask-detail.webp",
        alt: "Persiapan permukaan dan koreksi detail di area bumper dan lampu",
      } satisfies MediaAsset,
    },
    {
      step: "Tahap 03",
      title: "Aplikasi Nano Ceramic Coating & Pasang PPF",
      body: "Pengerjaan nano ceramic coating maupun pemasangan PPF dilakukan bertahap di ruang bersih dengan perhatian pada tepi panel, tahap curing yang disiplin, dan kestabilan hasil akhir.",
      image: {
        src: "/images/pw-vid-finish-hood-led.webp",
        alt: "Aplikasi Nano Ceramic Coating dan proteksi panel kendaraan",
      } satisfies MediaAsset,
    },
    {
      step: "Tahap 04",
      title: "Quality Control, Serah Terima & Opsi Antar",
      body: "Setiap pekerjaan diperiksa ulang oleh PIC Quality Control sebelum serah terima bersama pemilik kendaraan atau pengantaran sesuai konfirmasi staf, disertai penjelasan perawatan harian (aftercare).",
      image: {
        src: "/images/pw-vid-finish-front3q.webp",
        alt: "Pemeriksaan Quality Control akhir pada finishing bodi kendaraan",
      } satisfies MediaAsset,
    },
  ],
  education: {
    heading: "Pilar Edukasi & Transparansi",
    subtitle:
      "Tujuh hal mendasar yang selalu kami bagikan kepada pemilik kendaraan di Kediri.",
    pillars: [
      {
        title: "Premium Wash Bukan Cuci Reguler",
        body: "Mencakup checklist awal, kaki-kaki, vakum interior, dressing panel, ruang mesin, foam, blower, sealant wax, dan semir ban.",
      },
      {
        title: "Wash vs Detailing",
        body: "Memahami beda cuci multi-tahap, polishing, perawatan interior, dan paint correction.",
      },
      {
        title: "Realita Ceramic Coating",
        body: "Manfaat kilap & hidrofobik, batas realistis, serta aftercare—tanpa klaim kebal goresan fisik.",
      },
      {
        title: "Lapisan Fisik PPF",
        body: "Melalui wash, polishing dan detailing, pasang PPF, serta tahap curing terkontrol sesuai cakupan panel.",
      },
      {
        title: "Inspeksi & Quality Control",
        body: "Pengecekan pencahayaan sebelum dan sesudah pengerjaan oleh PIC agar hasil terverifikasi.",
      },
      {
        title: "Semua Perawatan Wajib Booking",
        body: "Pengajuan reservasi dilakukan lebih dulu dengan konfirmasi kapasitas langsung oleh staf.",
      },
      {
        title: "Opsi Pick-up & Antar",
        body: "Permintaan layanan pick-up dan antar diperiksa serta dikonfirmasi manual oleh staf sesuai jangkauan area.",
      },
    ],
  },
  portfolioHeading: "Ikuti portofolio kami di Instagram",
  portfolioImages: [
    {
      src: "/images/pw-mac-innova-tail.webp",
      alt: "Portofolio Properworks Kediri — finishing panel belakang kendaraan",
    },
    {
      src: "/images/pw-mac-merc-star.webp",
      alt: "Portofolio Properworks Kediri — presisi detailing area emblem",
    },
    {
      src: "/images/pw-mac-merc-headlamp.webp",
      alt: "Portofolio Properworks Kediri — kejernihan lampu dan panel depan",
    },
  ] satisfies MediaAsset[],
  cta: {
    heading: "Ingin diskusi kondisi cat mobil Anda sebelum memilih paket?",
    note: "Konsultasi dilakukan secara jujur berdasarkan kondisi kendaraan tanpa kewajiban langsung pesan.",
    buttonLabel: "Bandingkan Paket Layanan",
    href: SITE.routes.packages,
    image: {
      src: "/images/pw-vid-ppf-rear.webp",
      alt: "Hasil kilap dan presisi pengerjaan workshop Properworks",
    } satisfies MediaAsset,
  },
};

export interface ServiceTierComparison {
  id: string;
  name: string;
  tagline: string;
  description: string;
  included: boolean[];
}

export const PACKAGES_CONTENT = {
  title: "Paket Layanan & Konsultasi — Properworks Kediri",
  description:
    "Bandingkan cakupan Premium Wash, Detailing, Nano Ceramic Coating, dan PPF serta ajukan konsultasi bersama Properworks Kediri.",
  heading: "Paket & Konsultasi",
  lead: "Bandingkan ruang lingkup empat layanan utama Properworks dan konsultasikan kebutuhan perawatan kendaraan Anda bersama tim kami di Kediri.",
  heroImage: {
    src: "/images/pw-mac-bay-coupe.webp",
    alt: "Hasil akhir perawatan dan proteksi cat di studio Properworks",
  } satisfies MediaAsset,
  introHeading: "Pilih perawatan sesuai kondisi kendaraan",
  introImages: [
    {
      src: "/images/04-door-1536.webp",
      srcset:
        "/images/04-door-768.webp 768w, /images/04-door-1536.webp 1536w, /images/04-door-2304.webp 2304w",
      alt: "Pengerjaan poles panel bodi dengan refleksi tajam",
    },
    {
      src: "/images/pw-mac-inspect-light.webp",
      alt: "Inspeksi detailing dan paint correction di kap mesin kendaraan",
    },
  ] satisfies MediaAsset[],
  comparisonHeading: "Perbandingan Layanan",
  comparisonIntro:
    "Gunakan tabel interaktif di bawah untuk melihat perbedaan cakupan pekerjaan tiap layanan. Detail akhir dan estimasi waktu dikonfirmasi setelah inspeksi fisik kendaraan.",
  comparisonFootnote:
    "Cakupan pengerjaan & estimasi disesuaikan hasil inspeksi kondisi kendaraan di workshop.",
  features: [
    "Inspeksi Awal & Pencahayaan",
    "Cuci Aman pH-Netral",
    "Pembersihan Velg & Ban",
    "Dekontaminasi Cat",
    "Pembersihan Interior",
    "Paint Correction",
    "Nano Ceramic Coating",
    "Film Pelindung PPF",
    "Perawatan Trim & Kaca",
    "Quality Control Akhir",
    "Panduan Aftercare",
    "Konsultasi via WhatsApp",
    "Jadwal Terencana",
    "Opsi Pickup (Konfirmasi Staf)",
  ],
  tiers: [
    {
      id: "wash",
      name: "Premium Wash",
      tagline: "Perawatan Berkala",
      description:
        "Perawatan cuci multi-tahap melalui reservasi (booking): checklist awal, kaki-kaki, vakum interior, dressing panel, ruang mesin, foam & bilas, blower, sealant wax, dan semir ban.",
      included: [
        true,
        true,
        true,
        false,
        true,
        false,
        false,
        false,
        true,
        true,
        true,
        true,
        true,
        true,
      ],
    },
    {
      id: "detailing",
      name: "Detailing",
      tagline: "Pemulihan Cat & Kabin",
      description:
        "Pembersihan mendalam eksterior & interior disertai dekontaminasi dan paint correction untuk memulihkan kejernihan cat.",
      included: [
        true,
        true,
        true,
        true,
        true,
        true,
        false,
        false,
        true,
        true,
        true,
        true,
        true,
        true,
      ],
    },
    {
      id: "coating",
      name: "Nano Ceramic",
      tagline: "Kilap & Hidrofobik",
      description:
        "Persiapan cat presisi dilanjutkan pelapisan nano ceramic untuk kedalaman kilap dan kemudahan perawatan rutin.",
      included: [
        true,
        true,
        true,
        true,
        true,
        true,
        true,
        false,
        true,
        true,
        true,
        true,
        true,
        true,
      ],
    },
    {
      id: "ppf",
      name: "PPF",
      tagline: "Proteksi Film Fisik",
      description:
        "Pemasangan Paint Protection Film transparan pada panel rawan atau seluruh bodi untuk perlindungan fisik ekstra.",
      included: [
        true,
        true,
        true,
        true,
        false,
        true,
        false,
        true,
        true,
        true,
        true,
        true,
        true,
        true,
      ],
    },
  ] satisfies ServiceTierComparison[],
  formHeading: "Formulir Konsultasi Layanan",
  formIntro:
    "Ceritakan kondisi mobil Anda dan layanan yang ingin didiskusikan. Tim Properworks Kediri akan menghubungi melalui saluran pilihan Anda.",
  portfolioHeading: "Ikuti portofolio kami di Instagram",
  portfolioImages: [
    {
      src: "/images/pw-vid-coat-hood.webp",
      alt: "Portofolio Properworks Kediri — ketelitian teknisi saat finishing",
    },
    {
      src: "/images/pw-mac-ppf-squeegee.webp",
      alt: "Portofolio Properworks Kediri — aplikasi proteksi film presisi",
    },
    {
      src: "/images/pw-mac-interior-brush.webp",
      alt: "Portofolio Properworks Kediri — detailing kabin dan trim interior",
    },
  ] satisfies MediaAsset[],
};

export const BOOKING_CONTENT = {
  title: "Reservasi Layanan — Properworks Autodetailing Kediri",
  description:
    "Ajukan permintaan reservasi Premium Wash, Detailing, Nano Ceramic Coating, atau PPF di Properworks Kediri tanpa perlu membuat akun.",
  heading: "Reservasi Layanan",
  lead: "Ajukan preferensi tanggal dan layanan perawatan kendaraan Anda tanpa perlu membuat akun. Permintaan Anda akan berstatus pending sampai staf Properworks mengonfirmasi ketersediaan jadwal melalui WhatsApp atau telepon.",
  heroImage: {
    src: "/images/pw-vid-finish-wheel.webp",
    alt: "Perawatan detailing dan proteksi bodi di studio Properworks Kediri",
  } satisfies MediaAsset,
  flowHeading: "Alur Reservasi Tanpa Akun",
  flowImages: [
    {
      src: "/images/pw-vid-ppf-fender.webp",
      alt: "Studio bay Properworks untuk pengerjaan terjadwal",
    },
    {
      src: "/images/pw-vid-finish-flank.webp",
      alt: "Tahap poles panel pintu gelap dengan kontrol pencahayaan studio",
    },
  ] satisfies MediaAsset[],
  rules: {
    heading: "Ketentuan Reservasi",
    body: "Kalender pengerjaan kami dikelola oleh staf agar pekerjaan harian maupun multi-hari tetap terjaga kualitasnya tanpa terburu-buru.",
    items: [
      "Tanpa akun — cukup kirim permintaan preferensi tanggal",
      "Staf menghubungi manual via WhatsApp/telepon untuk konfirmasi",
      "Pengerjaan multi-hari dijadwalkan jelas dengan perkiraan selesai",
      "Ketersediaan layanan antar-jemput dikonfirmasi langsung oleh staf",
    ],
    image: {
      src: "/images/pw-mac-jimny-lamp.webp",
      alt: "Standar ruang kerja dan ketelitian detail di Properworks",
    } satisfies MediaAsset,
  },
  serviceOptions: [
    {
      title: "Premium Wash & Interior",
      subtitle: "Perawatan Rutin & Penyegaran Harian",
      duration: "Durasi: Konfirmasi Staf",
      body: "Cocok untuk menjaga kebersihan eksterior dan kabin mobil harian maupun pemeliharaan berkala setelah Nano Ceramic Coating.",
      bullets: [
        "Metode cuci lembut pH-netral aman untuk clearcoat",
        "Pengecekan velg, ban, trim, dan pengeringan terkontrol",
        "Konfirmasi jadwal langsung oleh staf via WhatsApp/telepon",
      ],
      image: {
        src: "/images/pw-mac-wash-grille.webp",
        alt: "Layanan Premium Wash dan perawatan harian kendaraan",
      } satisfies MediaAsset,
    },
    {
      title: "Detailing & Paint Correction",
      subtitle: "Pemulihan Kejernihan Cat & Kabin",
      duration: "Durasi: Sesuai Kondisi Mobil",
      body: "Direkomendasikan bagi kendaraan dengan kusam, swirl mark, noda jamur air, atau interior yang membutuhkan pembersihan mendalam.",
      bullets: [
        "Inspeksi pencahayaan awal untuk menentukan tahap koreksi",
        "Dekontaminasi penuh eksterior, ruang kabin, dan sela panel",
        "Perkiraan selesai multi-hari dijelaskan sejak awal",
      ],
      image: {
        src: "/images/pw-mac-inspect-mercedes.webp",
        alt: "Layanan Detailing dan Paint Correction bertahap",
      } satisfies MediaAsset,
    },
    {
      title: "Nano Ceramic & PPF",
      subtitle: "Proteksi Jangka Panjang & Film Fisik",
      duration: "Durasi: Sesuai Kondisi Mobil",
      body: "Pilihan pelapisan Nano Ceramic Coating untuk kilap & kemudahan perawatan, atau pemasangan PPF sebagai lapisan pelindung fisik panel.",
      bullets: [
        "Lingkungan studio terkontrol dengan curing time disiplin",
        "Penjelasan objektif batas perlindungan & panduan aftercare",
        "Quality Control menyeluruh sebelum serah terima",
      ],
      image: {
        src: "/images/pw-vid-roof-pillar.webp",
        alt: "Layanan Nano Ceramic Coating dan PPF di Properworks",
      } satisfies MediaAsset,
    },
  ],
  transparency: {
    heading: "Transparansi Proses & Hasil Kerja",
    body: "Di Properworks Kediri, setiap pengerjaan mengutamakan kejujuran cakupan dan standar kualitas yang konsisten—mulai dari aplikasi coating, pemasangan film PPF, hingga detail kabin sebelum kendaraan diserahkan kembali kepada Anda.",
    images: [
      {
        src: "/images/pw-mac-wash-flank.webp",
        alt: "Proses paint correction presisi di panel samping kendaraan",
      },
      {
        src: "/images/pw-ai-ppf.webp",
        alt: "Ketelitian masking dan aplikasi film proteksi",
      },
      {
        src: "/images/pw-vid-coat-drl.webp",
        alt: "Hasil akhir kendaraan siap serah terima di Properworks",
      },
    ] satisfies MediaAsset[],
  },
  formHeading: "Ajukan Permintaan Reservasi",
  formIntro:
    "Isi preferensi layanan dan tanggal Anda. Pengajuan berstatus pending hingga staf Properworks mengonfirmasi jadwal secara manual.",
  cta: {
    heading: "Masih ragu memilih antara Detailing, Coating, atau PPF?",
    buttonLabel: "Lihat Perbandingan Paket",
    href: SITE.routes.packages,
    image: {
      src: "/images/pw-mac-bay-lights.webp",
      alt: "Hasil koreksi cat dan perawatan kendaraan di Properworks Kediri",
    } satisfies MediaAsset,
  },
};

export const EVENTS_CONTENT = {
  title: "Edukasi & Acara — Properworks Autodetailing Kediri",
  description:
    "Informasi agenda sesi edukasi perawatan mobil, clinic detailing, dan kegiatan workshop Properworks Kediri.",
  heading: "Edukasi & Acara",
  lead: "Ikuti pembaruan sesi edukasi perawatan cat, penjelasan detailing, coating, dan PPF, serta agenda workshop dari Properworks Kediri.",
  heroImage: {
    src: "/images/pw-mac-pearl-curve.webp",
    alt: "Sesi pengerjaan dan edukasi detailing di workshop Properworks",
  } satisfies MediaAsset,
  listHeading:
    "Jadwal kegiatan dan sesi edukasi perawatan kendaraan mendatang.",
  cta: {
    heading: "Siap merawat kendaraan Anda di Properworks Kediri?",
    buttonLabel: "Reservasi Jadwal",
    href: SITE.routes.booking,
    image: {
      src: "/images/pw-vid-finish-rear3q.webp",
      alt: "Hasil perawatan bodi kendaraan di Properworks Kediri",
    } satisfies MediaAsset,
  },
};
