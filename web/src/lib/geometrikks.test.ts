import { describe, expect, it } from 'vitest';

import { cards, timing, trendSpoken, type GeoMetrikksAnswer, type Section } from './geometrikks';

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
      sections: { traffic: true, status: true, performance: true, origin: true },
    },
    summary: { currentPeriod: PERIOD, percentChanges: null },
    origin: ORIGIN,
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
    const base = answer();
    const partial: GeoMetrikksAnswer = {
      ...base,
      summary: {
        currentPeriod: { ...base.summary?.currentPeriod, totalRequests: 200, timedRequests: 50 },
        percentChanges: base.summary?.percentChanges ?? null,
      },
    };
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
});
