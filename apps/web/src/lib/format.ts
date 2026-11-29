const TZ = 'America/Sao_Paulo';

const timeFmt = new Intl.DateTimeFormat('pt-BR', {
  timeZone: TZ,
  hour: '2-digit',
  minute: '2-digit',
});
const dayFmt = new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, day: '2-digit', month: '2-digit' });
const fullFmt = new Intl.DateTimeFormat('pt-BR', {
  timeZone: TZ,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
const dateKeyFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ });

/** Datas chegam em UTC (ISO) e são exibidas no fuso de São Paulo. */
export function formatTime(iso: string): string {
  return timeFmt.format(new Date(iso));
}

export function formatDateTime(iso: string): string {
  return fullFmt.format(new Date(iso));
}

/** Hoje → "14:32"; outros dias → "28/11". */
export function formatListTime(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  return dateKeyFmt.format(d) === dateKeyFmt.format(now) ? timeFmt.format(d) : dayFmt.format(d);
}

export function formatRelativeMinutes(iso: string, now: Date = new Date()): string {
  const diff = Math.round((now.getTime() - new Date(iso).getTime()) / 60000);
  if (diff < 1) return 'agora';
  if (diff < 60) return `há ${diff} min`;
  const h = Math.floor(diff / 60);
  if (h < 24) return `há ${h} h`;
  return formatDateTime(iso);
}
