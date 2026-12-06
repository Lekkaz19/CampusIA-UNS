const offset = 5 * 60 * 60 * 1000;
export function limaParts(date: Date) {
  const local = new Date(date.getTime() - offset);
  return { year: local.getUTCFullYear(), month: local.getUTCMonth(), day: local.getUTCDate(),
    hour: local.getUTCHours(), minute: local.getUTCMinutes() };
}
export function limaInstant(year: number, month: number, day: number, hour = 0, minute = 0) {
  return new Date(Date.UTC(year, month, day, hour, minute) + offset);
}
export function limaLabel(date: Date, time = true) {
  return new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', dateStyle: 'medium',
    ...(time ? { timeStyle: 'short' } : {}) }).format(date);
}
export function limaExpiry(start: Date, preset: 'hour' | 'end' | 'day' | 'week') {
  const { year, month, day } = limaParts(start);
  if (preset === 'end') return limaInstant(year, month, day + 1);
  return new Date(start.getTime() + { hour: 1, day: 24, week: 168 }[preset] * 3_600_000);
}
