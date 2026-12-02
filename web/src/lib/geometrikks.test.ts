import { describe, expect, it } from 'vitest';

import {
  bytes,
  cards,
  relativeTime,
  timing,
  trendSpoken,
  type GeoMetrikksAnswer,
  type Section,
} from './geometrikks';

const PERIOD = {
  totalRequests: 4271,
  timedRequests: 4271,
  totalGeoEvents: 4271,
  uniqueIps: 21,
  uniqueCountries: 5,
  totalBytesSent: 50032348,
  avgBytesPerRequest: 11714.43409037696,
  status2xx: 3964,
  status3xx: 110,
  status4xx: 197,
  status5xx: 0,
  avgRequestTime: 0.17735167408101007,
  maxRequestTime: 2.211,
  malformedRequests: 1,
};

const ORIGIN = {
  totalRequests: 4286,
  top: { asn: 4213, organization: 'Krypt Technologies', hits: 2150 },
  drop: 0,
  hosting: 9,
  other: 4277,
  dropAsnCount: 0,
};

function answer(over: Partial<GeoMetrikksAnswer> = {}): GeoMetrikksAnswer {
  return {
    options: {
      title: 'GeoMetrikks',
      titleToggle: true,
      window: '24h',
      sections: {
        traffic: true,
        status: true,
        performance: true,
        origin: true,
        instances: false,
        ingestion: false,
        crowdsec: false,
      },
    },
    summary: { currentPeriod: PERIOD, percentChanges: null },
    origin: ORIGIN,
    health: null,
    ...over,
  };
}

const card = (sections: Section[], id: Section['id'], label: string) =>
  sections.find((one) => one.id === id)?.cards.find((one) => one.label === label);

