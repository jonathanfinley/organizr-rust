import { afterEach, describe, expect, it } from 'vitest';

import { syncThemeColor } from './themeColor';

afterEach(() => {
  document.querySelector('meta[name="theme-color"]')?.remove();
  document.body.style.backgroundColor = '';
});

describe('syncThemeColor', () => {
  it('gives the page a theme-color of its background, and follows a change', () => {
    document.body.style.backgroundColor = 'rgb(47, 50, 62)';
    syncThemeColor();
    const meta = document.querySelector('meta[name="theme-color"]');
    expect(meta?.getAttribute('content')).toBe('rgb(47, 50, 62)');

    document.body.style.backgroundColor = 'rgb(255, 255, 255)';
    syncThemeColor();
    expect(document.querySelectorAll('meta[name="theme-color"]')).toHaveLength(1);
    expect(meta?.getAttribute('content')).toBe('rgb(255, 255, 255)');
  });

  it('leaves out a background that is see-through', () => {
    syncThemeColor();
    expect(document.querySelector('meta[name="theme-color"]')).toBeNull();
  });
});
