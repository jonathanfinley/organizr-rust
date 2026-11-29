import { render, screen, within } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';

import { stubApi } from '../../test-helpers';
import Pihole from './Pihole.svelte';

/** The entries of the top list `title` in `install`, as their text. */
function entries(install: HTMLElement, title: string): (string | undefined)[] {
  const panel = within(install).getByRole('region', { name: title });
  return within(panel)
    .queryAllByRole('listitem')
    .map((entry) => entry.textContent?.replace(/\s+/g, ' ').trim());
}

const FIRST = {
  sum_queries: 12000,
  sum_blocked: 3000,
  percent_blocked: 25,
  total_clients: 14,
  domains_being_blocked: 120000,
  top_blocked: [
    { domain: 'ads.example.com', count: 50 },
    { domain: 'tracker.example.net', count: 20 },
  ],
  top_clients_blocked: [
    { client: 'laptop.lan', count: 30 },
    { client: '192.0.2.11', count: 12 },
  ],
  top_permitted: [{ domain: 'example.com', count: 400 }],
  top_clients: [
    { client: 'laptop.lan', count: 900 },
    { client: 'phone.lan', count: 500 },
  ],
};
const SECOND = {
  sum_queries: 8000,
  sum_blocked: 1000,
  percent_blocked: 12.5,
  domains_being_blocked: 90000,
  top_blocked: [
    { domain: 'ads.example.com', count: 30 },
    { domain: 'metrics.example.org', count: 25 },
  ],
  top_clients_blocked: [{ client: 'tv.lan', count: 40 }],
  top_permitted: [{ domain: 'example.com', count: 100 }],
  top_clients: [{ client: 'laptop.lan', count: 50 }],
};
const ONE = 'http://192.0.2.5';
const TWO = 'http://192.0.2.6';

describe('Pihole', () => {
  it('shows four tiles and four top lists of each install', async () => {
    stubApi({
      'GET homepage/pihole/stats': {
        data: {
          data: { [ONE]: FIRST, [TWO]: SECOND },
          options: { combine: false, title: true },
        },
      },
    });
    render(Pihole);

    const first = await screen.findByRole('region', { name: `Pi-hole ${ONE}` });
    const text = first.textContent ?? '';
    expect(text).toContain('Total Queries');
    expect(text).toContain('12,000');
    expect(text).toContain('Queries Blocked');
    expect(text).toContain('3,000');
    expect(text).toContain('Percent Blocked');
    expect(text).toContain('25.0%');
    expect(text).toContain('Domains on Blocklist');
    expect(text).toContain('120,000');
    expect(first.querySelectorAll('.org-pihole-card')).toHaveLength(4);
    // The four lists come in this order, in a grid like that of the tiles.
    const titles = within(first)
      .getAllByRole('heading', { level: 4 })
      .map((heading) => heading.textContent);
    expect(titles).toEqual([
      'Top Blocked Domains',
      'Top Clients (Blocked)',
      'Top Permitted Domains',
      'Top Clients (Total)',
    ]);
    expect(entries(first, 'Top Blocked Domains')).toEqual([
      'ads.example.com 50',
      'tracker.example.net 20',
    ]);
    expect(entries(first, 'Top Clients (Blocked)')).toEqual(['laptop.lan 30', '192.0.2.11 12']);
    expect(entries(first, 'Top Permitted Domains')).toEqual(['example.com 400']);
    expect(entries(first, 'Top Clients (Total)')).toEqual(['laptop.lan 900', 'phone.lan 500']);
    expect(screen.getByRole('region', { name: `Pi-hole ${TWO}` }).textContent).toContain('12.5%');
    expect(screen.getByRole('heading', { name: 'Pi-hole' })).toBeTruthy();
  });

  it('lists at most five entries, and says so when Pi-hole sent none', async () => {
    const many = Array.from({ length: 8 }, (_, index) => ({
      domain: `d${index}.example`,
      count: 10 - index,
    }));
    stubApi({
      'GET homepage/pihole/stats': {
        data: {
          data: {
            [ONE]: { ...FIRST, top_blocked: many },
            [TWO]: { ...SECOND, top_blocked: [], top_clients: undefined },
          },
          options: { combine: false, title: true },
        },
      },
    });
    render(Pihole);

    const first = await screen.findByRole('region', { name: `Pi-hole ${ONE}` });
    expect(entries(first, 'Top Blocked Domains')).toHaveLength(5);
    const second = screen.getByRole('region', { name: `Pi-hole ${TWO}` });
    for (const title of ['Top Blocked Domains', 'Top Clients (Total)']) {
      expect(entries(second, title)).toEqual([]);
      expect(within(second).getByRole('region', { name: title }).textContent).toContain(
        'None in the last 24 hours',
      );
    }
  });

  it('adds the installs up when the settings say so, and leaves the title out', async () => {
    stubApi({
      'GET homepage/pihole/stats': {
        data: {
          data: { [ONE]: FIRST, [TWO]: SECOND },
          options: { combine: true, title: false },
        },
      },
    });
    render(Pihole);

    const all = await screen.findByRole('region', { name: 'Pi-hole All installs' });
    const text = all.textContent ?? '';
    expect(text).toContain('20,000');
    expect(text).toContain('4,000');
    // 4000 of 20000 requests.
    expect(text).toContain('20.0%');
    // The largest blocklist stands for all, as installs usually share their lists.
    expect(text).toContain('120,000');
    // The counts of a domain or a client on both installs add up.
    expect(entries(all, 'Top Blocked Domains')).toEqual([
      'ads.example.com 80',
      'metrics.example.org 25',
      'tracker.example.net 20',
    ]);
    expect(entries(all, 'Top Clients (Blocked)')).toEqual([
      'tv.lan 40',
      'laptop.lan 30',
      '192.0.2.11 12',
    ]);
    expect(entries(all, 'Top Permitted Domains')).toEqual(['example.com 500']);
    expect(entries(all, 'Top Clients (Total)')).toEqual(['laptop.lan 950', 'phone.lan 500']);
    expect(screen.queryByRole('heading', { name: 'Pi-hole' })).toBeNull();
  });

  it('shows a dash when Pi-hole sent no blocklist count', async () => {
    const without = { ...FIRST, domains_being_blocked: undefined };
    stubApi({
      'GET homepage/pihole/stats': {
        data: { data: { [ONE]: without }, options: { combine: false, title: true } },
      },
    });
    render(Pihole);

    const first = await screen.findByRole('region', { name: `Pi-hole ${ONE}` });
    expect(first.textContent?.replace(/\s+/g, ' ')).toContain('Domains on Blocklist –');
  });

  it('says so when an install gave no numbers, or no install answered', async () => {
    stubApi({
      'GET homepage/pihole/stats': {
        data: {
          data: { [ONE]: {} },
          options: { combine: false, title: true },
        },
      },
    });
    const { unmount } = render(Pihole);
    expect(await screen.findByText(`${ONE} gave no numbers. Look at its password.`)).toBeTruthy();
    unmount();

    stubApi({
      'GET homepage/pihole/stats': { data: { options: { combine: false, title: true } } },
    });
    render(Pihole);
    expect(await screen.findByText(/Pi-hole gave no answer/)).toBeTruthy();
  });
});
