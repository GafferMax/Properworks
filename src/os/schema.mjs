import { nowIso } from "./time.mjs";

export const MIGRATIONS = Object.freeze([
  {
    version: 1,
    sql: `
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('owner', 'staff', 'technician')),
        password_hash TEXT NOT NULL,
        active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        token_hash TEXT NOT NULL UNIQUE,
        expires_at TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS services (
        id TEXT PRIMARY KEY,
        code TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        category TEXT NOT NULL CHECK (category IN ('wash', 'detailing', 'coating', 'ppf')),
        default_duration_min INTEGER NOT NULL CHECK (default_duration_min > 0),
        estimated_price_idr INTEGER NOT NULL CHECK (estimated_price_idr >= 0),
        price_verified INTEGER NOT NULL DEFAULT 0 CHECK (price_verified IN (0, 1)),
        active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS audit_logs (
        id TEXT PRIMARY KEY,
        actor_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        actor_role TEXT NOT NULL,
        action TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        metadata_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
      CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);
      CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs(created_at DESC);
    `,
  },
  {
    version: 2,
    sql: `
      CREATE TABLE IF NOT EXISTS customers (
        id TEXT PRIMARY KEY,
        full_name TEXT NOT NULL,
        phone_display TEXT NOT NULL,
        phone_normalized TEXT NOT NULL UNIQUE,
        email TEXT,
        notes TEXT NOT NULL DEFAULT '',
        promo_consent INTEGER NOT NULL DEFAULT 0 CHECK (promo_consent IN (0, 1)),
        promo_opt_out INTEGER NOT NULL DEFAULT 0 CHECK (promo_opt_out IN (0, 1)),
        consent_updated_at TEXT,
        consent_updated_by TEXT REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        CHECK (NOT (promo_opt_out = 1 AND promo_consent = 1))
      );

      CREATE TABLE IF NOT EXISTS vehicles (
        id TEXT PRIMARY KEY,
        customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
        plate_number TEXT NOT NULL,
        plate_normalized TEXT NOT NULL UNIQUE,
        make_model TEXT NOT NULL,
        color TEXT NOT NULL DEFAULT '',
        year INTEGER,
        notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS bookings (
        id TEXT PRIMARY KEY,
        reference_code TEXT NOT NULL UNIQUE,
        source TEXT NOT NULL CHECK (source IN ('guest_web', 'walk_in')),
        status TEXT NOT NULL CHECK (status IN ('pending', 'confirmed', 'declined', 'rescheduled', 'cancelled', 'checked_in')),
        customer_id TEXT REFERENCES customers(id) ON DELETE SET NULL,
        vehicle_id TEXT REFERENCES vehicles(id) ON DELETE SET NULL,
        service_id TEXT REFERENCES services(id) ON DELETE SET NULL,
        service_name TEXT NOT NULL,
        guest_name TEXT,
        guest_phone TEXT,
        guest_phone_normalized TEXT,
        guest_email TEXT,
        contact_preference TEXT,
        vehicle_count INTEGER NOT NULL DEFAULT 1 CHECK (vehicle_count >= 1),
        guest_notes TEXT NOT NULL DEFAULT '',
        preferred_start_at TEXT NOT NULL,
        confirmed_start_at TEXT,
        estimated_end_at TEXT,
        staff_notes TEXT NOT NULL DEFAULT '',
        version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
        confirmed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
        confirmed_at TEXT,
        created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS booking_contact_logs (
        id TEXT PRIMARY KEY,
        booking_id TEXT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
        channel TEXT NOT NULL CHECK (channel IN ('whatsapp', 'phone', 'in_person')),
        outcome TEXT NOT NULL,
        notes TEXT NOT NULL DEFAULT '',
        actor_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        actor_role TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_vehicles_customer_id ON vehicles(customer_id);
      CREATE INDEX IF NOT EXISTS idx_bookings_status_preferred ON bookings(status, preferred_start_at);
      CREATE INDEX IF NOT EXISTS idx_bookings_confirmed_range ON bookings(confirmed_start_at, estimated_end_at);
      CREATE INDEX IF NOT EXISTS idx_bookings_customer_id ON bookings(customer_id);
      CREATE INDEX IF NOT EXISTS idx_booking_contact_logs_booking_id ON booking_contact_logs(booking_id, created_at DESC);
    `,
  },
  {
    version: 3,
    sql: `
      ALTER TABLE bookings ADD COLUMN referral_channel TEXT NOT NULL DEFAULT 'direct' CHECK (referral_channel IN ('direct', 'whatsapp', 'sales_dealer', 'repeat'));
      ALTER TABLE bookings ADD COLUMN pickup_requested INTEGER NOT NULL DEFAULT 0 CHECK (pickup_requested IN (0, 1));
      ALTER TABLE bookings ADD COLUMN delivery_requested INTEGER NOT NULL DEFAULT 0 CHECK (delivery_requested IN (0, 1));
      ALTER TABLE bookings ADD COLUMN pickup_notes TEXT NOT NULL DEFAULT '';
    `,
  },
  {
    version: 4,
    sql: `
      CREATE TABLE IF NOT EXISTS work_orders (
        id TEXT PRIMARY KEY,
        wo_number TEXT NOT NULL UNIQUE,
        booking_id TEXT UNIQUE REFERENCES bookings(id) ON DELETE SET NULL,
        customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
        vehicle_id TEXT NOT NULL REFERENCES vehicles(id) ON DELETE RESTRICT,
        service_id TEXT REFERENCES services(id) ON DELETE SET NULL,
        service_summary TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('checked_in', 'in_progress', 'qc', 'ready', 'handed_over', 'cancelled')),
        idempotency_key TEXT UNIQUE,
        estimated_end_at TEXT,
        job_approved INTEGER NOT NULL DEFAULT 0 CHECK (job_approved IN (0, 1)),
        approved_by_name TEXT,
        approval_note TEXT NOT NULL DEFAULT '',
        approved_at TEXT,
        approved_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        qc_passed INTEGER NOT NULL DEFAULT 0 CHECK (qc_passed IN (0, 1)),
        qc_checklist_json TEXT NOT NULL DEFAULT '[]',
        qc_notes TEXT NOT NULL DEFAULT '',
        qc_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        qc_at TEXT,
        handover_receiver_name TEXT,
        handover_notes TEXT NOT NULL DEFAULT '',
        handed_over_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        handed_over_at TEXT,
        checked_in_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        checked_in_at TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS invoices (
        id TEXT PRIMARY KEY,
        work_order_id TEXT NOT NULL REFERENCES work_orders(id) ON DELETE RESTRICT,
        correction_of_invoice_id TEXT REFERENCES invoices(id) ON DELETE RESTRICT,
        invoice_number TEXT UNIQUE,
        status TEXT NOT NULL CHECK (status IN ('draft', 'final', 'void')),
        external_pos_reference TEXT NOT NULL DEFAULT '',
        subtotal_idr INTEGER NOT NULL CHECK (subtotal_idr >= 0),
        discount_idr INTEGER NOT NULL DEFAULT 0 CHECK (discount_idr >= 0),
        tax_idr INTEGER NOT NULL DEFAULT 0 CHECK (tax_idr >= 0),
        total_idr INTEGER NOT NULL CHECK (total_idr >= 0),
        paid_idr INTEGER NOT NULL DEFAULT 0 CHECK (paid_idr >= 0),
        balance_idr INTEGER NOT NULL CHECK (balance_idr >= 0),
        final_snapshot_json TEXT,
        issued_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        issued_at TEXT,
        void_reason TEXT,
        voided_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        voided_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE UNIQUE INDEX IF NOT EXISTS idx_invoices_active_wo
        ON invoices(work_order_id)
        WHERE status IN ('draft', 'final');

      CREATE TABLE IF NOT EXISTS invoice_lines (
        id TEXT PRIMARY KEY,
        invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
        position INTEGER NOT NULL CHECK (position >= 0),
        description TEXT NOT NULL,
        quantity INTEGER NOT NULL CHECK (quantity > 0),
        unit_price_idr INTEGER NOT NULL CHECK (unit_price_idr >= 0),
        line_total_idr INTEGER NOT NULL CHECK (line_total_idr >= 0),
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS invoice_sequences (
        year_month TEXT PRIMARY KEY,
        last_seq INTEGER NOT NULL CHECK (last_seq >= 0),
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS payments (
        id TEXT PRIMARY KEY,
        invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE RESTRICT,
        amount_idr INTEGER NOT NULL CHECK (amount_idr > 0),
        method TEXT NOT NULL CHECK (method IN ('cash', 'transfer', 'qris', 'card', 'other')),
        idempotency_key TEXT NOT NULL UNIQUE,
        reference TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL CHECK (status IN ('valid', 'voided')),
        void_reason TEXT,
        voided_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        voided_at TEXT,
        paid_at TEXT NOT NULL,
        recorded_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_work_orders_status_est ON work_orders(status, estimated_end_at);
      CREATE INDEX IF NOT EXISTS idx_work_orders_customer_id ON work_orders(customer_id);
      CREATE INDEX IF NOT EXISTS idx_work_orders_vehicle_id ON work_orders(vehicle_id);
      CREATE INDEX IF NOT EXISTS idx_invoices_status_created ON invoices(status, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_invoice_lines_invoice_id ON invoice_lines(invoice_id, position ASC);
      CREATE INDEX IF NOT EXISTS idx_payments_invoice_id ON payments(invoice_id, paid_at ASC);
    `,
  },
  {
    version: 5,
    sql: `
      CREATE TABLE IF NOT EXISTS knowledge_articles (
        id TEXT PRIMARY KEY,
        slug TEXT NOT NULL UNIQUE,
        category TEXT NOT NULL CHECK (category IN ('sop', 'faq', 'menu_price', 'policy')),
        title TEXT NOT NULL,
        content TEXT NOT NULL,
        version TEXT NOT NULL,
        verified_by_pic INTEGER NOT NULL DEFAULT 0 CHECK (verified_by_pic IN (0, 1)),
        active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
        updated_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS agent_logs (
        id TEXT PRIMARY KEY,
        actor_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        actor_role TEXT NOT NULL,
        intent_category TEXT NOT NULL,
        tools_called_json TEXT NOT NULL DEFAULT '[]',
        outcome TEXT NOT NULL CHECK (outcome IN ('ok', 'fallback_manual', 'refused', 'blocked_security', 'error')),
        provider TEXT NOT NULL,
        model TEXT NOT NULL,
        prompt_tokens INTEGER NOT NULL DEFAULT 0 CHECK (prompt_tokens >= 0),
        completion_tokens INTEGER NOT NULL DEFAULT 0 CHECK (completion_tokens >= 0),
        latency_ms INTEGER NOT NULL DEFAULT 0 CHECK (latency_ms >= 0),
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_knowledge_category_active
        ON knowledge_articles(category, active);
      CREATE INDEX IF NOT EXISTS idx_agent_logs_created_at
        ON agent_logs(created_at DESC);
    `,
  },
  {
    version: 6,
    sql: `
      CREATE TABLE IF NOT EXISTS customer_contact_logs (
        id TEXT PRIMARY KEY,
        customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
        channel TEXT NOT NULL CHECK (channel IN ('whatsapp', 'phone', 'in_person')),
        outcome TEXT NOT NULL,
        notes TEXT NOT NULL DEFAULT '',
        snooze_until TEXT,
        actor_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        actor_role TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_customer_contact_logs_customer
        ON customer_contact_logs(customer_id, created_at DESC);
    `,
  },
  {
    version: 7,
    sql: `
      ALTER TABLE work_orders ADD COLUMN arrival_scratches TEXT;
      ALTER TABLE work_orders ADD COLUMN arrival_dents TEXT;
      ALTER TABLE work_orders ADD COLUMN arrival_belongings TEXT;
      ALTER TABLE work_orders ADD COLUMN arrival_recorded_by_user_id TEXT REFERENCES users(id);
      ALTER TABLE work_orders ADD COLUMN arrival_recorded_at TEXT;
    `,
  },
]);

export function migrateDatabase(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `);

  const appliedRows = db
    .prepare("SELECT version FROM schema_migrations ORDER BY version ASC")
    .all();
  const applied = new Set(appliedRows.map((row) => row.version));
  let latestVersion = appliedRows.length
    ? appliedRows[appliedRows.length - 1].version
    : 0;

  for (const migration of MIGRATIONS) {
    if (applied.has(migration.version)) {
      latestVersion = Math.max(latestVersion, migration.version);
      continue;
    }
    db.exec("BEGIN IMMEDIATE");
    try {
      db.exec(migration.sql);
      db.prepare(
        "INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)",
      ).run(migration.version, nowIso());
      db.exec("COMMIT");
      latestVersion = Math.max(latestVersion, migration.version);
    } catch (error) {
      try {
        db.exec("ROLLBACK");
      } catch {
        // Ignore rollback errors if SQLite already aborted the transaction.
      }
      throw error;
    }
  }

  return latestVersion;
}
