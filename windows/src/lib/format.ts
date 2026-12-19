export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function formatDurationMS(ms: number): string {
  return formatDuration(ms / 1000);
}

export function formatPlayCount(count: number): string {
  if (!Number.isFinite(count) || count <= 0) return '0';
  if (count >= 100_000_000) return `${(count / 100_000_000).toFixed(1)}亿`;
  if (count >= 10_000) return `${(count / 10_000).toFixed(1)}万`;
  return String(Math.floor(count));
}

export function formatDate(ms?: number | null): string {
  if (!ms || ms <= 0) return '';
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let val = bytes;
  let i = 0;
  while (val >= 1024 && i < units.length - 1) {
    val /= 1024;
    i += 1;
  }
  return `${val < 10 && i > 0 ? val.toFixed(2) : val.toFixed(1)} ${units[i]}`;
}

export function sizedImage(url: string | null | undefined, size = 320): string {
  if (!url) return '';
  const clean = url.replace(/^http:\/\//, 'https://');
  if (clean.includes('?param=') || clean.includes('?imageView')) return clean;
  if (/^https:\/\/p\d+\.music\./.test(clean)) {
    return `${clean}?param=${size}y${size}`;
  }
  return clean;
}

export function todayBannerLabel(): { day: number; label: string } {
  const now = new Date();
  const weekdays = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
  return {
    day: now.getDate(),
    label: `${now.getMonth() + 1}月${now.getDate()}日 ${weekdays[now.getDay()]}`,
  };
}
