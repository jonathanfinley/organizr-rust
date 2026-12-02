// The GeoMetrikks item: the answer of `GET homepage/geometrikks/data` and the cards that
// the item shows from it. The rules follow GeoMetrikks' own pages (D-215).

import { numberOf } from './monitors';

export interface CurrentPeriod {
  totalRequests?: number;
  timedRequests?: number;
  totalGeoEvents?: number;
  uniqueIps?: number;
  uniqueCountries?: number;
  totalBytesSent?: number;
  avgBytesPerRequest?: number;
  status2xx?: number;
  status3xx?: number;
  status4xx?: number;
  status5xx?: number;
  avgRequestTime?: number;
  maxRequestTime?: number;
  malformedRequests?: number;
  errorRate?: number;
}

export interface PercentChanges {
  logRecords?: number | null;
  geoRecords?: number | null;
  malformedRate?: number | null;
  uniqueIps?: number | null;
  avgRequestTime?: number | null;
  bytesSent?: number | null;
}

export interface Origin {
  totalRequests?: number;
  top?: { asn: number; organization: string; hits: number } | null;
  drop?: number | null;
  hosting?: number;
  other?: number;
  dropAsnCount?: number;
}

export interface GeoMetrikksAnswer {
  options: {
    title: string;
    titleToggle: boolean;
    window: string;
    sections: { traffic: boolean; status: boolean; performance: boolean; origin: boolean };
  };
  summary: { currentPeriod: CurrentPeriod; percentChanges: PercentChanges | null } | null;
  origin: Origin | null;
}

/** The colors of a card: the state colors of the theme. */
export type Tone = 'success' | 'info' | 'warning' | 'error';

export interface Card {
  label: string;
  value: string;
  subtitle?: string;
  tone?: Tone;
  /** The change against the last period, as a trend. */
  change?: { percent: number; good: boolean };
}

export interface Section {
  id: 'traffic' | 'status' | 'performance' | 'origin';
  title: string;
  cards: Card[];
  /** A line instead of cards, when the section has nothing to show. */
  note?: string;
}

/** The windows of GeoMetrikks, as the header says them. */
export const WINDOWS: Record<string, string> = {
  '1h': 'Last hour',
  '24h': 'Last 24 hours',
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
};

/** A whole number with commas between the thousands. */
export function count(value: unknown): string {
  return Math.round(numberOf(value) ?? 0).toLocaleString('en-US');
}

/** A share of a whole, in percent with one decimal; 0.0% for an empty whole. */
export function share(part: unknown, whole: unknown): string {
  const total = numberOf(whole) ?? 0;
  const number = numberOf(part) ?? 0;
  return `${(total > 0 ? (100 * number) / total : 0).toFixed(1)}%`;
}

/** Bytes in steps of 1024 with one decimal, as GeoMetrikks' `formatBytes` does. */
export function bytes(value: unknown): string {
  let size = numberOf(value) ?? 0;
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let unit = 0;
  while (size >= 1024 && unit < units.length - 1) {
    size /= 1024;
    unit += 1;
  }
  return `${size.toFixed(1)} ${units[unit]}`;
}

/** A time that arrives in seconds: under one second in ms, else in seconds. */
export function timing(seconds: unknown, timed: unknown): string {
  const time = numberOf(seconds);
  if ((numberOf(timed) ?? 0) <= 0 || time === null) {
    return 'N/A';
  }
  const ms = Math.round(time * 1000);
  return ms < 1000 ? `${ms} ms` : `${time.toFixed(2)} s`;
}

/** What a screen reader says of a trend: the direction and whether it is better. */
export function trendSpoken(percent: number, good: boolean): string {
  const direction = percent >= 0 ? 'Up' : 'Down';
  return `${direction} ${Math.abs(percent).toFixed(1)} percent, ${good ? 'better' : 'worse'}`;
}

/** The text of a trend: an arrow for the sign and the size of the change. */
export function trendText(percent: number): string {
  return `${percent >= 0 ? '▲' : '▼'} ${Math.abs(percent).toFixed(1)}%`;
}

/** The change of a figure with the rule for when it is good, or nothing for no number. */
function changeOf(
  changes: PercentChanges | null,
  name: keyof PercentChanges,
  good: (value: number) => boolean,
): Card['change'] {
  const value = changes?.[name];
  return typeof value === 'number' && Number.isFinite(value)
    ? { percent: value, good: good(value) }
    : undefined;
}

const grows = (value: number) => value >= 0;

