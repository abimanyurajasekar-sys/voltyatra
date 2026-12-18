import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { DatabaseSync } = require('node:sqlite');

const SCHEMA_SQL = `
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('driver', 'charger_operator', 'admin')) DEFAULT 'driver',
  preferred_lang TEXT NOT NULL CHECK (preferred_lang IN ('en', 'te', 'hi')) DEFAULT 'en',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS vehicles (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  brand TEXT NOT NULL,
  segment TEXT NOT NULL,
  battery_kwh REAL NOT NULL,
  usable_kwh REAL NOT NULL,
  curb_mass_kg REAL NOT NULL,
  drag_coeff REAL NOT NULL,
  frontal_area_m2 REAL NOT NULL,
  rolling_coeff REAL NOT NULL,
  drivetrain_eff REAL NOT NULL,
  regen_eff REAL NOT NULL,
  aux_kw REAL NOT NULL,
  ac_kw_nominal REAL NOT NULL,
  ac_kw_heavy REAL NOT NULL,
  max_dc_kw REAL NOT NULL,
  connector_type TEXT NOT NULL,
  certified_range_km REAL NOT NULL,
  real_world_wh_km REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS chargers (
  id TEXT PRIMARY KEY,
  external_id TEXT,
  name TEXT NOT NULL,
  operator TEXT NOT NULL,
  city TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('AP', 'TS')),
  corridor TEXT NOT NULL,
  address TEXT NOT NULL,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  elevation_m REAL NOT NULL DEFAULT 25,
  power_kw REAL NOT NULL,
  connectors INTEGER NOT NULL DEFAULT 2,
  connector_type TEXT NOT NULL DEFAULT 'CCS2',
  source TEXT NOT NULL CHECK (source IN ('openchargemap', 'cpo_seed', 'operator')) DEFAULT 'cpo_seed',
  status TEXT NOT NULL CHECK (status IN ('operational', 'degraded', 'out_of_service', 'maintenance')) DEFAULT 'operational',
  verified INTEGER NOT NULL DEFAULT 0,
  merged_into_id TEXT REFERENCES chargers(id),
  assigned_operator_id INTEGER REFERENCES users(id),
  prior_alpha REAL NOT NULL DEFAULT 8.0,
  prior_beta REAL NOT NULL DEFAULT 2.0,
  reliability_score REAL NOT NULL DEFAULT 0.8,
  ci_low REAL NOT NULL DEFAULT 0.56,
  ci_high REAL NOT NULL DEFAULT 0.96,
  report_count INTEGER NOT NULL DEFAULT 0,
  last_status_change_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_chargers_state ON chargers(state);
CREATE INDEX IF NOT EXISTS idx_chargers_merged ON chargers(merged_into_id);
CREATE INDEX IF NOT EXISTS idx_chargers_lat_lng ON chargers(lat, lng);

CREATE TABLE IF NOT EXISTS charger_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  charger_id TEXT NOT NULL REFERENCES chargers(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_role TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('working', 'degraded', 'not_working')),
  comment TEXT NOT NULL DEFAULT '',
  photo_filename TEXT,
  photo_mime TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_reports_charger ON charger_reports(charger_id, created_at);
CREATE INDEX IF NOT EXISTS idx_reports_user ON charger_reports(user_id, created_at);

CREATE TABLE IF NOT EXISTS charger_status_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  charger_id TEXT NOT NULL REFERENCES chargers(id) ON DELETE CASCADE,
  changed_by_user_id INTEGER REFERENCES users(id),
  previous_status TEXT,
  new_status TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS trips (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  origin_id TEXT NOT NULL,
  origin_name TEXT NOT NULL,
  destination_id TEXT NOT NULL,
  destination_name TEXT NOT NULL,
  vehicle_id TEXT NOT NULL REFERENCES vehicles(id),
  start_soc_pct REAL NOT NULL,
  passengers INTEGER NOT NULL,
  cargo_kg REAL NOT NULL,
  ac_mode TEXT NOT NULL,
  drive_mode TEXT NOT NULL,
  total_distance_km REAL NOT NULL,
  total_energy_kwh REAL NOT NULL,
  total_time_min REAL NOT NULL,
  stops_json TEXT NOT NULL,
  plan_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_trips_user ON trips(user_id, created_at);

CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  user_email TEXT,
  user_role TEXT,
  action TEXT NOT NULL,
  target_type TEXT,
  target_id TEXT,
  details_json TEXT NOT NULL DEFAULT '{}',
  ip TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);
`;

export function createDatabase(dbPath) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec(SCHEMA_SQL);
  return db;
}

export function withTransaction(db, fn) {
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function writeAuditLog(db, entry) {
  const stmt = db.prepare(`
    INSERT INTO audit_logs (user_id, user_email, user_role, action, target_type, target_id, details_json, ip)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  stmt.run(
    entry.userId ?? null,
    entry.userEmail ?? null,
    entry.userRole ?? null,
    entry.action,
    entry.targetType ?? null,
    entry.targetId ?? null,
    JSON.stringify(entry.details ?? {}),
    entry.ip ?? null
  );
}
