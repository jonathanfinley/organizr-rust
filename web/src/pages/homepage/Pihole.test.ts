import { render, screen, within } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';

import { stubApi } from '../../test-helpers';
import Pihole from './Pihole.svelte';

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
};
const ONE = 'http://192.0.2.5';
const TWO = 'http://192.0.2.6';

describe('Pihole', () => {
  it('shows four tiles and the most blocked domains of each install', async () => {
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
    const top = within(first).getAllByRole('listitem');
    expect(top.map((entry) => entry.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
      'ads.example.com 50',
      'tracker.example.net 20',
    ]);
    expect(screen.getByRole('region', { name: `Pi-hole ${TWO}` }).textContent).toContain('12.5%');
    expect(screen.getByRole('heading', { name: 'Pi-hole' })).toBeTruthy();
  });

  it('lists at most five domains, and none when Pi-hole sent none', async () => {
    const many = Array.from({ length: 8 }, (_, index) => ({
      domain: `d${index}.example`,
      count: 10 - index,
    }));
    stubApi({
      'GET homepage/pihole/stats': {
        data: {
          data: { [ONE]: { ...FIRST, top_blocked: many }, [TWO]: { ...SECOND, top_blocked: [] } },
          options: { combine: false, title: true },
        },
      },
    });
    render(Pihole);

    const first = await screen.findByRole('region', { name: `Pi-hole ${ONE}` });
    expect(within(first).getAllByRole('listitem')).toHaveLength(5);
    const second = screen.getByRole('region', { name: `Pi-hole ${TWO}` });
    expect(within(second).queryByRole('list')).toBeNull();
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
    // The counts of a domain on both installs add up.
    const top = within(all).getAllByRole('listitem');
    expect(top.map((entry) => entry.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
      'ads.example.com 80',
      'metrics.example.org 25',
      'tracker.example.net 20',
    ]);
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
