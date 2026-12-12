import type { Timestamp } from 'firebase/firestore';

export const STALE_AFTER_MS = 10 * 60 * 1000; // 10 minutes
export const UPDATE_INTERVAL_MS = 60 * 1000; // 1 minute stationary heartbeat when active
export const HISTORY_RETENTION_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export function calculateDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function formatDistance(km: number, lang: 'en' | 'bn'): string {
  if (!Number.isFinite(km) || km < 0) return '—';
  if (km < 1) {
    const meters = Math.round(km * 1000);
    return lang === 'bn' ? `${meters} মিটার দূরে` : `${meters} m away`;
  }
  const fixed = km < 10 ? km.toFixed(1) : Math.round(km).toString();
  return lang === 'bn' ? `${fixed} কিমি দূরে` : `${fixed} km away`;
}

export function formatRouteLength(km: number, lang: 'en' | 'bn'): string {
  if (!Number.isFinite(km) || km <= 0) return lang === 'bn' ? '০ মিটার' : '0 m';
  if (km < 1) {
    const meters = Math.round(km * 1000);
    return lang === 'bn' ? `${meters} মিটার` : `${meters} m`;
  }
  const fixed = km < 10 ? km.toFixed(2) : km.toFixed(1);
  return lang === 'bn' ? `${fixed} কিমি` : `${fixed} km`;
}

export function toLocalDateKey(ms: number): string {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function generateSecureId(length = 24): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

export function getInitials(name: string): string {
  const cleaned = name.trim();
  if (!cleaned) return '?';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function timestampToMillis(ts?: Timestamp | null): number | null {
  if (!ts) return null;
  if (typeof ts.toMillis === 'function') return ts.toMillis();
  if (typeof (ts as unknown as { seconds?: number }).seconds === 'number') {
    return (ts as unknown as { seconds: number }).seconds * 1000;
  }
  return null;
}

export function isLocationStale(ts?: Timestamp | null, nowMs = Date.now()): boolean {
  const ms = timestampToMillis(ts);
  if (ms === null) return true;
  return nowMs - ms > STALE_AFTER_MS;
}

export function formatRelativeTime(ts: Timestamp | null | undefined, lang: 'en' | 'bn', nowMs = Date.now()): string {
  const ms = timestampToMillis(ts);
  if (ms === null) return lang === 'bn' ? 'এখনই' : 'Just now';
  const diffSec = Math.max(0, Math.floor((nowMs - ms) / 1000));
  if (diffSec < 45) return lang === 'bn' ? 'এইমাত্র' : 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) {
    return lang === 'bn' ? `${diffMin} মিনিট আগে` : `${diffMin}m ago`;
  }
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) {
    return lang === 'bn' ? `${diffHr} ঘণ্টা আগে` : `${diffHr}h ago`;
  }
  const diffDay = Math.floor(diffHr / 24);
  return lang === 'bn' ? `${diffDay} দিন আগে` : `${diffDay}d ago`;
}

export function formatExactTime(ts: Timestamp | null | undefined, lang: 'en' | 'bn'): string {
  const ms = timestampToMillis(ts);
  if (ms === null) return '—';
  const date = new Date(ms);
  return date.toLocaleString(lang === 'bn' ? 'bn-BD' : 'en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatClockTime(ts: Timestamp | null | undefined, lang: 'en' | 'bn'): string {
  const ms = timestampToMillis(ts);
  if (ms === null) return '—';
  return new Date(ms).toLocaleTimeString(lang === 'bn' ? 'bn-BD' : 'en-US', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatCoord(val: number): string {
  return val.toFixed(5);
}

export function formatAccuracy(meters: number, lang: 'en' | 'bn'): string {
  const rounded = Math.round(meters);
  if (rounded >= 1000) {
    const km = (meters / 1000).toFixed(1);
    return lang === 'bn' ? `±${km} কিমি` : `±${km} km`;
  }
  return lang === 'bn' ? `±${rounded} মিটার` : `±${rounded} m`;
}

export function sanitizeHttpsUrl(url?: string | null): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (trimmed.startsWith('https://') && trimmed.length <= 500) {
    return trimmed;
  }
  return '';
}

export function sanitizePhone(phone: string): string {
  return phone.replace(/[^0-9+\-\s()]/g, '').trim().slice(0, 32);
}

export function buildTelHref(phone: string): string | null {
  const cleaned = phone.replace(/[^0-9+]/g, '');
  return cleaned.length >= 4 ? `tel:${cleaned}` : null;
}

export function isValidEmail(email: string): boolean {
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim()) && email.trim().length <= 254;
}

export function parseFriendlyError(error: unknown, lang: 'en' | 'bn'): string {
  const raw = error instanceof Error ? error.message : String(error);
  const lower = raw.toLowerCase();
  if (lower.includes('quota exceeded')) {
    return lang === 'bn'
      ? 'আজকের ফ্রি Firebase কোটা শেষ হয়ে গেছে। আগামীকাল রিসেট হবে।'
      : 'Daily free Firebase quota exceeded. It will reset tomorrow.';
  }
  if (lower.includes('permission') || lower.includes('insufficient')) {
    return lang === 'bn'
      ? 'এই কাজটি করার অনুমতি নেই। আপনি সঠিক পরিবার ও আমন্ত্রণ লিংক ব্যবহার করছেন কি না যাচাই করুন।'
      : 'Permission denied. Please verify you are signed in with the right account and family invite.';
  }
  if (lower.includes('popup-closed-by-user')) {
    return lang === 'bn' ? 'সাইন-ইন পপআপ বন্ধ করা হয়েছিল।' : 'Sign-in popup was closed before completing.';
  }
  if (lower.includes('popup-blocked')) {
    return lang === 'bn'
      ? 'ব্রাউজার সাইন-ইন পপআপ ব্লক করেছে। পপআপ অনুমতি দিয়ে আবার চেষ্টা করুন।'
      : 'Browser blocked the sign-in popup. Please allow popups and try again.';
  }
  if (lower.includes('unauthorized-domain')) {
    return lang === 'bn'
      ? 'এই ডোমেইনটি Firebase Authentication-এ অনুমোদিত নয়।'
      : 'This domain is not yet authorized in Firebase Authentication settings.';
  }
  if (lower.includes('network') || lower.includes('offline')) {
    return lang === 'bn'
      ? 'ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।'
      : 'Network error. Please check your internet connection and try again.';
  }
  return lang === 'bn'
    ? 'কোনো সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।'
    : 'Something went wrong. Please try again.';
}

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