describe('cards', () => {
  it('groups the cards as the Overview of GeoMetrikks does', () => {
    const labels = Object.fromEntries(
      cards(answer()).map((one) => [one.id, one.cards.map((c) => c.label)]),
    );
    expect(labels).toEqual({
      traffic: [
        'Access Log Records',
        'Geo Event Records',
        'Unique Countries',
        'Malformed Requests',
      ],
      status: [
        'Success (2xx)',
        'Redirects (3xx)',
        'Client Errors (4xx)',
        'Server Errors (5xx)',
        'Unique IPs',
      ],
      performance: ['Avg Request Time', 'Max Request Time', 'Total Bandwidth', 'Avg Request Size'],
      origin: ['Spamhaus DROP', 'Hosting Traffic', 'Top Network'],
    });
    expect(card(cards(answer()), 'origin', 'Top Network')?.subtitle).toBe(
      'AS4213 - 2,150 requests',
    );
  });

  it('gives the cards the subtitles of GeoMetrikks', () => {
    const sections = cards(answer());
    expect(card(sections, 'traffic', 'Access Log Records')?.subtitle).toBe('Last 24 hours');
    expect(card(sections, 'traffic', 'Geo Event Records')?.subtitle).toBe('Last 24 hours');
    expect(card(sections, 'traffic', 'Malformed Requests')?.subtitle).toBe('Last 24 hours');
    expect(card(sections, 'traffic', 'Unique Countries')?.subtitle).toBe('Active locations');
    expect(card(sections, 'status', 'Unique IPs')?.subtitle).toBe('Active visitors');
    expect(card(sections, 'performance', 'Avg Request Time')?.subtitle).toBe('Response time');
    expect(card(sections, 'performance', 'Max Request Time')?.subtitle).toBe('Peak latency');
    expect(card(sections, 'performance', 'Total Bandwidth')?.subtitle).toBe('Data transferred');
    expect(card(sections, 'performance', 'Avg Request Size')?.subtitle).toBe('Per request');
    expect(card(sections, 'origin', 'Hosting Traffic')?.subtitle).toMatch(/^of [\d,]+ requests$/);
  });

  it('says how many requests carry a timing when only some do', () => {
    const partial = answer({
      summary: {
        currentPeriod: { ...PERIOD, totalRequests: 200, timedRequests: 50 },
        percentChanges: null,
      },
    });
    const sections = cards(partial);
    expect(card(sections, 'performance', 'Avg Request Time')?.subtitle).toBe(
      'From 25% of requests',
    );
    expect(card(sections, 'performance', 'Max Request Time')?.subtitle).toBe(
      'From 25% of requests',
    );
  });

  it('chooses the unit of a time after rounding, and speaks a trend', () => {
    expect(timing(0.9996, 10)).toBe('1.00 s');
    expect(timing(0.9994, 10)).toBe('999 ms');
    expect(trendSpoken(12.3, true)).toBe('Up 12.3 percent, better');
    expect(trendSpoken(-4, false)).toBe('Down 4.0 percent, worse');
  });

  it('formats the numbers of the owner as GeoMetrikks does', () => {
    const sections = cards(answer());
    expect(sections.map((one) => one.title)).toEqual([
      'Traffic Overview',
      'HTTP Status Codes',
      'Performance & Bandwidth',
      'Traffic Origin',
    ]);
    expect(card(sections, 'traffic', 'Access Log Records')?.value).toBe('4,271');
    expect(card(sections, 'status', 'Success (2xx)')?.value).toBe('92.8%');
    expect(card(sections, 'status', 'Client Errors (4xx)')?.subtitle).toBe('4.6% of requests');
    expect(card(sections, 'performance', 'Avg Request Time')?.value).toBe('177 ms');
    expect(card(sections, 'performance', 'Max Request Time')?.value).toBe('2.21 s');
    expect(card(sections, 'performance', 'Total Bandwidth')?.value).toBe('47.7 MB');
    expect(card(sections, 'performance', 'Avg Request Size')?.value).toBe('11.4 KB');
    expect(card(sections, 'origin', 'Hosting Traffic')?.value).toBe('0.2%');
    expect(card(sections, 'origin', 'Spamhaus DROP')?.value).toBe('0.0%');
    expect(card(sections, 'origin', 'Top Network')?.value).toBe('Krypt Technologies');
  });

  it('shows a trend only for a change that is a number, good or bad by its rule', () => {
    expect(
      cards(answer())
        .flatMap((one) => one.cards)
        .filter((one) => one.change),
    ).toEqual([]);

    const sections = cards(
      answer({
        summary: {
          currentPeriod: PERIOD,
          percentChanges: {
            logRecords: 12.3,
            avgRequestTime: 4,
            malformedRate: -2,
            bytesSent: null,
          },
        },
      }),
    );
    expect(card(sections, 'traffic', 'Access Log Records')?.change).toEqual({
      percent: 12.3,
      good: true,
    });
    expect(card(sections, 'performance', 'Avg Request Time')?.change?.good).toBe(false);
    expect(card(sections, 'traffic', 'Malformed Requests')?.change?.good).toBe(true);
    expect(card(sections, 'performance', 'Total Bandwidth')?.change).toBeUndefined();
  });

  it('says N/A for the timings when no request was timed, and has no NaN', () => {
    const sections = cards(
      answer({
        summary: {
          currentPeriod: { ...PERIOD, timedRequests: 0, avgRequestTime: 0, maxRequestTime: 0 },
          percentChanges: null,
        },
      }),
    );
    expect(card(sections, 'performance', 'Avg Request Time')?.value).toBe('N/A');
    expect(card(sections, 'performance', 'Max Request Time')?.value).toBe('N/A');
    expect(JSON.stringify(sections)).not.toContain('NaN');
  });

  it('says No ASN data for categories that are all zero, and hides DROP when it is null', () => {
    const empty = cards(
      answer({ origin: { ...ORIGIN, totalRequests: 0, top: null, hosting: 0, other: 0 } }),
    );
    const origin = empty.find((one) => one.id === 'origin');
    expect(origin?.note).toBe('No ASN data');
    expect(origin?.cards).toEqual([]);

    const nodrop = cards(answer({ origin: { ...ORIGIN, drop: null } }));
    expect(card(nodrop, 'origin', 'Spamhaus DROP')).toBeUndefined();
    expect(card(nodrop, 'origin', 'Hosting Traffic')?.value).toBe('0.2%');
  });

  it('leaves out a section that is off, and all when there is no data', () => {
    const base = answer();
    const off = cards({
      ...base,
      options: {
        ...base.options,
        sections: { ...base.options.sections, status: false, origin: false },
      },
    });
    expect(off.map((one) => one.id)).toEqual(['traffic', 'performance']);
    expect(cards(answer({ summary: null, origin: null }))).toEqual([]);
  });

  it('leaves out the new sections when the answer has no health', () => {
    const base = answer();
    const all = cards({
      ...base,
      options: {
        ...base.options,
        sections: { ...base.options.sections, instances: true, ingestion: true, crowdsec: true },
      },
    });
    expect(all.map((one) => one.id)).toEqual(['traffic', 'status', 'performance', 'origin']);
  });
});

const NOW = Date.parse('2026-12-02T12:00:00Z');

const ok = (data: object) => ({ available: true, reason: null, data });

const HEALTH = {
  instances: ok({
    total: 1,
    checkingIn: 1,
    warning: 0,
    critical: 0,
    items: [{ instanceName: 'head', status: 'ok', checkingIn: true }],
  }),
  ingestion: ok({
    running: true,
    status: 'running',
    pendingRecords: 14,
    lastRecordAt: '2026-12-02T11:36:52.393532+00:00',
    failedBatches: 0,
    failedRecords: 0,
    unavailableSources: 0,
  }),
  crowdsec: { available: false, reason: 'disabled', data: null },
};

