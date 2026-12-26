import { kvs } from '@forge/kvs';
import { DEFAULT_SETTINGS, appendAuditEntry, sanitizeSettings } from '../core/policy.mjs';

const KEYS = {
  SETTINGS: 'seatguard:settings',
  LAST_SCAN: 'seatguard:last_scan',
  AUDIT_LOG: 'seatguard:audit_log',
  ACTIVITY_MAP: 'seatguard:activity_map'
};

const MAX_ACTIVITY_ENTRIES = 5000;
const RETENTION_MS = 365 * 24 * 60 * 60 * 1000;

export async function getSettings() {
  const stored = await kvs.get(KEYS.SETTINGS);
  return stored ? sanitizeSettings(stored) : { ...DEFAULT_SETTINGS };
}

export async function saveSettings(rawSettings) {
  const clean = sanitizeSettings(rawSettings);
  await kvs.set(KEYS.SETTINGS, clean);
  return clean;
}

export async function getLastScan() {
  return (await kvs.get(KEYS.LAST_SCAN)) || null;
}

export async function saveLastScan(scanResult) {
  await kvs.set(KEYS.LAST_SCAN, scanResult);
  return scanResult;
}

export async function getAuditLog() {
  const log = await kvs.get(KEYS.AUDIT_LOG);
  return Array.isArray(log) ? log : [];
}

export async function recordAudit(entry) {
  const current = await getAuditLog();
  const updated = appendAuditEntry(current, entry, 200);
  await kvs.set(KEYS.AUDIT_LOG, updated);
  return updated;
}

export async function getActivityMap() {
  const map = await kvs.get(KEYS.ACTIVITY_MAP);
  return map && typeof map === 'object' ? map : {};
}

export async function recordUserActivity(accountId, isoTimestamp = new Date().toISOString()) {
  if (!accountId) return;
  const current = await getActivityMap();
  const nowMs = Date.now();
  const next = {};

  // Prune entries older than 365 days to keep the KVS object compact
  for (const [id, ts] of Object.entries(current)) {
    const parsed = Date.parse(ts);
    if (Number.isFinite(parsed) && nowMs - parsed <= RETENTION_MS) {
      next[id] = ts;
    }
  }

  next[accountId] = isoTimestamp;

  const entries = Object.entries(next);
  if (entries.length > MAX_ACTIVITY_ENTRIES) {
    entries.sort((a, b) => Date.parse(b[1]) - Date.parse(a[1]));
    const trimmed = Object.fromEntries(entries.slice(0, MAX_ACTIVITY_ENTRIES));
    await kvs.set(KEYS.ACTIVITY_MAP, trimmed);
    return;
  }

  await kvs.set(KEYS.ACTIVITY_MAP, next);
}
