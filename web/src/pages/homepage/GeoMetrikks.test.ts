import { render, screen } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';

import { stubApi } from '../../test-helpers';
import GeoMetrikks from './GeoMetrikks.svelte';

const text = (element: HTMLElement) => element.textContent?.replace(/\s+/g, ' ') ?? '';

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

const options = (titleToggle = true) => ({
  title: 'Visitors',
  titleToggle,
  window: '7d',
  sections: { traffic: true, status: true, performance: true, origin: true },
});

describe('GeoMetrikks', () => {
  it('shows the four sections, the title and the window', async () => {
    stubApi({
      'GET homepage/geometrikks/data': {
        data: {
          options: options(),
          summary: { currentPeriod: PERIOD, percentChanges: { logRecords: 12.3 } },
          origin: {
            totalRequests: 4286,
            top: { asn: 4213, organization: 'Krypt Technologies', hits: 2150 },
            drop: 0,
            hosting: 9,
            other: 4277,
            dropAsnCount: 0,
          },
        },
      },
    });
    render(GeoMetrikks);

    expect(await screen.findByRole('heading', { name: /Visitors/ })).toBeTruthy();
    for (const name of [
      'Traffic Overview',
      'HTTP Status Codes',
      'Performance & Bandwidth',
      'Traffic Origin',
    ]) {
      expect(screen.getByRole('region', { name })).toBeTruthy();
    }
    expect(screen.getAllByText('Last 7 days').length).toBeGreaterThan(0);
    expect(text(screen.getByRole('region', { name: 'HTTP Status Codes' }))).toContain('92.8%');
    const traffic = screen.getByRole('region', { name: 'Traffic Overview' });
    expect(text(traffic)).toContain('▲ 12.3%');
    // A screen reader hears the direction and whether it is better.
    expect(text(traffic)).toContain('Up 12.3 percent, better');
    expect(traffic.querySelector('.sr-only')).not.toBeNull();
  });

  it('shows no title when it is off, and No ASN data for an empty origin', async () => {
    stubApi({
      'GET homepage/geometrikks/data': {
        data: {
          options: options(false),
          summary: null,
          origin: {
            totalRequests: 0,
            top: null,
            drop: null,
            hosting: 0,
            other: 0,
            dropAsnCount: 0,
          },
        },
      },
    });
    render(GeoMetrikks);

    expect(await screen.findByText('No ASN data')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: /Visitors/ })).toBeNull();
    expect(screen.getAllByText('Last 7 days').length).toBeGreaterThan(0);
  });

  it('shows the message of an error answer', async () => {
    stubApi({
      'GET homepage/geometrikks/data': {
        status: 409,
        message: 'GeoMetrikks refused the API key (wrong, revoked or expired)',
      },
    });
    render(GeoMetrikks);
    expect((await screen.findByRole('alert')).textContent).toContain(
      'GeoMetrikks refused the API key (wrong, revoked or expired)',
    );
  });
});
