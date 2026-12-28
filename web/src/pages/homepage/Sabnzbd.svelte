<script lang="ts">
  // The SABnzbd item: the downloads in the queue, and the last ones that are done.
  import { api, failureText } from '../../lib/api';
  import { itemData } from '../../lib/itemData.svelte';
  import { sizeText } from '../../lib/queue';
  import { session } from '../../lib/session.svelte';
  import DownloaderFrame from './DownloaderFrame.svelte';
  import QueueBar from './QueueBar.svelte';

  interface Slot {
    nzo_id: string;
    filename?: string;
    status?: string;
    percentage?: string | number;
    timeleft?: string;
    cat?: string;
    size?: string;
  }

  interface Done {
    nzo_id?: string;
    name?: string;
    status?: string;
    category?: string;
    /** The size in bytes. */
    bytes?: number | string;
    size?: string;
  }

  interface Answer {
    content:
      | false
      | {
          queueItems?: { queue?: { paused?: boolean; speed?: string; slots?: Slot[] } };
          historyItems?: { history?: { slots?: Done[] } };
        };
  }

  /** How many downloads of the history are shown. */
  const HISTORY = 10;

  let {
    oncount,
  }: {
    /** Called with the number of entries, for the tab of the downloader item. */
    oncount?: (count: number) => void;
  } = $props();

  const item = itemData<Answer>('homepage/sabnzbd/queue', 'sabnzbdRefresh');

  const content = $derived(item.data?.content || null);
  const queue = $derived(content?.queueItems?.queue);
  const slots = $derived(queue?.slots ?? []);
  const done = $derived((content?.historyItems?.history?.slots ?? []).slice(0, HISTORY));

  let busy = $state(false);
  let error = $state<string | null>(null);

  /** Pauses or resumes the queue, or one download of it. */
  async function change(action: 'pause' | 'resume', target: string) {
    busy = true;
    error = null;
    try {
      await api('POST', `homepage/sabnzbd/queue/${action}`, { target });
      await item.reload();
    } catch (failure) {
      error = failureText(failure);
    } finally {
      busy = false;
    }
  }

  $effect(() => {
    oncount?.(slots.length);
  });
</script>

<DownloaderFrame
  kind="sabnzbd"
  count={slots.length}
  paused={session.canManage && queue ? (queue.paused ?? false) : null}
  {busy}
  onpause={() => change(queue?.paused ? 'resume' : 'pause', 'main')}
>
  {#snippet queuePart()}
    {#if item.error}
      <div role="alert" class="alert alert-error"><span>SABnzbd: {item.error}</span></div>
    {:else if item.data}
      {#if error}
        <div role="alert" class="alert alert-error mb-2"><span>{error}</span></div>
      {/if}
      {#if !content}
        <p class="org-queue-empty">SABnzbd gave no answer. Look at its address and its API key.</p>
      {:else if slots.length === 0}
        <p class="org-queue-empty">Nothing in queue</p>
      {:else}
        <div class="overflow-x-auto">
          <table class="org-queue-table" aria-label="Downloads of SABnzbd">
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col" class="org-wide">State</th>
                {#if session.canManage}
                  <th scope="col">Action</th>
                {/if}
                <th scope="col" class="org-wide">Category</th>
                <th scope="col" class="org-wide">Size</th>
                <th scope="col" class="org-wide">Time left</th>
                <th scope="col">Done</th>
              </tr>
            </thead>
            <tbody translate="no">
              {#each slots as slot (slot.nzo_id)}
                {const percent = $derived(Math.floor(Number(slot.percentage) || 0))}
                {const paused = $derived(slot.status === 'Paused')}
                {const name = $derived(slot.filename ?? '')}
                <tr>
                  <td class="org-queue-name">{name}</td>
                  <td class="org-wide">{slot.status ?? ''}</td>
                  {#if session.canManage}
                    <td class="org-queue-action">
                      {#if paused || percent < 100}
                        <button
                          type="button"
                          disabled={busy}
                          aria-label="{paused ? 'Resume' : 'Pause'} {name || 'the download'}"
                          onclick={() => change(paused ? 'resume' : 'pause', slot.nzo_id)}
                        >
                          <i
                            class="oi oi-fontawesome {paused ? 'fa-play' : 'fa-pause'}"
                            aria-hidden="true"
                          ></i>
                        </button>
                      {/if}
                    </td>
                  {/if}
                  <td class="org-wide">
                    {#if slot.cat}<span class="org-queue-label">{slot.cat}</span>{/if}
                  </td>
                  <td class="org-wide">{slot.size ?? ''}</td>
                  <td class="org-wide">
                    {slot.timeleft === '0:00:00' ? '' : (slot.timeleft ?? '')}
                  </td>
                  <td class="org-queue-done">
                    <QueueBar {percent} name={name || 'the download'} />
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
    {#if done.length === 0}
      <p class="org-queue-empty">Nothing in history</p>
    {:else}
      <div class="overflow-x-auto">
        <table class="org-queue-table" aria-label="Last downloads of SABnzbd">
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
            {#each done as one, index (one.nzo_id ?? index)}
              <tr>
                <td class="org-queue-name">{one.name ?? ''}</td>
                <td class="org-wide">{one.status ?? ''}</td>
                <td class="org-wide">
                  {#if one.category}<span class="org-queue-label">{one.category}</span>{/if}
                </td>
                <td class="org-wide">{one.size ?? sizeText(one.bytes)}</td>
                <td class="org-queue-done">
                  <QueueBar percent={100} name={one.name || 'the download'} />
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}
  {/snippet}
</DownloaderFrame>
