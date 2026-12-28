<script lang="ts">
  // The Jackett item and the Prowlarr item: a search of the indexers, as PHP Organizr
  // shows it. A header with the picture and the name, the search box, and the releases
  // that were found in a striped table that sorts by each column and shows a page at a
  // time, as PHP's DataTables grid. A release can go to the service for the download.
  import Pager from '../../components/Pager.svelte';
  import { api, failureText } from '../../lib/api';
  import { fileSize, numberOf, safeLink } from '../../lib/monitors';
  import {
    pageCount,
    pageOf,
    readPageSize,
    savePageSize,
    shownPage,
    TABLE_PAGE_SIZES,
  } from '../../lib/paging';
  import { fromNow } from '../../lib/time';

  /** A release as Jackett sends it. */
  interface JackettRelease {
    PublishDate?: string | null;
    Tracker?: string | null;
    Title?: string | null;
    Details?: string | null;
    Size?: number | null;
    Files?: number | null;
    Grabs?: number | null;
    Seeders?: number | null;
    Peers?: number | null;
    MagnetUri?: string | null;
    BlackholeLink?: string | null;
    Guid?: string | null;
  }

  /** A release as Prowlarr sends it. */
  interface ProwlarrRelease {
    publishDate?: string | null;
    indexer?: string | null;
    title?: string | null;
    infoUrl?: string | null;
    size?: number | null;
    grabs?: number | null;
    seeders?: number | null;
    leechers?: number | null;
    magnetUrl?: string | null;
    guid?: string | null;
    indexerId?: number | null;
  }

  /** The columns that sort the releases on a click. */
  type SortKey = 'date' | 'source' | 'title' | 'size' | 'files' | 'grabs' | 'seeders' | 'leechers';

  interface Sort {
    key: SortKey;
    ascending: boolean;
  }

  /** What the download button of a row sends to the server. */
  type Grab = { url: string } | { guid: string; indexerId: number };

  interface Row {
    date: string | null;
    source: string;
    title: string;
    details: string | null;
    size: number | null;
    files: number | null;
    grabs: number | null;
    seeders: number | null;
    leechers: number | null;
    grab: Grab | null;
    /** A link of the release that a browser can open, when the row has no button. */
    link: string | null;
  }

  let {
    service,
    blackHole = false,
  }: {
    service: 'jackett' | 'prowlarr';
    /** Whether a release goes to the service for the download. */
    blackHole?: boolean;
  } = $props();

  // svelte-ignore state_referenced_locally
  const name = service === 'jackett' ? 'Jackett' : 'Prowlarr';

  let query = $state('');
  let rows = $state<Row[] | null>(null);
  let busy = $state(false);
  let error = $state<string | null>(null);
  let done = $state<string | null>(null);

  // PHP starts with the newest release first for Jackett, and with the most seeders first
  // for Prowlarr.
  // svelte-ignore state_referenced_locally
  const firstSort: Sort =
    service === 'jackett'
      ? { key: 'date', ascending: false }
      : { key: 'seeders', ascending: false };
  let sort = $state<Sort>(firstSort);

  // The releases a page at a time, 10 at first as in PHP. The size stays in this browser.
  // svelte-ignore state_referenced_locally
  let pageSize = $state(readPageSize(service, TABLE_PAGE_SIZES));
  let page = $state(1);

  function valueOf(row: Row, key: SortKey): number | string {
    switch (key) {
      case 'date':
        return Date.parse(row.date ?? '') || 0;
      case 'source':
      case 'title':
        return row[key];
      default:
        return row[key] ?? -1;
    }
  }

  function compare(first: Row, second: Row, key: SortKey): number {
    const a = valueOf(first, key);
    const b = valueOf(second, key);
    return typeof a === 'string' && typeof b === 'string'
      ? a.localeCompare(b)
      : Number(a) - Number(b);
  }

  const ordered = $derived.by(() => {
    if (rows === null) {
      return [];
    }
    const direction = sort.ascending ? 1 : -1;
    return [...rows].sort((a, b) => direction * compare(a, b, sort.key));
  });
  const pages = $derived(pageCount(ordered.length, pageSize));
  const current = $derived(shownPage(page, ordered.length, pageSize));
  const shown = $derived(pageOf(ordered, current, pageSize));
  const firstShown = $derived(ordered.length === 0 ? 0 : (current - 1) * pageSize + 1);
  const lastShown = $derived(Math.min(current * pageSize, ordered.length));

  /** A click on a heading sorts by its column: up first, then the other way. */
  function sortBy(key: SortKey) {
    sort = sort.key === key ? { key, ascending: !sort.ascending } : { key, ascending: true };
    page = 1;
  }

  /** The state of a column, for `aria-sort`. */
  function sortState(key: SortKey): 'ascending' | 'descending' | undefined {
    if (sort.key !== key) {
      return undefined;
    }
    return sort.ascending ? 'ascending' : 'descending';
  }

  function setPageSize(size: number) {
    // The first release of the page stays in view.
    const first = (current - 1) * pageSize;
    pageSize = size;
    page = Math.floor(first / size) + 1;
    savePageSize(service, size);
  }

  function fromJackett(release: JackettRelease): Row {
    const hole = release.BlackholeLink ?? '';
    const at = hole.indexOf('/bh/');
    return {
      date: release.PublishDate ?? null,
      source: release.Tracker ?? '',
      title: release.Title ?? '',
      details: safeLink(release.Details),
      size: numberOf(release.Size),
      files: numberOf(release.Files),
      grabs: numberOf(release.Grabs),
      seeders: numberOf(release.Seeders),
      leechers: numberOf(release.Peers),
      grab: blackHole && at >= 0 ? { url: hole.slice(at) } : null,
      // The download link of Jackett needs its key, which stays on the server.
      link:
        safeLink(release.MagnetUri, true) ??
        safeLink(release.Details) ??
        safeLink(release.Guid, true),
    };
  }

  function fromProwlarr(release: ProwlarrRelease): Row {
    const indexer = numberOf(release.indexerId);
    return {
      date: release.publishDate ?? null,
      source: release.indexer ?? '',
      title: release.title ?? '',
      details: safeLink(release.infoUrl),
      size: numberOf(release.size),
      files: null,
      grabs: numberOf(release.grabs),
      seeders: numberOf(release.seeders),
      leechers: numberOf(release.leechers),
      grab:
        blackHole && release.guid && indexer !== null
          ? { guid: release.guid, indexerId: indexer }
          : null,
      // The download link of Prowlarr needs its key, which stays on the server.
      link:
        [release.magnetUrl, release.guid]
          .map((address) => (/^magnet:/i.test(address ?? '') ? safeLink(address, true) : null))
          .find((address) => address !== null) ?? safeLink(release.infoUrl),
    };
  }

  async function search(event: SubmitEvent) {
    event.preventDefault();
    const text = query.trim();
    if (text === '' || busy) {
      return;
    }
    busy = true;
    error = null;
    done = null;
    try {
      const path = `homepage/${service}/${encodeURIComponent(text)}`;
      const content = (await api<{ content: unknown }>('GET', path)).data.content;
      if (service === 'jackett') {
        const results = (content as { Results?: JackettRelease[] } | false | null) || {};
        if (!Array.isArray(results.Results)) {
          throw new Error(`${name} gave no answer. Look at its address and its API key.`);
        }
        rows = results.Results.map(fromJackett);
      } else {
        if (!Array.isArray(content)) {
          throw new Error(`${name} gave no answer. Look at its address and its API key.`);
        }
        rows = (content as ProwlarrRelease[]).map(fromProwlarr);
      }
      sort = firstSort;
      page = 1;
    } catch (failure) {
      rows = null;
      error = failureText(failure);
    } finally {
      busy = false;
    }
  }

  function clear() {
    query = '';
    rows = null;
    error = null;
    done = null;
  }

  async function download(row: Row) {
    if (!row.grab) {
      return;
    }
    error = null;
    done = null;
    try {
      await api('POST', `homepage/${service}/download/`, row.grab);
      done = `${name} got the release: ${row.title}`;
    } catch (failure) {
      error = `Error downloading torrent: ${failureText(failure)}`;
    }
  }

  const count = (value: number | null): string => (value === null ? '' : String(value));