function withHealth(health: GeoMetrikksAnswer['health']): GeoMetrikksAnswer {
  const base = answer();
  return {
    ...base,
    options: {
      ...base.options,
      sections: { ...base.options.sections, instances: true, ingestion: true, crowdsec: true },
    },
    health,
  };
}

describe('the health sections', () => {
  it('shows the three sections of the owner after the old four', () => {
    const sections = cards(withHealth(HEALTH), NOW);
    expect(sections.map((one) => one.title)).toEqual([
      'Traffic Overview',
      'HTTP Status Codes',
      'Performance & Bandwidth',
      'Traffic Origin',
      'Instances',
      'Ingestion',
      'CrowdSec',
    ]);
    expect(sections.find((one) => one.id === 'instances')?.cards.map((c) => c.label)).toEqual([
      'Checking In',
      'Warnings',
      'Critical',
    ]);
    expect(sections.find((one) => one.id === 'ingestion')?.cards.map((c) => c.label)).toEqual([
      'Status',
      'Last Record',
      'Pending Records',
      'Failed Batches',
    ]);
    expect(card(sections, 'instances', 'Checking In')).toMatchObject({
      value: '1 of 1',
      subtitle: 'All checking in',
      tone: 'success',
    });
    expect(card(sections, 'instances', 'Warnings')?.tone).toBeUndefined();
    expect(card(sections, 'instances', 'Critical')?.tone).toBeUndefined();
    expect(card(sections, 'ingestion', 'Status')).toMatchObject({
      value: 'Running',
      tone: 'success',
    });
    expect(card(sections, 'ingestion', 'Last Record')?.value).toBe('23 min ago');
    expect(card(sections, 'ingestion', 'Pending Records')?.value).toBe('14');
    expect(card(sections, 'ingestion', 'Failed Batches')).toMatchObject({
      value: '0',
      subtitle: '0 records',
    });
    expect(card(sections, 'ingestion', 'Failed Batches')?.tone).toBeUndefined();
    expect(sections.find((one) => one.id === 'ingestion')?.footnote).toBeUndefined();
    const crowdsec = sections.find((one) => one.id === 'crowdsec');
    expect(crowdsec?.note).toBe('CrowdSec is turned off in GeoMetrikks');
    expect(crowdsec?.cards).toEqual([]);
  });

  it('names instances that do not check in and tones the counts', () => {
    const health = {
      ...HEALTH,
      instances: ok({
        total: 3,
        checkingIn: 1,
        warning: 1,
        critical: 2,
        items: [
          { instanceName: 'head', status: 'ok', checkingIn: true },
          { instanceName: 'edge', status: 'warning', checkingIn: false },
          { instanceName: 'far', status: 'critical', checkingIn: false },
        ],
      }),
    };
    const sections = cards(withHealth(health), NOW);
    expect(card(sections, 'instances', 'Checking In')).toMatchObject({
      value: '1 of 3',
      subtitle: 'edge, far',
      tone: 'warning',
    });
    expect(card(sections, 'instances', 'Warnings')?.tone).toBe('warning');
    expect(card(sections, 'instances', 'Critical')?.tone).toBe('error');
  });

  it('says there are no instances when GeoMetrikks has none', () => {
    const health = {
      ...HEALTH,
      instances: ok({ total: 0, checkingIn: 0, warning: 0, critical: 0, items: [] }),
    };
    const checking = card(cards(withHealth(health), NOW), 'instances', 'Checking In');
    expect(checking?.value).toBe('0 of 0');
    expect(checking?.subtitle).toBe('No instances');
    expect(checking?.tone).toBeUndefined();
  });

  it('shows ingestion failures, a footnote for sources, and CrowdSec decisions', () => {
    const health = {
      instances: HEALTH.instances,
      ingestion: ok({
        running: false,
        status: 'stopped',
        pendingRecords: 0,
        lastRecordAt: null,
        failedBatches: 2,
        failedRecords: 1500,
        unavailableSources: 1,
      }),
      crowdsec: ok({ activeDecisions: 42 }),
    };
    const sections = cards(withHealth(health), NOW);
    expect(card(sections, 'ingestion', 'Status')?.value).toBe('Stopped');
    expect(card(sections, 'ingestion', 'Status')?.tone).toBeUndefined();
    expect(card(sections, 'ingestion', 'Last Record')?.value).toBe('No records yet');
    expect(card(sections, 'ingestion', 'Failed Batches')).toMatchObject({
      value: '2',
      subtitle: '1,500 records',
      tone: 'error',
    });
    expect(sections.find((one) => one.id === 'ingestion')?.footnote).toEqual([
      '1 log source unavailable',
    ]);
    expect(card(sections, 'crowdsec', 'Active Decisions')).toMatchObject({
      value: '42',
      subtitle: 'Bans and other decisions',
    });
  });

  it('gives each failed part its own note, tolerant of odd reasons', () => {
    const note = (reason: unknown) => {
      const failed = { available: false, reason, data: null } as never;
      const health = { ...HEALTH, instances: failed };
      return cards(withHealth(health), NOW).find((one) => one.id === 'instances')?.note;
    };
    expect(note('disabled')).toBe('Instances is turned off in GeoMetrikks');
    expect(note('not_running')).toBe('Log ingestion is not running in this GeoMetrikks process');
    expect(note('not_started')).toBe('CrowdSec has not started yet');
    expect(note('services_inactive')).toBe('GeoMetrikks cannot reach its database');
    expect(note('database_unavailable')).toBe('GeoMetrikks cannot reach its database');
    expect(note('crowdsec_unreachable')).toBe('GeoMetrikks cannot reach CrowdSec');
    expect(note('crowdsec_timeout')).toBe('GeoMetrikks cannot reach CrowdSec');
    expect(note('crowdsec_credentials_rejected')).toBe("CrowdSec refused GeoMetrikks' credentials");
    expect(note('invalid_response')).toBe('CrowdSec gave an answer GeoMetrikks cannot read');
    expect(note('something_new')).toBe('Not available');
    expect(note(null)).toBe('Not available');
    expect(note(42)).toBe('Not available');
    expect(note({})).toBe('Not available');
  });

  it('shows a health error as a note in each section that is on', () => {
    const sections = cards(withHealth({ error: 'Needs GeoMetrikks 0.24 or later' }), NOW);
    const notes = sections.filter((one) => one.note);
    expect(notes.map((one) => one.id)).toEqual(['instances', 'ingestion', 'crowdsec']);
    expect(notes.every((one) => one.note === 'Needs GeoMetrikks 0.24 or later')).toBe(true);
    expect(sections).toHaveLength(7);
  });

  it('shows a summary error in the three traffic sections and keeps Origin', () => {
    const sections = cards(answer({ summary: { error: 'GeoMetrikks cannot reach it' } }), NOW);
    expect(sections.map((one) => [one.id, one.note ?? null])).toEqual([
      ['traffic', 'GeoMetrikks cannot reach it'],
      ['status', 'GeoMetrikks cannot reach it'],
      ['performance', 'GeoMetrikks cannot reach it'],
      ['origin', null],
    ]);
    expect(sections[3]?.cards.length).toBeGreaterThan(0);
  });

  it('shows an origin error as the note of Traffic Origin', () => {
    const sections = cards(answer({ origin: { error: 'bad' } }), NOW);
    expect(sections.find((one) => one.id === 'origin')?.note).toBe('bad');
    expect(card(sections, 'traffic', 'Access Log Records')?.value).toBe('4,271');
  });
});

