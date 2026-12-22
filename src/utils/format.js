// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
import { getCloudConfig } from '../lib/supabaseClient';

export const STATUS_META = {
  empty: {
    label: 'Empty',
    color: '#0EA5E9',
    bg: 'bg-sky-50',
    text: 'text-sky-700',
    border: 'border-sky-200',
    dot: 'bg-sky-500',
    bar: 'bg-sky-500',
  },
  partially_filled: {
    label: 'Partially Filled',
    color: '#10B981',
    bg: 'bg-emerald-50',
    text: 'text-emerald-700',
    border: 'border-emerald-200',
    dot: 'bg-emerald-500',
    bar: 'bg-emerald-500',
  },
  nearly_full: {
    label: 'Almost Full',
    color: '#F59E0B',
    bg: 'bg-amber-50',
    text: 'text-amber-700',
    border: 'border-amber-200',
    dot: 'bg-amber-500',
    bar: 'bg-amber-500',
  },
  overflowing: {
    label: 'Overflowing',
    color: '#EF4444',
    bg: 'bg-rose-50',
    text: 'text-rose-700',
    border: 'border-rose-200',
    dot: 'bg-rose-500',
    bar: 'bg-rose-500',
  },
};

export function timeAgo(isoStr) {
  if (!isoStr) return 'Now';
  const diffSec = Math.max(
    0,
    Math.floor((Date.now() - new Date(isoStr).getTime()) / 1000)
  );
  if (diffSec < 45) return 'Now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} min ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

export function formatTime(isoStr) {
  if (!isoStr) return '';
  return new Date(isoStr).toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function resolveApiUrl(path) {
  const { apiBaseUrl } = getCloudConfig();
  return apiBaseUrl ? `${apiBaseUrl}${path}` : path;
}

export async function apiPost(url, body = {}) {
  const res = await fetch(resolveApiUrl(url), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Request failed (${res.status})`);
  }
  return res.json();
}

const osrmCache = new Map();

export async function fetchOsrmTrack(depot, stops = []) {
  if (!depot?.lat || !depot?.lng || !stops?.length) return null;
  const key = [
    `${depot.lng},${depot.lat}`,
    ...stops.map((s) => `${s.lng},${s.lat}`),
    `${depot.lng},${depot.lat}`,
  ].join(';');

  if (osrmCache.has(key)) return osrmCache.get(key);

  try {
    const res = await fetch(
      `https://router.project-osrm.org/route/v1/driving/${key}?overview=full&geometries=geojson`
    );
    if (!res.ok) return null;
    const data = await res.json();
    const coords = data?.routes?.[0]?.geometry?.coordinates;
    if (Array.isArray(coords) && coords.length > 1) {
      const latLngs = coords.map(([lng, lat]) => [lat, lng]);
      osrmCache.set(key, latLngs);
      return latLngs;
    }
  } catch {
    // ignore OSRM network errors and use fallback
  }
  return null;
}
