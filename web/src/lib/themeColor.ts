// The color of the bar of the browser and of the status bar of a phone (PHP Organizr issue
// #1773): the `theme-color` of the page follows the background of the theme in use, so an
// installed Organizr on iOS or Android has no white bar above a dark page.

/** Sets `theme-color` to the background color of the page, as the theme draws it. */
export function syncThemeColor(doc: Document = document): void {
  const color = getComputedStyle(doc.body).backgroundColor;
  if (!color || color === 'transparent' || color === 'rgba(0, 0, 0, 0)') {
    return;
  }
  let meta = doc.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!meta) {
    meta = doc.createElement('meta');
    meta.name = 'theme-color';
    doc.head.append(meta);
  }
  meta.content = color;
}

/** Sets `theme-color` once the styles of the new look apply, at the next frame. */
export function syncThemeColorSoon(doc: Document = document): void {
  requestAnimationFrame(() => syncThemeColor(doc));
}
