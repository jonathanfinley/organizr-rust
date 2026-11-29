<script lang="ts">
  // A search box for a place: it asks the server for the places of a name and lets the Admin
  // pick one.

  import { api, failureText } from '../lib/api';

  /** A place that the search found. */
  interface Place {
    label: string;
    latitude: number;
    longitude: number;
  }

  interface Props {
    /** The API route of the search. */
    path: string;
    /** The id of the input, for the label that the form draws. */
    id?: string;
    onpick: (place: Place) => void;
  }

  let { path, id, onpick }: Props = $props();

  let query = $state('');
  let busy = $state(false);
  let places = $state<Place[] | null>(null);
  let error = $state('');

  async function search() {
    const text = query.trim();
    if (text === '' || busy) {
      return;
    }
    busy = true;
    error = '';
    try {
      places = (await api<Place[]>('POST', path, { query: text })).data;
    } catch (failure) {
      places = null;
      error = failureText(failure);
    } finally {
      busy = false;
    }
  }

  function pick(place: Place) {
    places = null;
    onpick(place);
  }
</script>

<div class="flex flex-wrap items-center gap-3">
  <input
    class="org-form-control min-w-0 flex-1"
    {id}
    placeholder="City or postcode"
    bind:value={query}
    onkeydown={(event) => {
      if (event.key === 'Enter') {
        // Enter searches; it does not save the settings form.
        event.preventDefault();
        search();
      }
    }}
  />
  <button type="button" class="org-form-button" disabled={busy} onclick={search}>
    {#if busy}<span class="loading loading-spinner loading-xs"></span>{/if}
    Search
  </button>
</div>
{#if error}
  <p role="alert" class="text-error mt-2 text-sm">{error}</p>
{:else if places && places.length === 0}
  <p role="status" class="mt-2 text-sm">No places found</p>
{:else if places}
  <ul class="mt-2 flex flex-col gap-1">
    {#each places as place, position (position)}
      <li>
        <button
          type="button"
          class="btn btn-ghost btn-sm w-full justify-start"
          onclick={() => pick(place)}
        >
          {place.label}
        </button>
      </li>
    {/each}
  </ul>
{/if}
