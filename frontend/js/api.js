/**
 * Optional Backend REST Client
 * - Automatically uses same-origin `/api` when served by the Docker/Node backend.
 * - On GitHub Pages (static hosting), checks `localStorage.getItem('inkwell_api_base')`.
 * - Falls back gracefully to browser-only mode when no backend is reachable.
 */
export function getApiBase() {
  try {
    const custom = localStorage.getItem('inkwell_api_base');
    if (custom) return custom.replace(/\/$/, '');
  } catch (err) {
    console.warn('[api] unable to read localStorage:', err.message);
  }
  const host = window.location.hostname;
  if (host.endsWith('github.io') || window.location.protocol === 'file:') return '';
  return window.location.origin;
}

export async function checkBackendHealth() {
  const base = getApiBase();
  if (!base) return false;
  try {
    const res = await fetch(`${base}/api/health`, { signal: AbortSignal.timeout(3000) });
    return res.ok;
  } catch {
    return false;
  }
}

export async function fetchRemoteData() {
  const base = getApiBase();
  if (!base) return null;
  const res = await fetch(`${base}/api/data`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const payload = await res.json();
  return payload.ok ? payload.data : null;
}

export async function pushRemoteData(data) {
  const base = getApiBase();
  if (!base) return false;
  const res = await fetch(`${base}/api/data`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  return res.ok;
}

export async function clipArticleViaBackend(url) {
  const base = getApiBase();
  if (!base) return null;
  const res = await fetch(`${base}/api/clip`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
  });
  const payload = await res.json();
  if (!res.ok || !payload.ok) {
    throw new Error(payload.error || `HTTP ${res.status}`);
  }
  return payload.article;
}
