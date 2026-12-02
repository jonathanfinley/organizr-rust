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
  sections: {
    traffic: true,
    status: true,
    performance: true,
    origin: true,
    instances: false,
    ingestion: false,
    crowdsec: false,
  },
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

  it('shows the health sections of the owner and the CrowdSec note', async () => {
    stubApi({
      'GET homepage/geometrikks/data': {
        data: {
          options: {
            ...options(),
            sections: {
              traffic: false,
              status: false,
              performance: false,
              origin: false,
              instances: true,
              ingestion: true,
              crowdsec: true,
            },
          },
          summary: null,
          origin: null,
          health: {
            instances: {
              available: true,
              reason: null,
              data: {
                total: 1,
                checkingIn: 1,
                warning: 0,
                critical: 0,
                items: [{ instanceName: 'head', status: 'ok', checkingIn: true }],
              },
            },
            ingestion: {
              available: true,
              reason: null,
              data: {
                running: true,
                status: 'running',
                pendingRecords: 14,
                lastRecordAt: new Date(Date.now() - 5 * 60_000).toISOString(),
                failedBatches: 0,
                failedRecords: 0,
                missingFiles: 2,
                unavailableSources: 0,
              },
            },
            crowdsec: { available: false, reason: 'disabled', data: null },
          },
        },
      },
    });
    render(GeoMetrikks);

    const instances = await screen.findByRole('region', { name: 'Instances' });
    expect(text(instances)).toContain('1 of 1');
    expect(text(instances)).toContain('All checking in');
    const ingestion = screen.getByRole('region', { name: 'Ingestion' });
    expect(text(ingestion)).toContain('Running');
    expect(text(ingestion)).toContain('5 min ago');
    expect(text(ingestion)).toContain('2 log files missing');
    expect(text(screen.getByRole('region', { name: 'CrowdSec' }))).toContain(
      'CrowdSec is turned off in GeoMetrikks',
    );
  });

  it('shows notes for a failed summary and keeps Traffic Origin', async () => {
    stubApi({
      'GET homepage/geometrikks/data': {
        data: {
          options: options(),
          summary: { error: 'GeoMetrikks cannot reach it' },
          origin: {
            totalRequests: 4286,
            top: { asn: 4213, organization: 'Krypt Technologies', hits: 2150 },
            drop: 0,
            hosting: 9,
            other: 4277,
            dropAsnCount: 0,
          },
          health: null,
        },
      },
    });
    render(GeoMetrikks);

    const traffic = await screen.findByRole('region', { name: 'Traffic Overview' });
    expect(text(traffic)).toContain('GeoMetrikks cannot reach it');
    expect(text(screen.getByRole('region', { name: 'HTTP Status Codes' }))).toContain(
      'GeoMetrikks cannot reach it',
    );
    expect(text(screen.getByRole('region', { name: 'Traffic Origin' }))).toContain(
      'Krypt Technologies',
    );
  });

  it('shows the message of an error answer', async () => {
    stubApi({
      'GET homepage/geometrikks/data': {
        status: 409,
        message: 'GeoMetrikks refused the API key (wrong or revoked)',
      },
    });
    render(GeoMetrikks);
    expect((await screen.findByRole('alert')).textContent).toContain(
      'GeoMetrikks refused the API key (wrong or revoked)',
    );
  });
});
