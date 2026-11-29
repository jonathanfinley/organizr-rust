<script lang="ts">
  // The Pi-hole item: how many requests each install got in the last 24 hours, how many
  // it blocked, how many domains its blocklists hold, and the domains it blocked most.
  // The tiles look like those of the AdGuard Home item and of PHP Organizr.
  import { itemData } from '../../lib/itemData.svelte';
  import { grouped, numberOf } from '../../lib/monitors';

  interface Blocked {
    domain: string;
    count: number;
  }

  interface Statistics {
    sum_queries?: number;
    sum_blocked?: number;
    percent_blocked?: number;
    /** The number of domains on the blocklists. */
    domains_being_blocked?: number;
    top_blocked?: Blocked[];
  }

  interface Answer {
    /** The statistics of each install, by the address of its API. An install that refused
     * the password has an empty object. */
    data?: Record<string, Statistics>;
    options: { combine: boolean; title: boolean };
  }

  interface Row {
    name: string;
    queries: number;
    blocked: number;
    percent: number;
    /** The number of domains on the blocklists, or `null` when Pi-hole sent none. */
    listed: number | null;
    top: Blocked[];
  }

  /** How many of the most blocked domains are listed. */
  const TOP = 5;

  const item = itemData<Answer>('homepage/pihole/stats', 'homepagePiholeRefresh');

  const answered = (statistics: Statistics): boolean => numberOf(statistics.sum_queries) !== null;

  const rows = $derived.by((): Row[] => {
    const installs: Row[] = Object.entries(item.data?.data ?? {})
      .filter(([, statistics]) => answered(statistics))
      .map(([name, statistics]) => ({
        name,
        queries: numberOf(statistics.sum_queries) ?? 0,
        blocked: numberOf(statistics.sum_blocked) ?? 0,
        percent: numberOf(statistics.percent_blocked) ?? 0,
        listed: numberOf(statistics.domains_being_blocked),
        top: (statistics.top_blocked ?? []).slice(0, TOP),
      }));
    if (!item.data?.options.combine || installs.length < 2) {
      return installs;
    }
    const sum = (pick: (row: Row) => number) =>
      installs.reduce((total, row) => total + pick(row), 0);
    const queries = sum((row) => row.queries);
    const blocked = sum((row) => row.blocked);
    // Installs usually share their blocklists, so the largest list stands for all.
    const lists = installs.map((row) => row.listed).filter((listed) => listed !== null);
    const counts: Record<string, number> = {};
    for (const { domain, count } of installs.flatMap((row) => row.top)) {
      counts[domain] = (counts[domain] ?? 0) + count;
    }
    return [
      {
        name: 'All installs',
        queries,
        blocked,
        percent: queries > 0 ? (blocked / queries) * 100 : 0,
        listed: lists.length > 0 ? Math.max(...lists) : null,
        top: Object.entries(counts)
          .map(([domain, count]) => ({ domain, count }))
          .sort((one, other) => other.count - one.count)
          .slice(0, TOP),
      },
    ];
  });

  /** The installs that sent no statistics: the password is missing or wrong. */
  const refused = $derived(
    Object.entries(item.data?.data ?? {})
      .filter(([, statistics]) => !answered(statistics))
      .map(([name]) => name),
  );

  /** The tiles of one row, in the colors of PHP Organizr. */
  function tilesOf(row: Row) {
    return [
      { title: 'Total Queries', color: '#00a65a', icon: 'fa-globe', text: grouped(row.queries) },
      {
        title: 'Queries Blocked',
        color: '#00c0ef',
        icon: 'fa-hand-paper-o',
        text: grouped(row.blocked),
      },
      {
        title: 'Percent Blocked',
        color: '#f39c12',
        icon: 'fa-pie-chart',
        text: `${row.percent.toFixed(1)}%`,
      },
      {
        title: 'Domains on Blocklist',
        color: '#dd4b39',
        icon: 'fa-list',
        text: row.listed === null ? '–' : grouped(row.listed),
      },
    ];
  }
</script>

{#if item.error}
  <div role="alert" class="alert alert-error"><span>Pi-hole: {item.error}</span></div>
{:else if item.data}
  {#if item.data.options.title}
    <h2 class="org-item-title">Pi-hole<span aria-hidden="true">:</span></h2>
  {/if}
  {#if rows.length === 0 && refused.length === 0}
    <p class="text-sm">Pi-hole gave no answer. Look at its address.</p>
  {/if}
  {#each refused as name (name)}
    <p class="text-sm">{name} gave no numbers. Look at its password.</p>
  {/each}
  {#each rows as row (row.name)}
    <section class="mb-2.5" aria-label="Pi-hole {row.name}">
      {#if rows.length > 1 || item.data.options.combine}
        <h3 class="mb-1 text-sm opacity-70">{row.name}</h3>
      {/if}
      <div class="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
        {#each tilesOf(row) as tile (tile.title)}
          <div
            class="org-pihole-card flex items-center justify-between gap-2 p-5 text-white"
            style:--org-state={tile.color}
          >
            <div class="min-w-0">
              <p>{tile.title}</p>
              <p class="truncate text-4xl font-bold">{tile.text}</p>
            </div>
            <i class="oi oi-fontawesome {tile.icon} text-7xl opacity-40" aria-hidden="true"></i>
          </div>
        {/each}
      </div>
      {#if row.top.length > 0}
        <div class="mt-2.5 rounded-box bg-base-200 p-3 sm:max-w-md">
          <h4 class="mb-1 text-sm font-medium">Top Blocked Domains</h4>
          <ol class="text-sm">
            {#each row.top as entry (entry.domain)}
              <li class="flex justify-between gap-4">
                <span class="truncate" title={entry.domain}>{entry.domain}</span>
                <span class="shrink-0 tabular-nums opacity-70">{grouped(entry.count)}</span>
              </li>
            {/each}
          </ol>
        </div>
      {/if}
    </section>
  {/each}
{/if}
