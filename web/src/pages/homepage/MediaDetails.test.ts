import { fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { frames } from '../../lib/frames.svelte';
import type { PlexItem } from '../../lib/plex';
import { router } from '../../lib/route.svelte';
import { session } from '../../lib/session.svelte';
import type { Launch } from '../../lib/types';
import MediaDetails from './MediaDetails.svelte';

const ITEM = {
  title: 'The Film',
  address: 'https://app.plex.tv/desktop#!/server/abc/details?key=%2Flibrary%2Fmetadata%2F815',
  openTab: true,
  tabName: 'plex',
  user: '',
} as unknown as PlexItem;

function withTabs() {
  session.launch = {
    tabs: [
      {
        id: 3,
        name: 'Plex',
        type: 1,
        access_url: 'https://plex.example.com/',
      },
    ],
  } as unknown as Launch;
}

afterEach(() => {
  session.launch = null;
  frames.reset();
  vi.restoreAllMocks();
});

describe('MediaDetails', () => {
  it('opens the item inside the Organizr tab that Tab Name names', async () => {
    withTabs();
    const go = vi.spyOn(router, 'go').mockImplementation(() => undefined);
    const onclose = vi.fn();
    render(MediaDetails, {
      item: ITEM,
      detailsPath: 'homepage/plex/metadata',
      serverName: 'Plex',
      onclose,
    });

    await fireEvent.click(screen.getByRole('button', { name: 'Open in Plex', hidden: true }));

    expect(frames.addresses[3]).toBe(ITEM.address);
    expect(frames.opened).toContain(3);
    expect(go).toHaveBeenCalledWith('#Plex');
    expect(onclose).toHaveBeenCalled();
  });

  it('opens a new window when no framed tab has that name', () => {
    session.launch = { tabs: [] } as unknown as Launch;
    render(MediaDetails, {
      item: ITEM,
      detailsPath: 'homepage/plex/metadata',
      serverName: 'Plex',
      onclose: vi.fn(),
    });

    const link = screen.getByRole('link', { name: 'Open in Plex', hidden: true });
    expect(link).toHaveAttribute('href', ITEM.address);
    expect(link).toHaveAttribute('target', '_blank');
  });
});
