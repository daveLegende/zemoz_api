import { SuperAdminStatsRange, OrganisationStatsRange } from '../dto/stats-query.dto';
import { KpiMetricDto } from '../dto/superadmin-stats.dto';

export type StatsBucketUnit = 'day' | 'month';

export interface StatsPeriod {
  from: Date;
  to: Date;
  prevFrom: Date;
  prevTo: Date;
  bucket: StatsBucketUnit;
}

export function num(value: unknown): number {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
}

export function roundPct(value: number): number {
  return Math.round(value * 10) / 10;
}

export function trendPct(current: number, previous: number): number {
  if (previous === 0) return current === 0 ? 0 : 100;
  return roundPct(((current - previous) / Math.abs(previous)) * 100);
}

export function resolvePeriod(
  range: SuperAdminStatsRange | OrganisationStatsRange,
  now = new Date(),
): StatsPeriod {
  const to = now;
  if (range === SuperAdminStatsRange.D7 || range === OrganisationStatsRange.D7) {
    const from = addDays(to, -7);
    return { from, to, prevFrom: addDays(from, -7), prevTo: from, bucket: 'day' };
  }
  if (range === SuperAdminStatsRange.D30 || range === OrganisationStatsRange.D30) {
    const from = addDays(to, -30);
    return { from, to, prevFrom: addDays(from, -30), prevTo: from, bucket: 'day' };
  }
  if (range === SuperAdminStatsRange.M12) {
    const from = addMonths(to, -12);
    return { from, to, prevFrom: addMonths(from, -12), prevTo: from, bucket: 'month' };
  }
  const from = new Date(Date.UTC(2020, 0, 1));
  return { from, to, prevFrom: from, prevTo: from, bucket: 'month' };
}

export function buildBuckets(from: Date, to: Date, unit: StatsBucketUnit): string[] {
  const keys: string[] = [];
  const cursor = new Date(from.getTime());
  if (unit === 'month') {
    cursor.setUTCDate(1);
    cursor.setUTCHours(0, 0, 0, 0);
    while (cursor < to) {
      keys.push(cursor.toISOString().slice(0, 7));
      cursor.setUTCMonth(cursor.getUTCMonth() + 1);
    }
    return keys;
  }
  cursor.setUTCHours(0, 0, 0, 0);
  while (cursor < to) {
    keys.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return keys;
}

export function bucketKey(value: Date | string, unit: StatsBucketUnit): string {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) {
    const raw = String(value);
    return unit === 'month' ? raw.slice(0, 7) : raw.slice(0, 10);
  }
  return unit === 'month' ? d.toISOString().slice(0, 7) : d.toISOString().slice(0, 10);
}

export function fillSparkline(
  rows: Array<{ date: string | Date; value: number }>,
  buckets: string[],
  unit: StatsBucketUnit,
): number[] {
  const map = new Map<string, number>();
  for (const row of rows) {
    map.set(bucketKey(row.date, unit), num(row.value));
  }
  return buckets.map((b) => map.get(b) ?? 0);
}

export function kpi(
  value: number,
  previous: number,
  sparkline: number[],
): KpiMetricDto {
  return { value: num(value), trendPct: trendPct(num(value), num(previous)), sparkline };
}

export function truncExpr(alias: string, column: string, unit: StatsBucketUnit): string {
  const part = unit === 'month' ? 'month' : 'day';
  return `DATE_TRUNC('${part}', ${alias}."${column}")`;
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date.getTime());
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

function addMonths(date: Date, months: number): Date {
  const next = new Date(date.getTime());
  next.setUTCMonth(next.getUTCMonth() + months);
  return next;
}
