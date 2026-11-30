import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { stubApi } from '../test-helpers';
import Wizard from './Wizard.svelte';

const SQLITE = {
  'GET wizard/database': {
    data: { engine: 'sqlite', fromEnvironment: false, chosenInWizard: false, setUp: false },
  },
};
const CODE_OK = { 'POST wizard/code': { data: true } };
const LAUNCH = {
  'GET launch': {
    data: {
      categories: [],
      tabs: [],
      user: null,
      version: '0.1.0',
      appearance: { title: 'Organizr' },
      plugins: {},
      settings: {
        sso: { plex: { oAuthEnabled: false } },
        homepage: { refresh: {}, options: { healthChecksTags: '' } },
        misc: { unsortedTabs: 'top', uuid: 'made-up-install-id' },
        ping: { auth: '1', adminRefresh: '60000', everyoneRefresh: '600000' },
      },
      status: { status: 'ok' },
    },
  },
};

async function fillIn(fields: Record<string, string>) {
  for (const [label, value] of Object.entries(fields)) {
    await fireEvent.input(screen.getByLabelText(label), { target: { value } });
  }
}

const ACCOUNT = {
  'User name': 'admin',
  'E-mail address': 'admin@example.com',
  Password: 'a long password',
  'Password, once more': 'a long password',
  'Registration password': 'let-me-in',
};

/** Goes through the code, the database (SQLite) and the choice of a new install. */
async function toTheAccount() {
  await fillIn({ 'Set-up code': ' K7QM-2XWD-9RTB ' });
  await fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  await screen.findByText('SQLite (recommended)');
  await fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  await fireEvent.click(await screen.findByRole('button', { name: /New install/ }));
  await screen.findByLabelText('User name');
}

beforeEach(() => {
  sessionStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('Wizard', () => {
  it('asks for the code first and says when it is wrong', async () => {
    stubApi({
      'POST wizard/code': {
        status: 403,
        message: 'Setup code is missing or wrong. The server log shows the code',
        data: false,
      },
    });
    render(Wizard);
    await fillIn({ 'Set-up code': 'AAAA-AAAA-AAAA' });
    await fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Setup code is missing or wrong');
    expect(screen.getByLabelText('Set-up code')).toBeInTheDocument();
  });

  it('sends what the form holds, and a key of 20 characters', async () => {
    const sent = stubApi({ ...SQLITE, ...CODE_OK, ...LAUNCH, 'POST wizard': { data: true } });
    render(Wizard);
    await toTheAccount();
    await fillIn(ACCOUNT);
    await fireEvent.change(screen.getByLabelText('Use'), { target: { value: 'business' } });
    const key = (screen.getByLabelText('API key') as HTMLInputElement).value;

    await fireEvent.click(screen.getByRole('button', { name: 'Set up' }));

    await waitFor(() => expect(sent.map((request) => request.path)).toContain('launch'));
    expect(sent.find((request) => request.path === 'wizard/code')?.body).toEqual({
      // The space around the code is cut off.
      setupCode: 'K7QM-2XWD-9RTB',
    });
    const wizard = sent.find((request) => request.path === 'wizard');
    expect(wizard?.body).toEqual({
      setupCode: 'K7QM-2XWD-9RTB',
      license: 'business',
      username: 'admin',
      email: 'admin@example.com',
      password: 'a long password',
      api: key,
      registrationPassword: 'let-me-in',
    });
    expect(key).toMatch(/^[a-z0-9]{20}$/);
    // The code is no longer kept.
    expect(sessionStorage.getItem('organizr.setupCode')).toBeNull();
  });

  it('makes another key on request', async () => {
    stubApi({ ...SQLITE, ...CODE_OK });
    render(Wizard);
    await toTheAccount();
    const field = screen.getByLabelText('API key') as HTMLInputElement;
    const first = field.value;

    await fireEvent.click(screen.getByRole('button', { name: 'Make another' }));

    expect(field.value).toMatch(/^[a-z0-9]{20}$/);
    expect(field.value).not.toBe(first);
  });

  it('sends nothing when the two passwords differ', async () => {
    const sent = stubApi({ ...SQLITE, ...CODE_OK });
    render(Wizard);
    await toTheAccount();
    await fillIn({ ...ACCOUNT, 'Password, once more': 'another password' });

    await fireEvent.click(screen.getByRole('button', { name: 'Set up' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The two passwords are not the same.',
    );
    expect(sent.map((request) => request.path)).not.toContain('wizard');
  });

  it('shows why the server refused the set-up', async () => {
    stubApi({
      ...SQLITE,
      ...CODE_OK,
      'POST wizard': { status: 500, message: 'The set-up broke', data: false },
    });
    render(Wizard);
    await toTheAccount();
    await fillIn(ACCOUNT);

    await fireEvent.click(screen.getByRole('button', { name: 'Set up' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('The set-up broke');
    expect(screen.getByRole('button', { name: 'Set up' })).toBeEnabled();
  });

  it('goes on at the database after a restart, with the code that this tab kept', async () => {
    sessionStorage.setItem('organizr.setupCode', 'K7QM-2XWD-9RTB');
    stubApi({
      ...CODE_OK,
      'GET wizard/database': {
        data: { engine: 'postgresql', fromEnvironment: false, chosenInWizard: true, setUp: false },
      },
    });
    render(Wizard);

    expect(await screen.findByText(/the database you chose/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Use SQLite instead' })).toBeInTheDocument();
  });

  it('shows the database of the environment, which the wizard cannot change', async () => {
    stubApi({
      ...CODE_OK,
      'GET wizard/database': {
        data: { engine: 'postgresql', fromEnvironment: true, chosenInWizard: false, setUp: false },
      },
    });
    render(Wizard);
    await fillIn({ 'Set-up code': 'K7QM-2XWD-9RTB' });
    await fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    expect(await screen.findByText('PostgreSQL')).toBeInTheDocument();
    expect(screen.getByText('ORGANIZR_DATABASE_URL')).toBeInTheDocument();
    expect(screen.queryByRole('radio')).toBeNull();
  });
});
