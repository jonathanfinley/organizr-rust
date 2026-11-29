<script lang="ts">
  // The download queue of Sonarr or Radarr.
  import { itemData } from '../../lib/itemData.svelte';
  import { sizeText } from '../../lib/queue';
  import { timeSpanText } from '../../lib/time';
  import DownloaderFrame from './DownloaderFrame.svelte';
  import QueueBar from './QueueBar.svelte';

  interface QueueItem {
    title?: string | null;
    status?: string | null;
    size?: number | null;
    sizeleft?: number | null;
    timeleft?: string | null;
    /** usenet or torrent. */
    protocol?: string | null;
    series?: { title?: string | null } | null;
    movie?: { title?: string | null } | null;
    episode?: {
      seasonNumber?: number | null;
      episodeNumber?: number | null;
      title?: string | null;
    } | null;
  }

  interface Answer {
    content: { queueItems: QueueItem[] };
  }

  let {
    application,
    oncount,
  }: {
    application: 'sonarr' | 'radarr';
    /** Called with the number of entries, for the tab of the downloader item. */
    oncount?: (count: number) => void;
  } = $props();

  // svelte-ignore state_referenced_locally
  const name = application === 'sonarr' ? 'Sonarr' : 'Radarr';
  // svelte-ignore state_referenced_locally
  const item = itemData<Answer>(`homepage/${application}/queue`, `homepage${name}QueueRefresh`);

  const downloads = $derived(item.data?.content.queueItems ?? []);

  function two(number: number | null | undefined): string {
    return String(number ?? 0).padStart(2, '0');
  }

  /** What is downloaded: the series or the film, else the name of the release. */
  function nameOf(download: QueueItem): string {
    return download.series?.title || download.movie?.title || download.title || 'Unknown';
  }

  /** The season and the episode, as S02E03, when Sonarr knows them. */
  function episodeOf(download: QueueItem): string {
    const episode = download.episode;
    return episode ? `S${two(episode.seasonNumber)}E${two(episode.episodeNumber)}` : '';
  }

  /** How much of a download is there, in percent. */
  function percentOf(download: QueueItem): number {
    const size = download.size ?? 0;
    if (size <= 0) {
      return 0;
    }
    const done = (size - (download.sizeleft ?? 0)) / size;
    return Math.floor(Math.min(Math.max(done, 0), 1) * 100);
  }

  $effect(() => {
    oncount?.(downloads.length);
  });
</script>

<DownloaderFrame
  kind={application === 'sonarr' ? 'sonarrqueue' : 'radarrqueue'}
  count={downloads.length}
  onrefresh={() => void item.reload()}
>
  {#snippet queuePart()}
    {#if item.error}
      <div role="alert" class="alert alert-error"><span>{name}: {item.error}</span></div>
    {:else if item.data}
      {#if downloads.length === 0}
        <p class="org-queue-empty">Nothing in queue</p>
      {:else}
        <div class="overflow-x-auto">
          <table class="org-queue-table" aria-label="Downloads of {name}">
            <thead>
              <tr>
                <th scope="col">Name</th>
                {#if application === 'sonarr'}
                  <th scope="col">Episode</th>
                  <th scope="col">Title</th>
                {/if}
                <th scope="col" class="org-wide">State</th>
                <th scope="col" class="org-wide">Size</th>
                <th scope="col" class="org-wide">Protocol</th>
                <th scope="col" class="org-wide">Time left</th>
                <th scope="col">Done</th>
              </tr>
            </thead>
            <tbody translate="no">
              {#each downloads as download, index (index)}
                <tr>
                  <td class="org-queue-name">{nameOf(download)}</td>
                  {#if application === 'sonarr'}
                    <td class="whitespace-nowrap">{episodeOf(download)}</td>
                    <td class="org-queue-name">{download.episode?.title ?? ''}</td>
                  {/if}
                  <td class="org-wide">{download.status ?? ''}</td>
                  <td class="org-wide">{sizeText(download.size)}</td>
                  <td class="org-wide">
                    {#if download.protocol}
                      <span class="org-queue-label">{download.protocol}</span>
                    {/if}
                  </td>
                  <td class="org-wide">{timeSpanText(download.timeleft)}</td>
                  <td class="org-queue-done">
                    <QueueBar percent={percentOf(download)} name={nameOf(download)} />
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
