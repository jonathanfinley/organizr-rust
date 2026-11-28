import { describe, expect, it } from 'vitest';
import type { Entry, SettingField } from '../../model';
import { isField } from '../../values';
import { NETDATA } from './netdata';

function section(id: string) {
  const found = NETDATA.page.sections.find((candidate) => candidate.id === id);
  if (!found) throw new Error(`no section ${id}`);
  return found;
}

function fields(entries: Entry[]): SettingField[] {
  return entries.filter(isField);
}

describe('the Netdata form', () => {
  it('asks for the token as a secret in the Connection section', () => {
    const token = fields(section('connection').entries).find((f) => f.key === 'netdataToken');
    expect(token?.kind).toBe('secret');
  });

  it('keeps the order of the sections', () => {
    expect(NETDATA.page.sections.map((s) => s.id)).toEqual([
      'enable',
      'connection',
      'chart-1',
      'chart-2',
      'chart-3',
      'chart-4',
      'chart-5',
      'chart-6',
      'chart-7',
      'custom-data',
      'options',
    ]);
  });

  it.each([1, 2, 3, 4, 5, 6, 7])('lists the v3 fields of chart %i in order', (n) => {
    const p = `netdata${n}`;
    const list = fields(section(`chart-${n}`).entries);
    expect(section(`chart-${n}`).title).toBe(`Chart ${n}`);
    expect(list.map((f) => [f.key, f.kind, f.label])).toEqual([
      [`${p}Enabled`, 'switch', 'Enable'],
      [`${p}Title`, 'text', 'Title'],
      [`${p}Data`, 'select', 'Data'],
      [`${p}Context`, 'select-or-type', 'Context'],
      [`${p}Dimensions`, 'text', 'Dimensions'],
      [`${p}Instance`, 'text', 'Mount or interface'],
      [`${p}Chart`, 'select', 'Display'],
      [`${p}ColorMode`, 'select', 'Color'],
      [`${p}Colour`, 'color', 'Fixed color'],
      [`${p}Warning`, 'number', 'Warning'],
      [`${p}Critical`, 'number', 'Critical'],
      [`${p}Max`, 'number', 'Max'],
      [`${p}Size`, 'select', 'Size'],
      [`${p}lg`, 'switch', 'Show on large screens'],
      [`${p}md`, 'switch', 'Show on medium screens'],
      [`${p}sm`, 'switch', 'Show on small screens'],
    ]);
    const by = (suffix: string): SettingField => {
      const found = list.find((f) => f.key === `${p}${suffix}`);
      if (!found) throw new Error(`no field ${suffix}`);
      return found;
    };
    // An empty source, as the registry and PHP store it, shows as itself.
    expect(by('Data').choices?.[0]).toEqual({ label: 'Choose…', value: '' });
    expect(by('Data').choices?.map((c) => c.value)).toEqual([
      '',
      'disk-read',
      'disk-write',
      'cpu',
      'net-in',
      'net-out',
      'ram-used',
      'swap-used',
      'disk-used',
      'disk-avail',
      'context',
      'custom',
    ]);
    expect(
      by('Data')
        .choices?.slice(-2)
        .map((c) => c.label),
    ).toEqual(['Pick from Netdata', 'Custom']);
    expect(by('Context').source).toBe('netdata-contexts');
    expect(by('Dimensions').help).toBe('Leave empty for all, for example used|buffers');
    expect(by('Instance').help).toBe(
      'For disk space a mount point such as /mnt/user (empty = /); for network and disk a name such as eth0 or sda (empty = all)',
    );
    expect(by('Chart').choices).toEqual([
      { label: 'Ring', value: 'easypiechart' },
      { label: 'Gauge', value: 'gauge' },
      { label: 'Number', value: 'number' },
    ]);
    // An empty mode, as PHP imports it, is the fixed color when one is set.
    expect(by('ColorMode').choices).toEqual([
      { label: 'Automatic', value: '' },
      { label: 'By value', value: 'value' },
      { label: 'Fixed', value: 'fixed' },
    ]);
    expect(by('ColorMode').help).toBe(
      'Automatic uses the Fixed color when one is set, and colors by value when none is',
    );
    expect(by('Colour').placeholder).toBe('Empty = colors by value');
    expect(by('Warning').help).toBe('Percent of the ring, default 70');
    expect(by('Critical').help).toBe('Percent of the ring, default 90');
    expect(by('Max').help).toBe(
      "In Netdata's own unit, for example KiB/s or kilobits/s. Leave empty to use the highest value of the last 9 minutes",
    );
    // PHP stores the color as hex without a hash; the server reads it that way.
    expect(by('Colour').bareHex).toBe(true);
  });
});
