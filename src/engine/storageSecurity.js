/**
 * Zero-Trust Input, File Upload, LocalStorage & URL Sharing Security Utilities.
 */

const ALLOWED_EXTENSIONS = new Set(['.sql', '.txt', '.ddl', '.dml', '.psql', '.mysql']);
export const MAX_UPLOAD_BYTES = 512 * 1024; // 512 KB strict cap
export const MAX_URL_HASH_CHARS = 12_000;
export const SHARE_BASE_URL = 'https://sql-formatter.pages.dev/';
const STORAGE_PREFIX = 'sqlforge_v1_';

/**
 * Strip ASCII control characters (except \t, \n, \r) to prevent terminal/editor anomalies.
 */
export function sanitizeSqlText(raw) {
  if (typeof raw !== 'string') return '';
  let cleaned = '';
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code === 9 || code === 10 || code === 13 || code >= 32) {
      cleaned += raw[i];
    }
  }
  return cleaned;
}

/**
 * Validate dropped or uploaded SQL file strictly before reading.
 */
export async function validateAndReadSqlFile(file) {
  if (!file || typeof file.name !== 'string') {
    throw new Error('Invalid file object.');
  }
  const dotIdx = file.name.lastIndexOf('.');
  const ext = dotIdx >= 0 ? file.name.slice(dotIdx).toLowerCase() : '';
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new Error(`Unsupported file type "${ext || 'unknown'}". Allowed: .sql, .txt, .ddl, .dml`);
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error(`File too large (${Math.round(file.size / 1024)} KB). Max allowed is 512 KB.`);
  }
  const text = await file.text();
  return sanitizeSqlText(text);
}

/**
 * Safe localStorage reader with schema fallback.
 */
export function loadStorageJson(key, fallback) {
  try {
    const raw = window.localStorage.getItem(STORAGE_PREFIX + key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

/**
 * Safe localStorage writer that fails gracefully if quota is exceeded.
 */
export function saveStorageJson(key, value) {
  try {
    window.localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

/**
 * Encode SQL + dialect safely into URL hash (UTF-8 Base64URL) with strict length bound.
 */
export function encodeShareHash(sql, dialect) {
  const payload = JSON.stringify({ d: dialect, q: sql });
  const bytes = new TextEncoder().encode(payload);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  const b64 = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  if (b64.length > MAX_URL_HASH_CHARS) {
    throw new Error('Query is too large to encode in a shareable URL.');
  }
  return `#sf=${b64}`;
}

/**
 * Decode & strictly validate URL hash payload.
 */
export function decodeShareHash(hash) {
  try {
    if (!hash || !hash.startsWith('#sf=')) return null;
    const b64url = hash.slice(4);
    if (!b64url || b64url.length > MAX_URL_HASH_CHARS || !/^[A-Za-z0-9_-]+$/.test(b64url)) {
      return null;
    }
    let b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4 !== 0) {
      b64 += '=';
    }
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    const jsonStr = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(jsonStr);
    if (!parsed || typeof parsed.q !== 'string') return null;
    return {
      dialect: typeof parsed.d === 'string' ? parsed.d : 'postgresql',
      sql: sanitizeSqlText(parsed.q),
    };
  } catch {
    return null;
  }
}

/**
 * Safe client-side file download using Blob + revoked ObjectURL.
 */
export function downloadTextFile(content, filename, mimeType = 'text/plain;charset=utf-8') {
  const safeName = filename.replace(/[^A-Za-z0-9._-]/g, '_');
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = safeName;
  anchor.rel = 'noopener noreferrer';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
