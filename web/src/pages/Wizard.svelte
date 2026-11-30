<script lang="ts">
  // The set-up wizard: what a new install shows first. It asks for the set-up code, lets
  // the person choose the database, and then either makes the first Admin account or
  // moves an install of PHP Organizr from its backup (D-211).
  import { onMount } from 'svelte';

  import { api, failureText } from '../lib/api';
  import { randomKey } from '../lib/random';
  import { session } from '../lib/session.svelte';
  import { rememberCode, rememberedCode } from '../lib/wizard';
  import DatabaseStep from './wizard/DatabaseStep.svelte';
  import ImportStep from './wizard/ImportStep.svelte';

  type Step = 'code' | 'database' | 'path' | 'account' | 'import';

  const STEPS: { step: Step; name: string }[] = [
    { step: 'code', name: 'Set-up code' },
    { step: 'database', name: 'Database' },
    { step: 'path', name: 'Install Type' },
    { step: 'account', name: 'Admin Info' },
  ];

  let step = $state<Step>('code');
  let setupCode = $state('');
  let license = $state('personal');
  let username = $state('');
  let email = $state('');
  let password = $state('');
  let passwordAgain = $state('');
  let registrationPassword = $state('');
  let apiKey = $state(randomKey());
  let error = $state<string | null>(null);
  let busy = $state(false);

  const passwordsDiffer = $derived(passwordAgain !== '' && password !== passwordAgain);
  // The import takes the place of the Admin Info.
  const shownStep = $derived(step === 'import' ? 'account' : step);

  onMount(async () => {
    // After the restart for a new database, this tab still knows the code.
    const known = rememberedCode();
    if (known && (await codeIsRight(known))) {
      setupCode = known;
      step = 'database';
    }
  });

  async function codeIsRight(code: string): Promise<boolean> {
    try {
      await api('POST', 'wizard/code', { setupCode: code });
      return true;
    } catch (failure) {
      error = failureText(failure);
      return false;
    }
  }

  async function checkCode(event: SubmitEvent) {
    event.preventDefault();
    busy = true;
    error = null;
    const code = setupCode.trim();
    if (await codeIsRight(code)) {
      setupCode = code;
      rememberCode(code);
      step = 'database';
    }
    busy = false;
  }

  async function setUp(event: SubmitEvent) {
    event.preventDefault();
    if (password !== passwordAgain) {
      error = 'The two passwords are not the same.';
      return;
    }
    busy = true;
    error = null;
    try {
      await api('POST', 'wizard', {
        setupCode,
        license,
        username,
        email,
        password,
        api: apiKey,
        registrationPassword,
      });
      rememberCode('');
      // The server logs the new Admin in. The next answer shows the menu.
      await session.load();
    } catch (failure) {
      error = failureText(failure);
    } finally {
      busy = false;
    }
  }

  async function imported() {
    rememberCode('');
    // The install is set up now, so the login page shows.
    await session.load();
  }
</script>

