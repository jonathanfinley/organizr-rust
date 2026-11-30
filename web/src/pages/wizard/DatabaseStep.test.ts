import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';

import { stubApi } from '../../test-helpers';
import DatabaseStep from './DatabaseStep.svelte';

const CODE = 'K7QM-2XWD-9RTB';

function state(engine: 'sqlite' | 'postgresql') {
  return {
    data: { engine, fromEnvironment: false, chosenInWizard: engine === 'postgresql', setUp: false },
  };
}

async function choosePostgres() {
  await fireEvent.click(await screen.findByRole('radio', { name: /PostgreSQL/ }));
  await fireEvent.input(screen.getByLabelText('Host'), { target: { value: 'db' } });
  await fireEvent.input(screen.getByLabelText('Password'), { target: { value: 'pw' } });
  await fireEvent.change(screen.getByLabelText('Encryption'), { target: { value: 'require' } });
}

describe('DatabaseStep', () => {
  it('goes on with SQLite without asking the server for more', async () => {
    const sent = stubApi({ 'GET wizard/database': state('sqlite') });
    const ondone = vi.fn();
    render(DatabaseStep, { setupCode: CODE, ondone });

    await fireEvent.click(await screen.findByRole('button', { name: 'Continue' }));

    expect(ondone).toHaveBeenCalledOnce();
    expect(sent.map((request) => `${request.method} ${request.path}`)).toEqual([
      'GET wizard/database',
    ]);
  });

  it('tests a PostgreSQL database and says why it cannot be used', async () => {
    const sent = stubApi({
      'GET wizard/database': state('sqlite'),
      'POST wizard/database/test': {
        status: 422,
        message: 'PostgreSQL refused the user name or the password',
        data: false,
      },
    });
    render(DatabaseStep, { setupCode: CODE, ondone: vi.fn() });
    await choosePostgres();

    await fireEvent.click(screen.getByRole('button', { name: 'Test connection' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('refused the user name');
    expect(sent.find((request) => request.path === 'wizard/database/test')?.body).toEqual({
      setupCode: CODE,
      host: 'db',
      port: '5432',
      database: 'organizr',
      user: 'organizr',
      password: 'pw',
      encryption: 'require',
    });
  });

  it('saves PostgreSQL, waits for the restart, and goes on', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let restarted = false;
    stubApi({
      'GET wizard/database': () => state(restarted ? 'postgresql' : 'sqlite'),
      'POST wizard/database': () => {
        restarted = true;
        return { data: { restarting: true } };
      },
    });
    const ondone = vi.fn();
    render(DatabaseStep, { setupCode: CODE, ondone });
    await choosePostgres();

    await fireEvent.click(screen.getByRole('button', { name: 'Save and restart' }));
    expect(await screen.findByText(/starts again on PostgreSQL/)).toBeInTheDocument();
    await vi.advanceTimersByTimeAsync(5_000);

    await waitFor(() => expect(ondone).toHaveBeenCalledOnce());
    vi.useRealTimers();
  });

  it('goes back to SQLite when PostgreSQL was chosen before', async () => {
    const sent = stubApi({
      'GET wizard/database': state('postgresql'),
      'DELETE wizard/database': { data: { restarting: true } },
    });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(DatabaseStep, { setupCode: CODE, ondone: vi.fn() });

    await fireEvent.click(await screen.findByRole('button', { name: 'Use SQLite instead' }));

    expect(await screen.findByText(/starts again on SQLite/)).toBeInTheDocument();
    expect(sent.find((request) => request.method === 'DELETE')?.body).toEqual({ setupCode: CODE });
    vi.useRealTimers();
  });
});