/** The line under a timing card, as GeoMetrikks' `timingSubtitle` says it. */
function timingSubtitle(timed: unknown, total: unknown, whenFull: string): string {
  const timedCount = numberOf(timed) ?? 0;
  const totalCount = numberOf(total) ?? 0;
  if (totalCount <= 0) {
    return 'No requests in this range';
  }
  if (timedCount <= 0) {
    return 'No timing field in the log format.';
  }
  if (timedCount < totalCount) {
    return `From ${Math.round((timedCount / totalCount) * 100)}% of requests`;
  }
  return whenFull;
}

/** The sections that the options switch on, with the cards of each. */
export function cards(answer: GeoMetrikksAnswer): Section[] {
  const sections: Section[] = [];
  const on = answer.options.sections;
  const period = answer.summary?.currentPeriod;
  const changes = answer.summary?.percentChanges ?? null;
  const range = WINDOWS[answer.options.window] ?? '';

  if (period && on.traffic) {
    sections.push({
      id: 'traffic',
      title: 'Traffic Overview',
      cards: [
        {
          label: 'Access Log Records',
          value: count(period.totalRequests),
          subtitle: range,
          change: changeOf(changes, 'logRecords', grows),
        },
        {
          label: 'Geo Event Records',
          value: count(period.totalGeoEvents),
          subtitle: range,
          change: changeOf(changes, 'geoRecords', grows),
        },
        {
          label: 'Unique Countries',
          value: count(period.uniqueCountries),
          subtitle: 'Active locations',
        },
        {
          label: 'Malformed Requests',
          value: count(period.malformedRequests),
          subtitle: range,
          change: changeOf(changes, 'malformedRate', (value) => value < 0),
        },
      ],
    });
  }

  if (period && on.status) {
    const total = period.totalRequests;
    const of = (value: unknown) => `${share(value, total)} of requests`;
    sections.push({
      id: 'status',
      title: 'HTTP Status Codes',
      cards: [
        {
          label: 'Success (2xx)',
          value: share(period.status2xx, total),
          subtitle: `${count(period.status2xx)} requests`,
          tone: 'success',
        },
        {
          label: 'Redirects (3xx)',
          value: count(period.status3xx),
          subtitle: of(period.status3xx),
          tone: 'info',
        },
        {
          label: 'Client Errors (4xx)',
          value: count(period.status4xx),
          subtitle: of(period.status4xx),
          tone: 'warning',
        },
        {
          label: 'Server Errors (5xx)',
          value: count(period.status5xx),
          subtitle: of(period.status5xx),
          tone: 'error',
        },
        {
          label: 'Unique IPs',
          value: count(period.uniqueIps),
          subtitle: 'Active visitors',
          change: changeOf(changes, 'uniqueIps', grows),
        },
      ],
    });
  }

  if (period && on.performance) {
    sections.push({
      id: 'performance',
      title: 'Performance & Bandwidth',
      cards: [
        {
          label: 'Avg Request Time',
          value: timing(period.avgRequestTime, period.timedRequests),
          subtitle: timingSubtitle(period.timedRequests, period.totalRequests, 'Response time'),
          change: changeOf(changes, 'avgRequestTime', (value) => value <= 0),
        },
        {
          label: 'Max Request Time',
          value: timing(period.maxRequestTime, period.timedRequests),
          subtitle: timingSubtitle(period.timedRequests, period.totalRequests, 'Peak latency'),
        },
        {
          label: 'Total Bandwidth',
          value: bytes(period.totalBytesSent),
          subtitle: 'Data transferred',
          change: changeOf(changes, 'bytesSent', grows),
        },
        {
          label: 'Avg Request Size',
          value: bytes(period.avgBytesPerRequest),
          subtitle: 'Per request',
        },
      ],
    });
  }

  const origin = answer.origin;
  if (origin && on.origin) {
    const hosting = numberOf(origin.hosting) ?? 0;
    const other = numberOf(origin.other) ?? 0;
    const drop = numberOf(origin.drop);
    const whole = (drop ?? 0) + hosting + other;
    const section: Section = { id: 'origin', title: 'Traffic Origin', cards: [] };
    if (whole <= 0) {
      section.note = 'No ASN data';
    } else {
      if (drop !== null) {
        section.cards.push({
          label: 'Spamhaus DROP',
          value: share(drop, whole),
          subtitle: `${count(drop)} requests`,
        });
      }
      section.cards.push({
        label: 'Hosting Traffic',
        value: share(hosting, whole),
        subtitle: `of ${count(whole)} requests`,
      });
      if (origin.top) {
        section.cards.push({
          label: 'Top Network',
          value: origin.top.organization || `AS${origin.top.asn}`,
          subtitle: `AS${origin.top.asn} - ${count(origin.top.hits)} requests`,
        });
      }
    }
    sections.push(section);
  }

  return sections;
}
