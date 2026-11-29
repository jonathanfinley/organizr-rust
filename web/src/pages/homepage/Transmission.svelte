<script lang="ts">
  // The Transmission item: the torrents and how far each one is.
  import { itemData } from '../../lib/itemData.svelte';
  import { percentOfShare, sizeText } from '../../lib/queue';
  import { durationText } from '../../lib/time';
  import DownloaderFrame from './DownloaderFrame.svelte';
  import QueueBar from './QueueBar.svelte';

  interface Torrent {
    name?: string;
    /** The number that Transmission gives a state. */
    status?: number;
    /** From 0 to 1. */
    percentDone?: number;
    /** Seconds until the torrent is complete. A negative number means "not known". */
    eta?: number;
    errorString?: string;
    downloadDir?: string;
    /** The size in bytes. */
    totalSize?: number;
  }

  interface Answer {
    content: false | { queueItems: Torrent[] };
  }

  /** The states of Transmission in words, by their numbers. */
  const STATES = [
    'Stopped',
    'Waits for a check',
    'Checking',
    'In the queue',
    'Downloading',
    'In the queue to upload',
    'Uploading',
  ];

  let {
    oncount,
  }: {
    /** Called with the number of entries, for the tab of the downloader item. */
    oncount?: (count: number) => void;
  } = $props();

  const item = itemData<Answer>('homepage/transmission/queue', 'transmissionRefresh');

  const content = $derived(item.data?.content || null);
  const torrents = $derived(content?.queueItems ?? []);

  function percentOf(torrent: Torrent): number {
    return percentOfShare(torrent.percentDone);
  }

  function stateOf(torrent: Torrent): string {
    if (torrent.errorString) {
      return `Error: ${torrent.errorString}`;
    }
    return STATES[torrent.status ?? -1] ?? String(torrent.status ?? '');
  }

  function timeLeft(torrent: Torrent): string {
    const eta = torrent.eta ?? -1;
    return percentOf(torrent) === 100 || eta < 0 ? '' : durationText(eta);
  }

  $effect(() => {
    oncount?.(torrents.length);
  });
</script>

<DownloaderFrame kind="transmission" count={torrents.length} onrefresh={() => void item.reload()}>
  {#snippet queuePart()}
    {#if item.error}
      <div role="alert" class="alert alert-error"><span>Transmission: {item.error}</span></div>
    {:else if item.data}
      {#if content === null}
        <p class="org-queue-empty">Transmission gave no answer. Look at its address.</p>
      {:else if torrents.length === 0}
        <p class="org-queue-empty">Nothing in queue</p>
      {:else}
        <div class="overflow-x-auto">
          <table class="org-queue-table" aria-label="Torrents of Transmission">
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col" class="org-wide">State</th>
                <th scope="col" class="org-wide">Folder</th>
                <th scope="col" class="org-wide">Size</th>
                <th scope="col" class="org-wide">Time left</th>
                <th scope="col">Done</th>
              </tr>
            </thead>
            <tbody translate="no">
              {#each torrents as torrent, index (index)}
                <tr>
                  <td class="org-queue-name">{torrent.name ?? ''}</td>
                  <td class="org-wide">{stateOf(torrent)}</td>
                  <td class="org-wide">{torrent.downloadDir ?? ''}</td>
                  <td class="org-wide">{sizeText(torrent.totalSize, true)}</td>
                  <td class="org-wide">{timeLeft(torrent)}</td>
                  <td class="org-queue-done">
                    <QueueBar percent={percentOf(torrent)} name={torrent.name || 'the torrent'} />
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
    {/if}
  {/snippet}
</DownloaderFrame>
