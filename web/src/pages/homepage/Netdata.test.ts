import { render, screen } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';

import { at, stubApi } from '../../test-helpers';
import Netdata from './Netdata.svelte';

const SHOWN = { lg: true, md: true, sm: true };

/** A chart of the answer, as the server resolves it. */
function chart(fields: Record<string, unknown>) {
  return {
    title: 'CPU',
    display: 'ring',
    value: 12.54,
    units: '%',
    percent: 12.54,
    max: 100,
    color: '#2ecc71',
    size: 'md',
    ...SHOWN,
    ...fields,
  };
}

/** The answer of the server: each chart gets the number of its slot, from 1 unless given. */
function answer(data: Record<string, unknown>[], extra: Record<string, unknown> = {}) {
  const numbered = data.map((fields, index) => ({ number: index + 1, ...fields }));
  stubApi({ 'GET homepage/netdata/data': { data: { url: '', data: numbered, ...extra } } });
}

describe('Netdata', () => {
  it("draws a ring, a gauge and a number with the server's color", async () => {
    answer([
      chart({ title: 'CPU', value: 34.3, percent: 25, color: '#2ecc71', size: 'lg' }),
      chart({
        title: 'Disk Read',
        display: 'gauge',
        value: 3.6,
        units: 'MiB/s',
        percent: 50,
        max: 7.25,
        color: '#f39c12',
      }),
      chart({ title: 'Load', display: 'number', value: 0.04, units: 'load', color: '#e74c3c' }),
    ]);
    const { container } = render(Netdata);

    const ring = await screen.findByRole('figure', { name: 'CPU: 34.3 %' });
    expect(ring.classList.contains('org-netdata-ring')).toBe(true);
    expect(ring.style.width).toBe('180px');
    const ringArc = ring.querySelector('.org-netdata-arc');
    expect(ringArc?.getAttribute('stroke')).toBe('#2ecc71');
    const circumference = 2 * Math.PI * 45;
    expect(ringArc?.getAttribute('stroke-dasharray')).toBe(
      `${0.25 * circumference} ${circumference}`,
    );
    expect(ring.querySelector('.org-netdata-track')).toBeTruthy();
    expect(ring.querySelector('.org-netdata-title')?.textContent).toBe('CPU');
    expect(ring.querySelector('.org-netdata-value')?.textContent).toBe('34.3');
    expect(ring.querySelector('.org-netdata-units')?.textContent).toBe('%');

    const gauge = screen.getByRole('figure', { name: 'Disk Read: 3.60 MiB/s' });
    expect(gauge.classList.contains('org-netdata-gauge')).toBe(true);
    expect(gauge.style.width).toBe('250px');
    const gaugeArc = gauge.querySelector('.org-netdata-arc');
    expect(gaugeArc?.getAttribute('stroke')).toBe('#f39c12');
    const sweep = (240 / 360) * 2 * Math.PI * 40;
    expect(gaugeArc?.getAttribute('stroke-dasharray')).toBe(`${0.5 * sweep} ${sweep}`);
    expect(gauge.querySelectorAll('.org-netdata-tick')).toHaveLength(11);
    const limits = gauge.querySelector('.org-netdata-limits');
    expect([...(limits?.children ?? [])].map((part) => part.textContent)).toEqual(['0', '7.25']);
    // Flat ends on the track and the arc, so a small value is a sliver and not a dot.
    expect(gauge.querySelector('.org-netdata-track')?.getAttribute('stroke-linecap')).toBe('butt');
    expect(gaugeArc?.getAttribute('stroke-linecap')).toBe('butt');
    expect(gauge.querySelector('.org-netdata-value')?.textContent).toBe('3.60');

    const number = screen.getByRole('figure', { name: 'Load: 0.04 load' });
    expect(number.classList.contains('org-netdata-number')).toBe(true);
    expect(number.querySelector('svg')).toBeNull();
    expect(number.querySelector('.org-netdata-value')?.textContent).toBe('0.04');

    const row = container.querySelector('.org-netdata');
    expect(row?.querySelectorAll('.org-netdata-chart')).toHaveLength(3);
  });

  it('shows at most three significant digits and two decimals', async () => {
    answer([
      chart({ title: 'A', value: 108.5 }),
      chart({ title: 'B', value: 0 }),
      chart({ title: 'C', value: 99.96 }),
      chart({ title: 'D', value: 12345.6 }),
    ]);
    const { container } = render(Netdata);

    await screen.findByRole('figure', { name: 'A: 109 %' });
    const values = [...container.querySelectorAll('.org-netdata-value')].map(
      (value) => value.textContent,
    );
    expect(values).toEqual(['109', '0.00', '100', '12346']);
  });

  it('shows the whole-item error', async () => {
    const text = 'Netdata answered without the v3 API: update Netdata to use this item.';
    answer([], { error: text });
    const { container } = render(Netdata);

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain(text);
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(container.querySelectorAll('figure')).toHaveLength(0);
    expect(screen.queryByText(/Netdata has no chart/)).toBeNull();
  });

  it("shows a chart's reason instead of a number", async () => {
    answer([
      chart({
        title: 'Network In',
        display: 'gauge',
        value: null,
        percent: null,
        max: null,
        error: 'Netdata has no data for net.net',
      }),
    ]);
    const { container } = render(Netdata);

    const failed = await screen.findByRole('figure', {
      name: 'Network In: Netdata has no data for net.net',
    });
    expect(failed.classList.contains('org-netdata-error')).toBe(true);
    expect(failed.textContent).toContain('Network In');
    expect(failed.textContent).toContain('Netdata has no data for net.net');
    expect(container.querySelector('.org-netdata-arc')).toBeNull();
    expect(container.querySelector('.org-netdata-value')).toBeNull();
    expect(failed.textContent).not.toMatch(/\d/);
  });

  it('shows the limits of a gauge without trailing zeros', async () => {
    answer([
      chart({ title: 'CPU', display: 'gauge', value: 0.3, percent: 0.3, max: 100 }),
      chart({ title: 'Disk', display: 'gauge', value: 3, percent: 50, max: 6000 }),
      chart({ title: 'Read', display: 'gauge', value: 1, percent: 17, max: 5.8571 }),
    ]);
    const { container } = render(Netdata);

    const cpu = await screen.findByRole('figure', { name: 'CPU: 0.30 %' });
    // A small value still draws its arc.
    expect(cpu.querySelector('.org-netdata-arc')).toBeTruthy();
    const limits = [...container.querySelectorAll('.org-netdata-limits')].map((row) =>
      [...row.children].map((part) => part.textContent),
    );
    expect(limits).toEqual([
      ['0', '100'],
      ['0', '6000'],
      ['0', '5.86'],
    ]);
  });

  it('shows a dash for a null value', async () => {
    answer([chart({ title: 'Swap', value: null, percent: null })]);
    const { container } = render(Netdata);

    const swap = await screen.findByRole('figure', { name: 'Swap: – %' });
    expect(swap.querySelector('.org-netdata-value')?.textContent).toBe('–');
    // No arc for no number: a round cap of an empty arc would show a dot.
    expect(container.querySelector('.org-netdata-arc')).toBeNull();
  });

  it('hides charts by screen size', async () => {
    answer([
      chart({ title: 'Disk write', display: 'gauge', size: '', lg: true, md: false, sm: false }),
      chart({ title: 'Swap', size: 'sm' }),
    ]);
    const { container } = render(Netdata);

    const disk = await screen.findByRole('figure', { name: 'Disk write: 12.5 %' });
    expect(disk.style.width).toBe('250px');
    // The chart shows on large screens only.
    expect(disk.className).toContain('hidden');
    expect(disk.className).toContain('md:hidden');
    expect(disk.className).toContain('lg:inline-block');
    const swap = at(container.querySelectorAll('figure'), 1);
    expect(swap.style.width).toBe('140px');
    expect(swap.className).toContain('md:inline-block');
  });

  it('names a chart without a title after its slot, not its place', async () => {
    answer([
      chart({ title: '', number: 2 }),
      chart({ title: '', number: 5, value: null, percent: null, error: 'Netdata did not answer' }),
    ]);
    render(Netdata);

    expect(await screen.findByRole('figure', { name: 'Chart 2: 12.5 %' })).toBeTruthy();
    expect(screen.getByRole('figure', { name: 'Chart 5: Netdata did not answer' })).toBeTruthy();
  });

  it('says so when no chart is on', async () => {
    answer([]);
    render(Netdata);

    expect(await screen.findByText(/Netdata has no chart/)).toBeTruthy();
  });
});
