import { OsError } from "./errors.mjs";

export const ROLES = Object.freeze(["owner", "staff", "technician"]);

export const PERMISSIONS = Object.freeze([
  "dashboard:read",
  "bookings:read",
  "bookings:write",
  "customers:read",
  "customers:write",
  "vehicles:read",
  "work_orders:read",
  "work_orders:checkin",
  "work_orders:progress",
  "work_orders:handover",
  "invoices:read",
  "invoices:write",
  "invoices:void",
  "payments:read",
  "payments:write",
  "payments:void",
  "knowledge:read",
  "knowledge:write",
  "users:manage",
  "services:manage",
  "backup:manage",
  "audit:read",
  "agent:use",
]);

const ROLE_PERMISSION_SETS = Object.freeze({
  owner: new Set(PERMISSIONS),
  staff: new Set([
    "dashboard:read",
    "bookings:read",
    "bookings:write",
    "customers:read",
    "customers:write",
    "vehicles:read",
    "work_orders:read",
    "work_orders:checkin",
    "work_orders:progress",
    "work_orders:handover",
    "invoices:read",
    "invoices:write",
    "payments:read",
    "payments:write",
    "knowledge:read",
    "agent:use",
  ]),
  technician: new Set([
    "dashboard:read",
    "bookings:read",
    "vehicles:read",
    "work_orders:read",
    "work_orders:progress",
    "knowledge:read",
    "agent:use",
  ]),
});

export function getRolePermissions(role) {
  const allowed = ROLE_PERMISSION_SETS[role];
  return allowed ? Array.from(allowed) : [];
}

export function hasPermission(role, permission) {
  const allowed = ROLE_PERMISSION_SETS[role];
  return Boolean(allowed?.has(permission));
}

export function requirePermission(user, permission) {
  if (!user || user.active === false) {
    throw new OsError(
      401,
      "UNAUTHORIZED",
      "Sesi tidak valid atau telah berakhir. Silakan masuk kembali.",
    );
  }
  if (!hasPermission(user.role, permission)) {
    throw new OsError(
      403,
      "FORBIDDEN",
      "Peran Anda tidak memiliki izin untuk melakukan tindakan ini.",
      { requiredPermission: permission },
    );
  }
}
