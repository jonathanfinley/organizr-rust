// The Inactivity Lock of PHP Organizr (Settings › System Settings › Login & Security,
// Lockout and sessions): after the set minutes without activity, the account locks, and
// the interface shows the lock screen.
//
// As PHP: the switch `lockoutSystem`, the minutes `lockoutTimeout`, and only for the groups
// from `lockoutMinAuth` down to `lockoutMaxAuth` (by default the Co-Admins and the Admins).
// A person who logged in with Plex is never locked, since they may have no password here.
//
// Where this differs from PHP (D-209): PHP counts only mouse moves and key presses on its
// own page, in each browser tab apart. Here a touch, a click, the wheel and scrolling count
// too, and so does moving into a tab of an iframe, coming back to the window, or showing
// the page again. The browser tabs of Organizr share the time of the last activity, so an
// idle tab no longer locks the account while the person works in another one.

import type { Launch } from './types';

/** Where the browser tabs of Organizr keep the time of the last activity. */
export const ACTIVITY_KEY = 'organizr.lastActivity';
/** What a tab writes when it locked the account, so the other tabs show the lock too. */
export const LOCKED_KEY = 'organizr.lockedAt';

/** How often the time without activity is checked. */
const CHECK_EVERY = 15_000;
/** The shortest time between two writes of the last activity to the storage. */
const WRITE_EVERY = 5_000;

const ACTIVITY_EVENTS = [
  'mousemove',
  'mousedown',
  'pointerdown',
  'keydown',
  'wheel',
  'touchstart',
  'scroll',
] as const;

function isOn(value: unknown): boolean {
  return value === true || value === 'true' || value === 1 || value === '1';
}

function numberOf(value: unknown): number | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

/**
 * The minutes after which this person's account locks, or `null` when the Inactivity Lock
 * does not apply to them. As PHP: a group number from `maxGroup` up to `minGroup`. Less
 * than one minute counts as one, as PHP's check runs once a minute.
 */
export function lockMinutes(launch: Launch | null): number | null {
  const user = launch?.user;
  const lockout = launch?.settings.lockout;
  if (!user?.loggedin || user.locked === 1 || !isOn(lockout?.enabled)) {
    return null;
  }
  if (launch?.settings.user?.oAuthLogin === true) {
    return null;
  }
  const minutes = numberOf(lockout?.timer);
  const highest = numberOf(lockout?.minGroup);
  const lowest = numberOf(lockout?.maxGroup);
  if (minutes === null || highest === null || lowest === null) {
    return null;
  }
  if (user.groupID > highest || user.groupID < lowest) {
    return null;
  }
  return Math.max(1, minutes);
}

export interface IdleLockOptions {
  /** Locks the account. */
  lock: () => Promise<void>;
  /** Another tab locked the account: show the lock screen here too. */
  lockedElsewhere: () => void;
}

function read(key: string): number {
  try {
    return Number(localStorage.getItem(key)) || 0;
  } catch {
    return 0;
  }
}

function write(key: string, value: number): void {
  try {
    localStorage.setItem(key, String(value));
  } catch {
    // Without storage each tab counts on its own, as in PHP.
  }
}

/** Starts the timer for `minutes`. The answer stops it. */
export function startIdleLock(minutes: number, options: IdleLockOptions): () => void {
  const limit = minutes * 60_000;
  let last = Date.now();
  let written = 0;
  let locking = false;

  function mark() {
    last = Date.now();
    if (last - written >= WRITE_EVERY) {
      written = last;
      write(ACTIVITY_KEY, last);
    }
  }

  function check() {
    if (locking) {
      return;
    }
    const latest = Math.max(last, read(ACTIVITY_KEY));
    if (Date.now() - latest < limit) {
      return;
    }
    locking = true;
    write(LOCKED_KEY, Date.now());
    // Once locked, the lock screen takes over and this timer is stopped; until then it
    // does not lock again.
    options.lock().then(
      () => undefined,
      () => {
        // The next check tries again.
        locking = false;
      },
    );
  }

  // Focus that moves into a frame: the person works in a tab of an iframe.
  function blurred() {
    if (document.activeElement?.tagName === 'IFRAME') {
      mark();
    }
  }

  function shown() {
    if (!document.hidden) {
      mark();
    }
  }

  function stored(event: StorageEvent) {
    if (event.key === LOCKED_KEY && event.newValue) {
      options.lockedElsewhere();
    }
  }

  mark();
  const listen = { capture: true, passive: true };
  for (const name of ACTIVITY_EVENTS) {
    document.addEventListener(name, mark, listen);
  }
  window.addEventListener('focus', mark);
  window.addEventListener('blur', blurred);
  window.addEventListener('storage', stored);
  document.addEventListener('visibilitychange', shown);
  const timer = setInterval(check, CHECK_EVERY);

  return () => {
    clearInterval(timer);
    for (const name of ACTIVITY_EVENTS) {
      document.removeEventListener(name, mark, listen);
    }
    window.removeEventListener('focus', mark);
    window.removeEventListener('blur', blurred);
    window.removeEventListener('storage', stored);
    document.removeEventListener('visibilitychange', shown);
  };
}
