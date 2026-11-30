import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ACTIVITY_KEY, LOCKED_KEY, lockMinutes, startIdleLock } from './idleLock';
import type { Launch } from './types';

function launch(
  lockout: Record<string, unknown>,
  user: Partial<{ groupID: number; locked: number; loggedin: boolean }> = {},
  oAuthLogin = false,
): Launch {
  return {
    user: { username: 'zoe', group: 'Admin', groupID: 0, loggedin: true, locked: 0, ...user },
    settings: { lockout, user: { oAuthLogin } },
  } as unknown as Launch;
}

const ON = { enabled: true, timer: '60', minGroup: '1', maxGroup: '0' };

describe('lockMinutes', () => {
  it('applies to the groups from minGroup down to maxGroup, as PHP', () => {
    expect(lockMinutes(launch(ON, { groupID: 0 }))).toBe(60);
    expect(lockMinutes(launch(ON, { groupID: 1 }))).toBe(60);
    expect(lockMinutes(launch(ON, { groupID: 4 }))).toBeNull();
    expect(lockMinutes(launch({ ...ON, minGroup: '4', maxGroup: '2' }, { groupID: 0 }))).toBeNull();
  });

  it('reads the switch and the numbers also as text', () => {
    expect(lockMinutes(launch({ ...ON, enabled: 'true', timer: 5 }))).toBe(5);
    expect(lockMinutes(launch({ ...ON, enabled: false }))).toBeNull();
    expect(lockMinutes(launch({ ...ON, timer: 'soon' }))).toBeNull();
    // Less than a minute counts as one, as PHP checks once a minute.
    expect(lockMinutes(launch({ ...ON, timer: '0' }))).toBe(1);
  });

  it('leaves out guests, locked accounts and Plex logins', () => {
    expect(lockMinutes(null)).toBeNull();
    expect(lockMinutes(launch(ON, { loggedin: false }))).toBeNull();
    expect(lockMinutes(launch(ON, { locked: 1 }))).toBeNull();
    expect(lockMinutes(launch(ON, {}, true))).toBeNull();
  });
});

describe('startIdleLock', () => {
  let stop: (() => void) | undefined;

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
  });

  afterEach(() => {
    stop?.();
    stop = undefined;
    vi.useRealTimers();
  });

  it('locks after the minutes without activity, and not before', async () => {
    const lock = vi.fn(() => Promise.resolve());
    stop = startIdleLock(2, { lock, lockedElsewhere: vi.fn() });

    await vi.advanceTimersByTimeAsync(105_000);
    expect(lock).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(lock).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(LOCKED_KEY)).not.toBeNull();
  });

  it('starts again with a key, a touch, scrolling, or focus that moves into a frame', async () => {
    const lock = vi.fn(() => Promise.resolve());
    stop = startIdleLock(1, { lock, lockedElsewhere: vi.fn() });
    const frame = document.createElement('iframe');
    document.body.append(frame);

    for (const act of [
      () => document.dispatchEvent(new KeyboardEvent('keydown')),
      () => document.dispatchEvent(new Event('touchstart')),
      () => document.body.dispatchEvent(new Event('scroll')),
      () => {
        frame.focus();
        window.dispatchEvent(new Event('blur'));
      },
    ]) {
      await vi.advanceTimersByTimeAsync(50_000);
      act();
    }
    await vi.advanceTimersByTimeAsync(50_000);
    expect(lock).not.toHaveBeenCalled();
    frame.remove();
  });

  it('shares the last activity with the other tabs of the browser', async () => {
    const lock = vi.fn(() => Promise.resolve());
    stop = startIdleLock(1, { lock, lockedElsewhere: vi.fn() });
    expect(Number(localStorage.getItem(ACTIVITY_KEY))).toBe(Date.now());

    // Another tab saw activity a little later.
    await vi.advanceTimersByTimeAsync(45_000);
    localStorage.setItem(ACTIVITY_KEY, String(Date.now()));
    await vi.advanceTimersByTimeAsync(45_000);
    expect(lock).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(lock).toHaveBeenCalledTimes(1);
  });

  it('shows the lock when another tab locked the account', () => {
    const lockedElsewhere = vi.fn();
    stop = startIdleLock(60, { lock: vi.fn(() => Promise.resolve()), lockedElsewhere });
    window.dispatchEvent(new StorageEvent('storage', { key: LOCKED_KEY, newValue: '1' }));
    window.dispatchEvent(new StorageEvent('storage', { key: 'other', newValue: '1' }));
    expect(lockedElsewhere).toHaveBeenCalledTimes(1);
  });

  it('tries again when the lock fails, and stops when asked', async () => {
    const lock = vi.fn(() => Promise.reject(new Error('offline')));
    const halt = startIdleLock(1, { lock, lockedElsewhere: vi.fn() });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(lock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(15_000);
    expect(lock).toHaveBeenCalledTimes(2);
    halt();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(lock).toHaveBeenCalledTimes(2);
  });
});
