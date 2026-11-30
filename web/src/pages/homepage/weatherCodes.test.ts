import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { aqiCategory, describe as describeCode, pollenLevel, toneOf } from './weatherCodes';

// Vitest empties imported style sheets, so the icon font's rules come from the disk.
const css = readFileSync(resolve(process.cwd(), 'src/icons/weathericon.css'), 'utf8');

const CODES = [
  0, 1, 2, 3, 45, 48, 51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 71, 73, 75, 77, 80, 81, 82, 85, 86,
  95, 96, 99,
];

describe('describe', () => {
  it('names the codes', () => {
    expect(describeCode(3, true).text).toBe('Overcast');
    expect(describeCode(3, true).icon).toBe('wi-cloudy');
    expect(describeCode(3, false).icon).toBe('wi-cloudy');
    expect(describeCode(99, true).text).toBe('Thunderstorm with heavy hail');
    expect(describeCode(1234, true)).toEqual({ text: 'Unknown', icon: 'wi-na', tone: 'none' });
  });

  it('uses a night icon at night', () => {
    expect(describeCode(0, false).icon).toMatch(/^wi-night-/);
    expect(describeCode(0, true).icon).toMatch(/^wi-day-/);
  });

  it('only returns icons that the font has', () => {
    for (const code of [...CODES, -1]) {
      for (const isDay of [true, false]) {
        const { icon } = describeCode(code, isDay);
        expect(css, `${code} ${isDay} ${icon}`).toContain(`.${icon}::before`);
      }
    }
  });
});

describe('aqiCategory', () => {
  it('uses the bounds of each scale', () => {
    expect(aqiCategory('us', 101)).toEqual({ name: 'Unhealthy for Sensitive Groups', level: 3 });
    expect(aqiCategory('us', 50).name).toBe('Good');
    expect(aqiCategory('us', 301).name).toBe('Hazardous');
    expect(aqiCategory('european', 29)).toEqual({ name: 'Fair', level: 2 });
    expect(aqiCategory('european', 101).name).toBe('Extremely Poor');
  });
});

describe('pollenLevel', () => {
  it('has four levels', () => {
    expect(pollenLevel(0)).toBe('None');
    expect(pollenLevel(5)).toBe('Low');
    expect(pollenLevel(12)).toBe('Moderate');
    expect(pollenLevel(50)).toBe('High');
  });
});

describe('toneOf', () => {
  it('colors each icon by what it shows most', () => {
    expect(describeCode(0, true).tone).toBe('sun');
    expect(describeCode(2, true).tone).toBe('sun');
    expect(describeCode(0, false).tone).toBe('moon');
    expect(describeCode(2, false).tone).toBe('moon');
    expect(describeCode(3, true).tone).toBe('cloud');
    expect(describeCode(45, true).tone).toBe('fog');
    expect(describeCode(53, false).tone).toBe('rain');
    expect(describeCode(63, true).tone).toBe('rain');
    expect(describeCode(81, true).tone).toBe('rain');
    expect(describeCode(57, true).tone).toBe('sleet');
    expect(describeCode(67, true).tone).toBe('sleet');
    expect(describeCode(73, false).tone).toBe('snow');
    expect(describeCode(77, true).tone).toBe('snow');
    expect(describeCode(82, true).tone).toBe('storm');
    expect(describeCode(95, false).tone).toBe('storm');
    expect(describeCode(42, true).tone).toBe('none');
    expect(toneOf('wi-na')).toBe('none');
  });

  it('gives every weather code a color', () => {
    for (const code of CODES) {
      for (const isDay of [true, false]) {
        expect(describeCode(code, isDay).tone, `${code} ${isDay}`).not.toBe('none');
      }
    }
  });
});
