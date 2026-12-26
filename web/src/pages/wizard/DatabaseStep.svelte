<script lang="ts">
  // The database step of the set-up wizard (D-211): SQLite, or a PostgreSQL database that
  // the server checks, keeps in its data folder, and restarts on.
  import { onMount } from 'svelte';

  import { api, failureText } from '../../lib/api';
  import { type DatabaseState, databaseState, waitForEngine } from '../../lib/wizard';

  let {
    setupCode,
    ondone,
  }: {
    setupCode: string;
    /** The database is the one the person wants: go on. */
    ondone: () => void;
  } = $props();

  const NAMES = { sqlite: 'SQLite', postgresql: 'PostgreSQL' } as const;

  let current = $state<DatabaseState | null>(null);
  let loading = $state(true);
  let choice = $state<'sqlite' | 'postgresql'>('sqlite');
  let host = $state('');
  let port = $state('5432');
  let database = $state('organizr');
  let user = $state('organizr');
  let password = $state('');
  let encryption = $state<'off' | 'require' | 'verify'>('off');
  let busy = $state(false);
  let error = $state<string | null>(null);
  let tested = $state<string | null>(null);
  let restarting = $state<'postgresql' | 'sqlite' | null>(null);
  let stuck = $state(false);

  async function load() {
    loading = true;
    current = await databaseState();
    if (current) {
      choice = current.engine;
    }
    loading = false;
  }

  onMount(load);

  function form() {
    return { setupCode, host, port, database, user, password, encryption };
  }

  async function test() {
    busy = true;
    error = null;
    tested = null;
    try {
      tested =
        (await api('POST', 'wizard/database/test', form())).message ?? 'PostgreSQL can be used';
    } catch (failure) {
      error = failureText(failure);
    } finally {
      busy = false;
    }
  }

  /** Waits for the server to come back on `engine`, then goes on. */
  async function waitFor(engine: 'postgresql' | 'sqlite') {
    restarting = engine;
    stuck = false;
    if (await waitForEngine(engine)) {
      restarting = null;
      await load();
      if (current?.engine === engine) {
        ondone();
      }
    } else {
      stuck = true;
    }
  }

  async function save() {
    busy = true;
    error = null;
    try {
      await api('POST', 'wizard/database', form());
      busy = false;
      await waitFor('postgresql');
    } catch (failure) {
      error = failureText(failure);
      busy = false;
    }
  }

  async function backToSqlite() {
    busy = true;
    error = null;
    try {
      const answer = await api<{ restarting: boolean }>('DELETE', 'wizard/database', {
        setupCode,
      });
      busy = false;
      if (answer.data.restarting) {
        await waitFor('sqlite');
      } else {
        await load();
        choice = 'sqlite';
      }
    } catch (failure) {
      error = failureText(failure);
      busy = false;
    }
  }

  function goOn(event: SubmitEvent) {
    event.preventDefault();
    if (choice === 'postgresql' && current?.engine !== 'postgresql') {
      void save();
    } else {
      ondone();
    }
  }
</script>

<form class="mx-auto max-w-3xl space-y-6" onsubmit={goOn}>
  <fieldset class="fieldset org-wizard-panel">
    <legend class="org-wizard-heading">The database</legend>
    {#if loading}
      <span class="loading loading-spinner" role="status" aria-label="Loading"></span>
    {:else if restarting}
      <div role="status" class="space-y-2">
        <p>
          <span class="loading loading-spinner loading-sm" aria-hidden="true"></span>
          Organizr starts again on {NAMES[restarting]}…
        </p>
        {#if stuck}
          <p class="whitespace-normal">
            The server did not come back. Your choice is saved: start the Organizr container again,
            then select Try again.
          </p>
          <button type="button" class="btn" onclick={() => restarting && waitFor(restarting)}>
            Try again
          </button>
        {/if}
      </div>
    {:else if !current}
      <p role="alert" class="text-error">The server does not answer. Reload the page.</p>
    {:else if current.fromEnvironment}
      <p>
        The server stores its data in <strong>{NAMES[current.engine]}</strong>. The variable
        <code>ORGANIZR_DATABASE_URL</code> or <code>ORGANIZR_DATABASE_URL_FILE</code> chose it, so the
        wizard cannot change it.
      </p>
    {:else if current.engine === 'postgresql'}
      <p>
        The server stores its data in <strong>PostgreSQL</strong>, the database you chose.
      </p>
      <button type="button" class="btn btn-link px-0" disabled={busy} onclick={backToSqlite}>
        Use SQLite instead
      </button>
    {:else}
      <div class="space-y-3" role="radiogroup" aria-label="Database">
        <label class="flex items-start gap-3">
          <input type="radio" class="radio mt-1" value="sqlite" bind:group={choice} />
          <span>
            <strong>SQLite (recommended)</strong><br />
            <span class="opacity-80">A file in the data folder. Nothing else to run.</span>
          </span>
        </label>
        <label class="flex items-start gap-3">
          <input type="radio" class="radio mt-1" value="postgresql" bind:group={choice} />
          <span>
            <strong>PostgreSQL</strong><br />
            <span class="opacity-80">A database server that you run already.</span>
          </span>
        </label>
      </div>
      {#if choice === 'postgresql'}
        <div class="grid gap-x-4 sm:grid-cols-[1fr_8rem]">
          <div>
            <label class="label" for="pg-host">Host</label>
            <input
              id="pg-host"
              class="input w-full"
              bind:value={host}
              required
              placeholder="postgres"
              autocomplete="off"
            />
          </div>
          <div>
            <label class="label" for="pg-port">Port</label>
            <input id="pg-port" class="input w-full" bind:value={port} inputmode="numeric" />
          </div>
        </div>
        <label class="label" for="pg-database">Database</label>
        <input id="pg-database" class="input w-full" bind:value={database} required />
        <label class="label" for="pg-user">User</label>
        <input id="pg-user" class="input w-full" bind:value={user} required autocomplete="off" />
        <label class="label" for="pg-password">Password</label>
        <input
          id="pg-password"
          class="input w-full"
          type="password"
          bind:value={password}
          autocomplete="off"
        />
        <label class="label" for="pg-encryption">Encryption</label>
        <select id="pg-encryption" class="select w-full" bind:value={encryption}>
          <option value="off">Off (same computer or Docker network)</option>
          <option value="require">Require</option>
          <option value="verify">Verify certificate</option>
        </select>
        <p class="label whitespace-normal">
          The database must exist and be empty. Organizr keeps these details in its data folder,
          readable only by the server, and starts again on PostgreSQL.
        </p>
        <div>
          <button type="button" class="btn" disabled={busy || !host} onclick={test}>
            Test connection
          </button>
        </div>
        {#if tested}
          <p role="status" class="text-success">{tested}</p>
        {/if}
      {/if}
    {/if}
  </fieldset>

  {#if error}
    <div role="alert" class="alert alert-error"><span>{error}</span></div>
  {/if}

  {#if !loading && current && !restarting}
    <button class="btn btn-primary" disabled={busy}>
      {#if busy}<span class="loading loading-spinner loading-sm"></span>{/if}
      {choice === 'postgresql' && current.engine !== 'postgresql' ? 'Save and restart' : 'Continue'}
    </button>
  {/if}
</form>
