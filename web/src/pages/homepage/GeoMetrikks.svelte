<script lang="ts">
  // The GeoMetrikks item: the traffic of a reverse proxy by GeoMetrikks, in cards for the
  // sections that the settings switch on. PHP Organizr has no such item (D-215).
  import {
    cards,
    trendSpoken,
    trendText,
    WINDOWS,
    type GeoMetrikksAnswer,
  } from '../../lib/geometrikks';
  import { itemData } from '../../lib/itemData.svelte';

  const item = itemData<GeoMetrikksAnswer>(
    'homepage/geometrikks/data',
    'homepageGeoMetrikksRefresh',
  );

  /** The columns of a section on wide screens, as GeoMetrikks sets them. */
  const COLUMNS: Record<string, string> = {
    traffic: 'sm:grid-cols-2 lg:grid-cols-4',
    status: 'sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5',
    performance: 'sm:grid-cols-2 lg:grid-cols-4',
    origin: 'sm:grid-cols-2 lg:grid-cols-3',
    instances: 'sm:grid-cols-2 lg:grid-cols-3',
    ingestion: 'sm:grid-cols-2 lg:grid-cols-4',
    crowdsec: 'sm:grid-cols-2 lg:grid-cols-4',
  };

  const sections = $derived(item.data ? cards(item.data, Date.now()) : []);
</script>

{#if item.error}
  <div role="alert" class="alert alert-error"><span>GeoMetrikks: {item.error}</span></div>
{:else if item.data}
  <div class="mb-2 flex flex-wrap items-baseline justify-between gap-2">
    {#if item.data.options.titleToggle}
      <!-- The heading takes the free width, so its line (::after) reaches the window label. -->
      <h2 class="org-item-title min-w-0 flex-1">
        {item.data.options.title}<span aria-hidden="true">:</span>
      </h2>
    {/if}
    <span class="text-sm opacity-70">{WINDOWS[item.data.options.window] ?? ''}</span>
  </div>
  {#each sections as section (section.id)}
    <section class="mb-3" aria-label={section.title}>
      <h3 class="mb-1 text-sm opacity-70">{section.title}</h3>
      {#if section.note}
        <p class="text-sm opacity-70">{section.note}</p>
      {:else}
        <div class="grid gap-2.5 {COLUMNS[section.id]}">
          {#each section.cards as card (card.label)}
            <div
              class="org-tile {card.tone
                ? `org-tone-${card.tone}`
                : ''} bg-[#2d2c2c] p-4 text-white shadow-sm"
            >
              <p class="truncate text-sm opacity-70">{card.label}</p>
              <p class="org-gmk-value truncate text-2xl font-bold" translate="no">{card.value}</p>
              {#if card.subtitle}
                <p class="truncate text-sm opacity-70">{card.subtitle}</p>
              {/if}
              {#if card.change}
                <p
                  class="org-gmk-trend text-sm {card.change.good
                    ? 'org-tone-success'
                    : 'org-tone-error'}"
                >
                  <span aria-hidden="true">{trendText(card.change.percent)}</span>
                  <span class="sr-only">{trendSpoken(card.change.percent, card.change.good)}</span>
                </p>
              {/if}
            </div>
          {/each}
        </div>
        {#each section.footnote ?? [] as line (line)}
          <p class="mt-1 text-sm opacity-70">{line}</p>
        {/each}
      {/if}
    </section>
  {/each}
{/if}
