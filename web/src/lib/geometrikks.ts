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

/** A part that GeoMetrikks could not answer: the text says why. */
export interface PartError {
  error: string;
}

/** One part of the health answer, as GeoMetrikks gives it. */
export interface Part<T> {
  available: boolean;
  reason?: unknown;
  data: T | null;
}

export interface InstancesData {
  total?: number;
  checkingIn?: number;
  warning?: number;
  critical?: number;
  items?: { instanceName?: string; status?: string; checkingIn?: boolean }[];
}

export interface IngestionData {
  running?: boolean;
  status?: string;
  pendingRecords?: number;
  lastRecordAt?: string | null;
  failedBatches?: number;
  failedRecords?: number;
  unavailableSources?: number;
}

export interface CrowdsecData {
  activeDecisions?: number;
}

export interface Health {
  instances: Part<InstancesData>;
  ingestion: Part<IngestionData>;
  crowdsec: Part<CrowdsecData>;
}

export interface Summary {
  currentPeriod: CurrentPeriod;
  percentChanges: PercentChanges | null;
}

export interface GeoMetrikksAnswer {
  options: {
    title: string;
    titleToggle: boolean;
    window: string;
    sections: {
      traffic: boolean;
      status: boolean;
      performance: boolean;
      origin: boolean;
      instances: boolean;
      ingestion: boolean;
      crowdsec: boolean;
    };
  };
  summary: Summary | PartError | null;
  origin: Origin | PartError | null;
  health: Health | PartError | null;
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
  id: 'traffic' | 'status' | 'performance' | 'origin' | 'instances' | 'ingestion' | 'crowdsec';
  title: string;
  cards: Card[];
  /** A line instead of cards, when the section has nothing to show. */
  note?: string;
  /** Lines under the cards, for what the cards do not say. */
  footnote?: string[];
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
  if (Math.round(size) < 1024) {
    return `${Math.round(size)} B`;
  }
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let unit = 0;
  // Choose the unit after rounding, so 1023.96 KB reads as 1.0 MB.
  const shown = () => (unit === 0 ? Math.round(size) : Number(size.toFixed(1)));
  while (shown() >= 1024 && unit < units.length - 1) {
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
  const microseconds = Math.round(time * 1_000_000);
  if (microseconds < 1000) {
    return `${microseconds} µs`;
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

/** How long ago a time was: "12 s ago", "5 min ago", "3 h ago", "2 d ago". */
export function relativeTime(iso: unknown, now: number): string {
  const then = typeof iso === 'string' ? Date.parse(iso) : Number.NaN;
  if (Number.isNaN(then)) {
    return 'No records yet';
  }
  const seconds = Math.max(0, Math.floor((now - then) / 1000));
  if (seconds < 60) {
    return `${seconds} s ago`;
  }
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) {
    return `${minutes} min ago`;
  }
  const hours = Math.floor(minutes / 60);
  return hours < 48 ? `${hours} h ago` : `${Math.floor(hours / 24)} d ago`;
}

/** The note of a part that is not available, from its reason. */
function reasonNote(reason: unknown, title: string): string {
  switch (typeof reason === 'string' ? reason : '') {
    case 'disabled':
      return `${title} is turned off in GeoMetrikks`;
    case 'not_running':
      return 'Log ingestion is not running in this GeoMetrikks process';
    case 'not_started':
      return 'CrowdSec has not started yet';
    case 'services_inactive':
    case 'database_unavailable':
      return 'GeoMetrikks cannot reach its database';
    case 'crowdsec_unreachable':
    case 'crowdsec_timeout':
      return 'GeoMetrikks cannot reach CrowdSec';
    case 'crowdsec_credentials_rejected':
      return "CrowdSec refused GeoMetrikks' credentials";
    case 'invalid_response':
      return 'CrowdSec gave an answer GeoMetrikks cannot read';
    default:
      return 'Not available';
  }
}

/** The text of an `{error}` part, or null for a part that is not one. */
function errorOf(value: unknown): string | null {
  if (value && typeof value === 'object' && 'error' in value) {
    const text = (value as PartError).error;
    return typeof text === 'string' && text ? text : 'Not available';
  }
  return null;
}

/** A section that only says why it has no cards. */
function noteSection(id: Section['id'], title: string, note: string): Section {
  return { id, title, cards: [], note };
}

function instancesSection(data: InstancesData): Section {
  const total = numberOf(data.total) ?? 0;
  const checkingIn = numberOf(data.checkingIn) ?? 0;
  const warning = numberOf(data.warning) ?? 0;
  const critical = numberOf(data.critical) ?? 0;
  const names = (Array.isArray(data.items) ? data.items : [])
    .filter((item) => item.status !== 'ok' || item.checkingIn === false)
    .map((item) => item.instanceName)
    .filter((name): name is string => typeof name === 'string' && name !== '');
  return {
    id: 'instances',
    title: 'Instances',
    cards: [
      {
        label: 'Checking In',
        value: `${count(checkingIn)} of ${count(total)}`,
        subtitle:
          total === 0 ? 'No instances' : names.length > 0 ? names.join(', ') : 'All checking in',
        tone: total === 0 ? undefined : checkingIn === total ? 'success' : 'warning',
      },
      { label: 'Warnings', value: count(warning), tone: warning > 0 ? 'warning' : undefined },
      { label: 'Critical', value: count(critical), tone: critical > 0 ? 'error' : undefined },
    ],
  };
}

function ingestionSection(data: IngestionData, now: number): Section {
  const status = typeof data.status === 'string' ? data.status : '';
  const failedBatches = numberOf(data.failedBatches) ?? 0;
  const unavailable = numberOf(data.unavailableSources) ?? 0;
  const footnote: string[] = [];
  if (unavailable > 0) {
    footnote.push(
      `${count(unavailable)} log ${unavailable === 1 ? 'source' : 'sources'} unavailable`,
    );
  }
  return {
    id: 'ingestion',
    title: 'Ingestion',
    cards: [
      {
        label: 'Status',
        value: status ? status.charAt(0).toUpperCase() + status.slice(1) : 'Unknown',
        tone: data.running === true ? 'success' : undefined,
      },
      { label: 'Last Record', value: relativeTime(data.lastRecordAt, now) },
      { label: 'Pending Records', value: count(data.pendingRecords) },
      {
        label: 'Failed Batches',
        value: count(failedBatches),
        subtitle: `${count(data.failedRecords)} records`,
        tone: failedBatches > 0 ? 'error' : undefined,
      },
    ],
    footnote: footnote.length > 0 ? footnote : undefined,
  };
}

/** The sections of the health answer that the options switch on. */
function healthSections(answer: GeoMetrikksAnswer, now: number): Section[] {
  const health = answer.health;
  if (!health) {
    return [];
  }
  const on = answer.options.sections;
  const wanted: ['instances' | 'ingestion' | 'crowdsec', string, boolean][] = [
    ['instances', 'Instances', on.instances],
    ['ingestion', 'Ingestion', on.ingestion],
    ['crowdsec', 'CrowdSec', on.crowdsec],
  ];
  const failed = errorOf(health);
  const sections: Section[] = [];
  for (const [id, title, shown] of wanted) {
    if (!shown) {
      continue;
    }
    if (failed !== null) {
      sections.push(noteSection(id, title, failed));
      continue;
    }
    const part = (health as Health)[id] as Part<unknown> | undefined;
    if (!part || part.available !== true || !part.data) {
      sections.push(noteSection(id, title, reasonNote(part?.reason, title)));
    } else if (id === 'instances') {
      sections.push(instancesSection(part.data as InstancesData));
    } else if (id === 'ingestion') {
      sections.push(ingestionSection(part.data as IngestionData, now));
    } else {
      sections.push({
        id,
        title,
        cards: [
          {
            label: 'Active Decisions',
            value: count((part.data as CrowdsecData).activeDecisions),
            subtitle: 'Bans and other decisions',
          },
        ],
      });
    }
  }
  return sections;
}

/** The sections that the options switch on, with the cards of each. */
export function cards(answer: GeoMetrikksAnswer, now: number = Date.now()): Section[] {
  const sections: Section[] = [];
  const on = answer.options.sections;
  const summaryError = errorOf(answer.summary);
  const summary = summaryError === null ? (answer.summary as Summary | null) : null;
  const period = summary?.currentPeriod;
  const changes = summary?.percentChanges ?? null;
  const range = WINDOWS[answer.options.window] ?? '';

  if (summaryError !== null) {
    const failed: [Section['id'], string, boolean][] = [
      ['traffic', 'Traffic Overview', on.traffic],
      ['status', 'HTTP Status Codes', on.status],
      ['performance', 'Performance & Bandwidth', on.performance],
    ];
    for (const [id, title, shown] of failed) {
      if (shown) {
        sections.push(noteSection(id, title, summaryError));
      }
    }
  }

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

  const originError = errorOf(answer.origin);
  if (originError !== null && on.origin) {
    sections.push(noteSection('origin', 'Traffic Origin', originError));
  }
  const origin = originError === null ? (answer.origin as Origin | null) : null;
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

  sections.push(...healthSections(answer, now));
  return sections;
}
