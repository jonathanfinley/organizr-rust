import { afterEach, describe, expect, it, vi } from 'vitest';

import { stubApi } from '../test-helpers';
import { isOpenConnection, rememberCode, rememberedCode, waitForEngine } from './wizard';

function place(protocol: string, hostname: string): Location {
  return { protocol, hostname } as Location;
}

afterEach(() => {
  vi.useRealTimers();
});

describe('wizard helpers', () => {
  it('keeps the code in the tab until it is cleared', () => {
    rememberCode('K7QM-2XWD-9RTB');
    expect(rememberedCode()).toBe('K7QM-2XWD-9RTB');
    rememberCode('');
    expect(rememberedCode()).toBe('');
  });

  it('calls plain HTTP from another computer an open connection', () => {
    expect(isOpenConnection(place('http:', '192.168.1.10'))).toBe(true);
    expect(isOpenConnection(place('https:', 'organizr.example.com'))).toBe(false);
    expect(isOpenConnection(place('http:', 'localhost'))).toBe(false);
  });

  it('waits for the engine, and gives up after the limit', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let calls = 0;
    stubApi({
      'GET wizard/database': () => {
        calls += 1;
        return {
          data: {
            engine: calls >= 2 ? 'postgresql' : 'sqlite',
            fromEnvironment: false,
            chosenInWizard: true,
            setUp: false,
          },
        };
      },
    });
    const found = waitForEngine('postgresql', 20_000, 1_000);
    await vi.advanceTimersByTimeAsync(5_000);
    await expect(found).resolves.toBe(true);

    const never = waitForEngine('sqlite', 3_000, 1_000);
    calls = 10;
    await vi.advanceTimersByTimeAsync(6_000);
    await expect(never).resolves.toBe(false);
  });
});