<main class="org-settings org-wizard min-h-screen">
  <div class="org-page-title">
    <h1>Organizr Setup Wizard</h1>
    <ol class="org-breadcrumb" aria-label="Where you are">
      {#each STEPS as item (item.step)}
        <li aria-current={item.step === shownStep ? 'step' : undefined}>
          {item.step === 'account' && step === 'import' ? 'Backup' : item.name}
        </li>
      {/each}
    </ol>
  </div>

  {#if step === 'code'}
    <p class="mt-2 opacity-80">
      This install is new. The wizard sets it up, or moves your PHP Organizr here.
    </p>
    <form class="mx-auto max-w-3xl space-y-6" onsubmit={checkCode}>
      <fieldset class="fieldset org-wizard-panel">
        <legend class="org-wizard-heading">Proof that this is your server</legend>
        <label class="label" for="setup-code">Set-up code</label>
        <input
          id="setup-code"
          class="input w-full font-mono"
          bind:value={setupCode}
          required
          autocomplete="off"
          autocapitalize="characters"
          spellcheck="false"
          placeholder="XXXX-XXXX-XXXX"
          aria-describedby="setup-code-hint"
        />
        <p id="setup-code-hint" class="label whitespace-normal">
          The server wrote this code to its log when it started. Only a person who can read the log
          can set the install up.
        </p>
      </fieldset>
      {#if error}
        <div role="alert" class="alert alert-error"><span>{error}</span></div>
      {/if}
      <button class="btn btn-primary" disabled={busy}>
        {#if busy}<span class="loading loading-spinner loading-sm"></span>{/if}
        Continue
      </button>
    </form>
  {:else if step === 'database'}
    <DatabaseStep {setupCode} ondone={() => (step = 'path')} />
  {:else if step === 'path'}
    <div class="mx-auto max-w-3xl space-y-4">
      <h2 class="text-lg font-semibold">What do you want to do?</h2>
      <div class="grid gap-4 sm:grid-cols-2">
        <button
          type="button"
          class="org-wizard-panel org-wizard-choice"
          onclick={() => {
            error = null;
            step = 'account';
          }}
        >
          <strong>New install</strong>
          <span>Make the first Admin account, and start empty.</span>
        </button>
        <button
          type="button"
          class="org-wizard-panel org-wizard-choice"
          onclick={() => {
            error = null;
            step = 'import';
          }}
        >
          <strong>Move from PHP Organizr</strong>
          <span>Bring your users, tabs and settings along from the backup of the old install.</span>
        </button>
      </div>
      <button type="button" class="btn" onclick={() => (step = 'database')}>Back</button>
    </div>
  {:else if step === 'import'}
    <ImportStep {setupCode} onback={() => (step = 'path')} ondone={imported} />
  {:else}
    <form class="mx-auto max-w-3xl space-y-6" onsubmit={setUp}>
      <fieldset class="fieldset org-wizard-panel">
        <legend class="org-wizard-heading">The Admin account</legend>
        <label class="label" for="username">User name</label>
        <input
          id="username"
          class="input w-full"
          bind:value={username}
          required
          maxlength="50"
          autocomplete="username"
        />
        <label class="label" for="email">E-mail address</label>
        <input
          id="email"
          class="input w-full"
          type="email"
          bind:value={email}
          required
          autocomplete="email"
        />
        <label class="label" for="password">Password</label>
        <input
          id="password"
          class="input w-full"
          type="password"
          bind:value={password}
          required
          autocomplete="new-password"
        />
        <label class="label" for="password-again">Password, once more</label>
        <input
          id="password-again"
          class="input w-full"
          class:input-error={passwordsDiffer}
          type="password"
          bind:value={passwordAgain}
          required
          autocomplete="new-password"
          aria-invalid={passwordsDiffer}
          aria-describedby="password-again-hint"
        />
        <p id="password-again-hint" class="label text-error" class:invisible={!passwordsDiffer}>
          The two passwords are not the same.
        </p>
      </fieldset>

      <fieldset class="fieldset org-wizard-panel">
        <legend class="org-wizard-heading">The install</legend>
        <label class="label" for="license">Use</label>
        <select id="license" class="select w-full" bind:value={license}>
          <option value="personal">Personal</option>
          <option value="business">Business</option>
        </select>

        <label class="label" for="registration-password">Registration password</label>
        <input
          id="registration-password"
          class="input w-full"
          type="password"
          bind:value={registrationPassword}
          required
          autocomplete="off"
          aria-describedby="registration-password-hint"
        />
        <p id="registration-password-hint" class="label whitespace-normal">
          A person who knows this password can make an account. Give it only to people who may use
          this install.
        </p>

        <label class="label" for="api-key">API key</label>
        <div class="join w-full">
          <input
            id="api-key"
            class="input join-item w-full font-mono"
            value={apiKey}
            readonly
            aria-describedby="api-key-hint"
          />
          <button type="button" class="btn join-item" onclick={() => (apiKey = randomKey())}>
            Make another
          </button>
        </div>
        <p id="api-key-hint" class="label whitespace-normal">
          A script that sends this key has the rights of the Admin. You can read the key later in
          the settings.
        </p>
      </fieldset>

      {#if error}
        <div role="alert" class="alert alert-error">
          <span>{error}</span>
        </div>
      {/if}

      <div class="flex flex-wrap gap-2">
        <button class="btn btn-primary" disabled={busy}>
          {#if busy}<span class="loading loading-spinner loading-sm"></span>{/if}
          Set up
        </button>
        <button type="button" class="btn" disabled={busy} onclick={() => (step = 'path')}>
          Back
        </button>
      </div>
    </form>
  {/if}
</main>
