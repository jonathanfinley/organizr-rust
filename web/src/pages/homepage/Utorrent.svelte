<script lang="ts">
  // The uTorrent item: the torrents and how far each one is.
  import { itemData } from '../../lib/itemData.svelte';
  import { sizeText, speedText, wholePercent } from '../../lib/queue';
  import DownloaderFrame from './DownloaderFrame.svelte';
  import QueueBar from './QueueBar.svelte';

  interface Torrent {
    Name?: string;
    /** The state in a word, for example "Downloading". */
    Status?: string;
    /** How far the torrent is, as text, for example "45.3%". */
    Percent?: string;
    Labels?: string;
    /** The size in bytes, and bytes a second down and up. */
    Size?: number | string;
    downSpeed?: number | string;
    upSpeed?: number | string;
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

  const item = itemData<Answer>('homepage/utorrent/queue', 'uTorrentRefresh');

  const content = $derived(item.data?.content || null);
  const torrents = $derived(content?.queueItems ?? []);

  function percentOf(torrent: Torrent): number {
    return wholePercent(torrent.Percent);
  }

  $effect(() => {
    oncount?.(torrents.length);
  });
</script>

<DownloaderFrame kind="utorrent" count={torrents.length} onrefresh={() => void item.reload()}>
  {#snippet queuePart()}
    {#if item.error}
      <div role="alert" class="alert alert-error"><span>uTorrent: {item.error}</span></div>
    {:else if item.data}
      {#if content === null}
        <p class="org-queue-empty">uTorrent gave no answer. Look at its address and its login.</p>
      {:else if torrents.length === 0}
        <p class="org-queue-empty">Nothing in queue</p>
      {:else}
        <div class="overflow-x-auto">
          <table class="org-queue-table" aria-label="Torrents of uTorrent">
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col" class="org-wide">State</th>
                <th scope="col" class="org-wide">Label</th>
                <th scope="col" class="org-wide">Down</th>
                <th scope="col" class="org-wide">Up</th>
                <th scope="col" class="org-wide">Size</th>
                <th scope="col">Done</th>
              </tr>
            </thead>
            <tbody translate="no">
              {#each torrents as torrent, index (index)}
                <tr>
                  <td class="org-queue-name">{torrent.Name ?? ''}</td>
                  <td class="org-wide">{torrent.Status ?? ''}</td>
                  <td class="org-wide">
                    {#if torrent.Labels}<span class="org-queue-label">{torrent.Labels}</span>{/if}
                  </td>
                  <td class="org-wide">
                    <i class="oi oi-fontawesome fa-download" aria-label="Download speed"></i>
                    {speedText(torrent.downSpeed)}
                  </td>
                  <td class="org-wide">
                    <i class="oi oi-fontawesome fa-upload" aria-label="Upload speed"></i>
                    {speedText(torrent.upSpeed)}
                  </td>
                  <td class="org-wide">{sizeText(torrent.Size || 0)}</td>
                  <td class="org-queue-done">
                    <QueueBar percent={percentOf(torrent)} name={torrent.Name || 'the torrent'} />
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
