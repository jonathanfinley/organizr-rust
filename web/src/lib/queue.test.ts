import { describe, expect, it } from 'vitest';

import { isDownloader, percentOfShare, sizeText, speedText, wholePercent } from './queue';

describe('sizeText', () => {
  it('writes bytes in steps of 1024, as PHP does without its second argument', () => {
    expect(sizeText(512)).toBe('512 B');
    expect(sizeText(1536)).toBe('1.5 KiB');
    expect(sizeText(5 * 1024 ** 3)).toBe('5.0 GiB');
  });

  it('writes bytes in steps of 1000 when asked', () => {
    expect(sizeText(999, true)).toBe('999 B');
    expect(sizeText(1_500_000, true)).toBe('1.5 MB');
    expect(sizeText('2000000000', true)).toBe('2.0 GB');
  });

  it('writes nothing for no number, and a question mark for -1', () => {
    expect(sizeText(undefined)).toBe('');
    expect(sizeText('')).toBe('');
    expect(sizeText('many')).toBe('');
    expect(sizeText(-1)).toBe('?');
  });
});

describe('speedText', () => {
  it('writes bytes a second, and 0 B/s for no value', () => {
    expect(speedText(2_400_000, true)).toBe('2.4 MB/s');
    expect(speedText('')).toBe('0 B/s');
    expect(speedText(undefined)).toBe('0 B/s');
    expect(speedText(-1)).toBe('?');
  });
});

describe('percents', () => {
  it('rounds a share down to a whole percent between 0 and 100', () => {
    expect(percentOfShare(0.999)).toBe(99);
    expect(percentOfShare(1.2)).toBe(100);
    expect(percentOfShare(-1)).toBe(0);
    expect(percentOfShare(undefined)).toBe(0);
  });

  it('reads a percent, also as text', () => {
    expect(wholePercent('45.3%')).toBe(45);
    expect(wholePercent(100)).toBe(100);
    expect(wholePercent(null)).toBe(0);
  });
});

describe('isDownloader', () => {
  it('knows the downloaders and nothing else', () => {
    expect(isDownloader('sabnzbd')).toBe(true);
    expect(isDownloader('radarrqueue')).toBe(true);
    expect(isDownloader('toString')).toBe(false);
    expect(isDownloader('pihole')).toBe(false);
  });
});
