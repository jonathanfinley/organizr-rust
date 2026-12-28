<script lang="ts">
  // The NZBGet item: the downloads in the queue, and the last downloads of the history.
  import { itemData } from '../../lib/itemData.svelte';
  import { sizeText } from '../../lib/queue';
  import DownloaderFrame from './DownloaderFrame.svelte';
  import QueueBar from './QueueBar.svelte';

  interface Download {
    NZBName?: string;
    Status?: string;
    FileSizeMB?: number;
    RemainingSizeMB?: number;
    Category?: string;
  }

  interface Done {
    Name?: string;
    NZBName?: string;
    Status?: string;
    FileSizeMB?: number;
    Category?: string;
  }

  interface Answer {
    content: false | { queueItems?: { result?: Download[] }; historyItems?: { result?: Done[] } };
  }

  /** How many downloads of the history the item shows. */
  const HISTORY_SHOWN = 10;

  let {
    oncount,
  }: {
    /** Called with the number of entries, for the tab of the downloader item. */
    oncount?: (count: number) => void;
  } = $props();

  const item = itemData<Answer>('homepage/nzbget/queue', 'nzbgetRefresh');

  const content = $derived(item.data?.content || null);
  const queue = $derived(content?.queueItems?.result ?? []);
  const history = $derived((content?.historyItems?.result ?? []).slice(0, HISTORY_SHOWN));

  function percentOf(download: Download): number {
    const size = download.FileSizeMB ?? 0;
    if (size <= 0) {
      return 0;
    }
    const done = (size - (download.RemainingSizeMB ?? size)) / size;
    return Math.floor(Math.min(Math.max(done, 0), 1) * 100);
  }

  /** The size of a download as PHP Organizr writes it: megabytes in steps of 1000. */
  function sizeOf(megabytes: number | undefined): string {
    return megabytes === undefined ? '' : sizeText(megabytes * 1_000_000, true);
  }

  /** A status of NZBGet in words: `SUCCESS/ALL` becomes "Success, all". */
  function statusText(status: string | undefined): string {
    const words = (status ?? '').toLowerCase().replaceAll('_', ' ').split('/');
    const text = words.join(', ');
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  $effect(() => {
    oncount?.(queue.length);
  });
</script>

<DownloaderFrame kind="nzbget" count={queue.length}>
  {#snippet queuePart()}
    {#if item.error}
      <div role="alert" class="alert alert-error"><span>NZBGet: {item.error}</span></div>
    {:else if item.data}
      {#if content === null}
        <p class="org-queue-empty">
          NZBGet gave no answer. Look at its address, user name and password.
        </p>
      {:else if queue.length === 0}
        <p class="org-queue-empty">Nothing in queue</p>
      {:else}
        <div class="overflow-x-auto">
          <table class="org-queue-table" aria-label="Queue of NZBGet">
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col" class="org-wide">State</th>
                <th scope="col" class="org-wide">Category</th>
                <th scope="col" class="org-wide">Size</th>
                <th scope="col">Done</th>
              </tr>
            </thead>
            <tbody translate="no">
              {#each queue as download, index (index)}
                <tr>
                  <td class="org-queue-name">{download.NZBName ?? ''}</td>
                  <td class="org-wide">{statusText(download.Status)}</td>
                  <td class="org-wide">
                    <span class="org-queue-label">{download.Category || 'Not Set'}</span>
                  </td>
                  <td class="org-wide">{sizeOf(download.FileSizeMB)}</td>
                  <td class="org-queue-done">
                    <QueueBar
                      percent={percentOf(download)}
                      name={download.NZBName || 'the download'}
                    />
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
    {/if}
  {/snippet}
  {#snippet historyPart()}
    {#if history.length === 0}
      <p class="org-queue-empty">Nothing in history</p>
    {:else}
      <div class="overflow-x-auto">
        <table class="org-queue-table" aria-label="History of NZBGet">
          <thead>
            <tr>
              <th scope="col">Name</th>
              <th scope="col" class="org-wide">Result</th>
              <th scope="col" class="org-wide">Category</th>
              <th scope="col" class="org-wide">Size</th>
              <th scope="col">Done</th>
            </tr>
          </thead>
          <tbody translate="no">
            {#each history as done, index (index)}
              {const name = $derived(done.Name ?? done.NZBName ?? '')}
              <tr>
                <td class="org-queue-name">{name}</td>
                <td class="org-wide">{statusText(done.Status)}</td>
                <td class="org-wide">
                  <span class="org-queue-label">{done.Category || 'Not Set'}</span>
                </td>
                <td class="org-wide">{sizeOf(done.FileSizeMB)}</td>
                <td class="org-queue-done">
                  <QueueBar percent={100} name={name || 'the download'} />
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}
  {/snippet}
</DownloaderFrame>
