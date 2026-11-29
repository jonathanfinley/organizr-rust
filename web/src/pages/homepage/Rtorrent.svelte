<script lang="ts">
  // The rTorrent item: the torrents and how far each one is.
  import { itemData } from '../../lib/itemData.svelte';
  import { sizeText, speedText } from '../../lib/queue';
  import DownloaderFrame from './DownloaderFrame.svelte';
  import QueueBar from './QueueBar.svelte';

  interface Torrent {
    name?: string;
    /** The state in a word, for example "Downloading". */
    status?: string;
    /** The size in bytes. rTorrent sends its numbers as text. */
    size?: string | number;
    /** The bytes that are complete. */
    downloaded?: string | number;
    label?: string;
    /** Bytes a second, down and up. */
    leech?: string | number;
    seed?: string | number;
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

  const item = itemData<Answer>('homepage/rtorrent/queue', 'rTorrentRefresh');

  const content = $derived(item.data?.content || null);
  const torrents = $derived(content?.queueItems ?? []);

  function percentOf(torrent: Torrent): number {
    const size = Number(torrent.size);
    const done = Number(torrent.downloaded);
    if (!(size > 0) || !(done > 0)) {
      return 0;
    }
    return Math.floor(Math.min(done / size, 1) * 100);
  }

  $effect(() => {
    oncount?.(torrents.length);
  });
</script>

<DownloaderFrame kind="rtorrent" count={torrents.length} onrefresh={() => void item.reload()}>
  {#snippet queuePart()}
    {#if item.error}
      <div role="alert" class="alert alert-error"><span>rTorrent: {item.error}</span></div>
    {:else if item.data}
      {#if content === null}
        <p class="org-queue-empty">rTorrent gave no answer. Look at its address and its login.</p>
      {:else if torrents.length === 0}
        <p class="org-queue-empty">Nothing in queue</p>
      {:else}
        <div class="overflow-x-auto">
          <table class="org-queue-table" aria-label="Torrents of rTorrent">
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col" class="org-wide">State</th>
                <th scope="col" class="org-wide">Down</th>
                <th scope="col" class="org-wide">Up</th>
                <th scope="col" class="org-wide">Size</th>
                <th scope="col" class="org-wide">Label</th>
                <th scope="col">Done</th>
              </tr>
            </thead>
            <tbody translate="no">
              {#each torrents as torrent, index (index)}
                <tr>
                  <td class="org-queue-name">{torrent.name ?? ''}</td>
                  <td class="org-wide">{torrent.status ?? ''}</td>
                  <td class="org-wide">
                    <i class="oi oi-fontawesome fa-download" aria-label="Download speed"></i>
                    {speedText(torrent.leech, true)}
                  </td>
                  <td class="org-wide">
                    <i class="oi oi-fontawesome fa-upload" aria-label="Upload speed"></i>
                    {speedText(torrent.seed, true)}
                  </td>
                  <td class="org-wide">{sizeText(torrent.size)}</td>
                  <td class="org-wide">
                    {#if torrent.label}<span class="org-queue-label">{torrent.label}</span>{/if}
                  </td>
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
