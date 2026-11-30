export function formatLapTime(ms?: number | null): string {
  if (ms === null || ms === undefined || Number.isNaN(ms) || ms <= 0) {
    return '—';
  }
  const minutes = Math.floor(ms / 60000);
  const seconds = Math.floor((ms % 60000) / 1000);
  const millis = Math.floor(ms % 1000);
  const secStr = String(seconds).padStart(2, '0');
  const msStr = String(millis).padStart(3, '0');
  return minutes > 0 ? `${minutes}:${secStr}.${msStr}` : `${secStr}.${msStr}`;
}

export function formatGap(ms?: number | null): string {
  if (ms === null || ms === undefined || Number.isNaN(ms)) return '—';
  if (ms === 0) return 'Leader';
  const sign = ms > 0 ? '+' : '-';
  const abs = Math.abs(ms);
  if (abs < 60000) {
    return `${sign}${(abs / 1000).toFixed(3)}s`;
  }
  return `${sign}${formatLapTime(abs)}`;
}

export function formatDateFr(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('fr-FR', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function isValidSteamId64(value: string): boolean {
  return /^7656119\d{10}$/.test(value.trim());
}
