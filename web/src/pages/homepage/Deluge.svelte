<script lang="ts">
  // The Deluge item: the torrents and how far each one is.
  import { itemData } from '../../lib/itemData.svelte';
  import { sizeText, speedText, wholePercent } from '../../lib/queue';
  import { durationText } from '../../lib/time';
  import DownloaderFrame from './DownloaderFrame.svelte';
  import QueueBar from './QueueBar.svelte';

  interface Torrent {
    name?: string;
    state?: string;
    /** From 0 to 100. */
    progress?: number;
    /** Seconds until the torrent is complete. Zero means "not known". */
    eta?: number;
    /** What the tracker said last. Empty when the settings leave it out. */
    tracker_status?: string;
    /** The size in bytes. */
    total_size?: number;
    /** Bytes a second. */
    download_payload_rate?: number;
    upload_payload_rate?: number;
  }

  interface Answer {
    content: false | { queueItems: Torrent[] };
  }

  let {
    oncount,
  }: {
    /** Called with the number of entries, for the tab of the downloader item. */
    oncount?: (count: number) => void;
  } = $props();

  const item = itemData<Answer>('homepage/deluge/queue', 'delugeRefresh');

  const content = $derived(item.data?.content || null);
  const torrents = $derived(content?.queueItems ?? []);

  function percentOf(torrent: Torrent): number {
    return wholePercent(torrent.progress);
  }

  function timeLeft(torrent: Torrent): string {
    const eta = Number(torrent.eta) || 0;
    return percentOf(torrent) === 100 || eta <= 0 ? '' : durationText(eta);
  }

  $effect(() => {
    oncount?.(torrents.length);
  });
</script>

<DownloaderFrame kind="deluge" count={torrents.length} onrefresh={() => void item.reload()}>
  {#snippet queuePart()}
    {#if item.error}
      <div role="alert" class="alert alert-error"><span>Deluge: {item.error}</span></div>
    {:else if item.data}
      {#if content === null}
        <p class="org-queue-empty">Deluge gave no answer. Look at its address.</p>
      {:else if torrents.length === 0}
        <p class="org-queue-empty">Nothing in queue</p>
      {:else}
        <div class="overflow-x-auto">
          <table class="org-queue-table" aria-label="Torrents of Deluge">
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col" class="org-wide">State</th>
                <th scope="col" class="org-wide">Size</th>
                <th scope="col" class="org-wide">Down</th>
                <th scope="col" class="org-wide">Up</th>
                <th scope="col" class="org-wide">Time left</th>
                <th scope="col">Done</th>
              </tr>
            </thead>
            <tbody translate="no">
              {#each torrents as torrent, index (index)}
                <tr>
                  <td class="org-queue-name">
                    {torrent.name ?? ''}
                    {#if torrent.tracker_status}
                      <div class="org-queue-note">{torrent.tracker_status}</div>
                    {/if}
                  </td>
                  <td class="org-wide">{torrent.state ?? ''}</td>
                  <td class="org-wide">{sizeText(torrent.total_size, true)}</td>
                  <td class="org-wide">
                    <i class="oi oi-fontawesome fa-download" aria-label="Download speed"></i>
                    {speedText(torrent.download_payload_rate, true)}
                  </td>
                  <td class="org-wide">
                    <i class="oi oi-fontawesome fa-upload" aria-label="Upload speed"></i>
                    {speedText(torrent.upload_payload_rate, true)}
                  </td>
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