</script>

{#snippet sortable(key: SortKey, label: string)}
  {const state = $derived(sortState(key))}
  <th scope="col" aria-sort={state}>
    <button type="button" class="org-sort-button" onclick={() => sortBy(key)}>
      {label}
      <span class="org-sort-mark" aria-hidden="true">
        {state === 'ascending' ? '▲' : state === 'descending' ? '▼' : ''}
      </span>
    </button>
  </th>
{/snippet}

<div class="org-downloader-head">
  <h2 class="org-downloader-title org-indexer-title">
    <img src="plugins/images/tabs/{service}.png" alt="" />
    <span>{name}</span>
  </h2>
</div>
<div class="org-indexer-body">
  <h3 class="org-indexer-heading">Search</h3>
  <form class="join w-full" role="search" aria-label="Search of {name}" onsubmit={search}>
    {#if rows !== null}
      <button
        type="button"
        class="btn btn-secondary join-item"
        onclick={clear}
        aria-label="Clear the search"
      >
        <i class="oi oi-fontawesome fa-eraser" aria-hidden="true"></i>
      </button>
    {/if}
    <input
      type="search"
      class="input join-item flex-1"
      placeholder="Search for..."
      aria-label="Text to search {name} for"
      bind:value={query}
    />
    <button type="submit" class="btn btn-info join-item" disabled={busy} aria-label="Search">
      {#if busy}
        <span class="loading loading-spinner loading-xs" aria-hidden="true"></span>
      {:else}
        <i class="oi oi-fontawesome fa-search" aria-hidden="true"></i>
      {/if}
    </button>
  </form>
  <p role="status" class="text-success text-sm">{done ?? ''}</p>
  {#if error}
    <div role="alert" class="alert alert-error mb-2"><span>{name}: {error}</span></div>
  {/if}
  {#if rows !== null}
    <div class="org-indexer-results">
      <h3 class="org-indexer-heading">Results</h3>
      {#if rows.length > 0}
        <label class="org-indexer-size">
          Show
          <select
            class="select select-sm"
            value={pageSize}
            onchange={(event) => setPageSize(Number(event.currentTarget.value))}
          >
            {#each TABLE_PAGE_SIZES as size (size)}
              <option value={size}>{size}</option>
            {/each}
          </select>
          releases
        </label>
      {/if}
    </div>
    {#if rows.length === 0}
      <p class="text-sm">No release was found.</p>
    {:else}
      <div class="overflow-x-auto">
        <table class="org-table org-table-striped" aria-label="Releases that {name} found">
          <thead>
            <tr>
              {@render sortable('date', 'Date')}
              {@render sortable('source', service === 'jackett' ? 'Tracker' : 'Indexer')}
              {@render sortable('title', service === 'jackett' ? 'Name' : 'Title')}
              {@render sortable('size', 'Size')}
              {#if service === 'jackett'}
                {@render sortable('files', 'Files')}
              {/if}
              {@render sortable('grabs', 'Grabs')}
              {@render sortable('seeders', service === 'jackett' ? 'Seeds' : 'Seeders')}
              {@render sortable('leechers', 'Leechers')}
              <th scope="col">Download</th>
            </tr>
          </thead>
          <tbody translate="no">
            {#each shown as row, index (index)}
              <tr>
                <td class="whitespace-nowrap">{fromNow(row.date) ?? ''}</td>
                <td>{row.source}</td>
                <td class="org-queue-name">
                  {#if row.details}
                    <a class="link" href={row.details} target="_blank" rel="noopener noreferrer">
                      {row.title}
                    </a>
                  {:else}
                    {row.title}
                  {/if}
                </td>
                <td class="whitespace-nowrap">{fileSize(row.size)}</td>
                {#if service === 'jackett'}
                  <td>{count(row.files)}</td>
                {/if}
                <td>{count(row.grabs)}</td>
                <td>{count(row.seeders)}</td>
                <td>{count(row.leechers)}</td>
                <td>
                  {#if row.grab}
                    <button
                      type="button"
                      class="btn btn-ghost btn-xs"
                      aria-label="Download {row.title} with {name}"
                      onclick={() => download(row)}
                    >
                      <i class="oi oi-fontawesome fa-cloud-download" aria-hidden="true"></i>
                    </button>
                  {:else if row.link}
                    <a
                      class="btn btn-ghost btn-xs"
                      href={row.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="Open the link of {row.title}"
                    >
                      <i
                        class="oi oi-fontawesome {/^magnet:/i.test(row.link)
                          ? 'fa-magnet'
                          : 'fa-external-link'}"
                        aria-hidden="true"
                      ></i>
                    </a>
                  {:else}
                    No download link
                  {/if}
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
      <div class="org-indexer-foot">
        <p class="text-sm">Showing {firstShown} to {lastShown} of {ordered.length} releases</p>
        {#if pages > 1}
          <Pager
            page={current}
            count={pages}
            label="Pages of the releases of {name}"
            onpage={(to) => (page = to)}
          />
        {/if}
      </div>
    {/if}
  {/if}
</div>