describe('formatting', () => {
  it('writes small sizes as whole bytes and small times in microseconds', () => {
    expect(bytes(512)).toBe('512 B');
    expect(bytes(0)).toBe('0 B');
    expect(bytes(1023.4)).toBe('1023 B');
    expect(bytes(1024)).toBe('1.0 KB');
    expect(bytes(1023.6)).toBe('1.0 KB');
    expect(bytes(1024 * 1023.97)).toBe('1.0 MB');
    expect(timing(0.00085, 5)).toBe('850 µs');
    expect(timing(0.001, 5)).toBe('1 ms');
    expect(timing(0.0009996, 5)).toBe('1 ms');
  });

  it('says how long ago a time is', () => {
    const ago = (seconds: number) =>
      relativeTime(new Date(NOW - seconds * 1000).toISOString(), NOW);
    expect(ago(12)).toBe('12 s ago');
    expect(ago(59)).toBe('59 s ago');
    expect(ago(60)).toBe('1 min ago');
    expect(ago(5 * 60)).toBe('5 min ago');
    expect(ago(3600)).toBe('1 h ago');
    expect(ago(3 * 3600)).toBe('3 h ago');
    expect(ago(47 * 3600)).toBe('47 h ago');
    expect(ago(48 * 3600)).toBe('2 d ago');
    expect(ago(-30)).toBe('0 s ago');
    expect(relativeTime(null, NOW)).toBe('No records yet');
    expect(relativeTime('not a date', NOW)).toBe('No records yet');
  });
});
