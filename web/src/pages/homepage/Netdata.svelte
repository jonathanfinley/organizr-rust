<script lang="ts">
  // The Netdata item: up to seven charts of a Netdata install, drawn like the rings and the
  // gauges of the Netdata dashboard. The server resolves each chart: this only draws it.
  import { itemData } from '../../lib/itemData.svelte';
  import { partOf } from '../../lib/monitors';

  interface Chart {
    /** The slot of the chart in the settings, 1 to 7. */
    number: number;
    title: string;
    /** `ring`, `gauge` or `number`. */
    display: string;
    /** The scaled value, `null` when Netdata gave no number. */
    value: number | null;
    /** The scaled units, for example `MiB/s` or `%`. */
    units: string;
    /** The value as a part of the scale, 0 to 100, `null` when Netdata gave no number. */
    percent: number | null;
    /** The top of the scale, in the units of the value. */
    max: number | null;
    /** The color for this value, for example `#2ecc71`. */
    color: string;
    /** `lg`, `md` or `sm`. */
    size: string;
    lg: boolean;
    md: boolean;
    sm: boolean;
    /** Why the chart has no number. */
    error?: string;
  }

  interface Answer {
    data: Chart[];
    /** Always empty: the server keeps the address of Netdata. */
    url: string;
    /** Why no chart shows, for example a Netdata without the v3 API. */
    error?: string;
  }

  const item = itemData<Answer>('homepage/netdata/data', 'homepageNetdataRefresh');

  const charts = $derived(item.data?.data ?? []);

  /** The length of the ring: a circle with the radius 45. */
  const RING = 2 * Math.PI * 45;

  /** The gauge: an arc of 240 degrees, from -120 to +120 (0 is the top), with the radius 40. */
  const GAUGE_RADIUS = 40;
  const GAUGE_ANGLE = 120;
  const GAUGE = ((2 * GAUGE_ANGLE) / 360) * 2 * Math.PI * GAUGE_RADIUS;

  /** A point of the circle around the center of the gauge, at an angle from the top. */
  function point(angle: number, radius: number): { x: number; y: number } {
    const radians = (angle * Math.PI) / 180;
    return {
      x: Number((50 + radius * Math.sin(radians)).toFixed(2)),
      y: Number((50 - radius * Math.cos(radians)).toFixed(2)),
    };
  }

  const START = point(-GAUGE_ANGLE, GAUGE_RADIUS);
  const END = point(GAUGE_ANGLE, GAUGE_RADIUS);
  const GAUGE_PATH = `M ${START.x} ${START.y} A ${GAUGE_RADIUS} ${GAUGE_RADIUS} 0 1 1 ${END.x} ${END.y}`;

  /** A tick every 24 degrees, inside the arc: 11 ticks from end to end. */
  const TICKS = Array.from({ length: 11 }, (_, index) => {
    const angle = -GAUGE_ANGLE + index * 24;
    return { from: point(angle, 29), to: point(angle, 33) };
  });

  const MEDIUM = { ring: 160, gauge: 250 };
  const WIDTHS: Record<string, { ring: number; gauge: number }> = {
    lg: { ring: 180, gauge: 300 },
    sm: { ring: 140, gauge: 220 },
  };

  function widthOf(chart: Chart): number {
    const size = WIDTHS[chart.size] ?? MEDIUM;
    return chart.display === 'gauge' ? size.gauge : size.ring;
  }

  /** The kind of figure: a ring for every display that is not a gauge or a number. */
  function kindOf(chart: Chart): 'ring' | 'gauge' | 'number' {
    return chart.display === 'gauge' || chart.display === 'number' ? chart.display : 'ring';
  }

  /** The class of each kind of figure, written out so that a search finds each name. */
  const KIND_CLASS = {
    ring: 'org-netdata-ring',
    gauge: 'org-netdata-gauge',
    number: 'org-netdata-number',
  } as const;

  /**
   * A value with at most three significant digits and at most two decimals. `trim` drops
   * the trailing zeros, for the limits of a gauge (`100`, not `100.0`).
   */
  function format(value: number | null, trim = false): string {
    if (value === null || !Number.isFinite(value)) {
      return '–';
    }
    const digits = Math.max(1, Math.floor(Math.log10(Math.abs(value) || 1)) + 1);
    let decimals = Math.min(2, Math.max(0, 3 - digits));
    let text = value.toFixed(decimals);
    // Rounding up may add a digit (99.96 is 100.0): drop a decimal for it.
    if (decimals > 0 && Math.abs(Number(text)) >= 10 ** digits) {
      decimals -= 1;
      text = value.toFixed(decimals);
    }
    return trim ? String(Number(text)) : text;
  }

  /** On which widths of the screen a chart shows. */
  function shownOn(chart: Chart): string {
    return [
      chart.sm ? 'inline-block' : 'hidden',
      chart.md ? 'md:inline-block' : 'md:hidden',
      chart.lg ? 'lg:inline-block' : 'lg:hidden',
    ].join(' ');
  }
</script>

{#snippet reading(chart: Chart)}
  <!-- The value and its units, inside the ring or the gauge. -->
  <span class="org-netdata-value">{format(chart.value)}</span>
  <span class="org-netdata-units">{chart.units}</span>
{/snippet}

{#if item.error}
  <div role="alert" class="alert alert-error"><span>Netdata: {item.error}</span></div>
{:else if item.data?.error}
  <div role="alert" class="alert alert-error"><span>{item.data.error}</span></div>
{:else if item.data}
  {#if charts.length === 0}
    <p class="text-sm">Netdata has no chart. Switch a chart on in the settings.</p>
  {/if}
  <div class="org-netdata" role="group" aria-label="Netdata">
    {#each charts as chart (chart.number)}
      {const title = $derived(chart.title || `Chart ${chart.number}`)}
      {#if chart.error}
        <figure
          class="{shownOn(chart)} org-netdata-chart org-netdata-error"
          style:width="{widthOf(chart)}px"
          aria-label="{title}: {chart.error}"
        >
          <figcaption class="org-netdata-title">{title}</figcaption>
          <p>{chart.error}</p>
        </figure>
      {:else}
        {const kind = $derived(kindOf(chart))}
        {const part = $derived(partOf(chart.percent))}
        <figure
          class="{shownOn(chart)} org-netdata-chart {KIND_CLASS[kind]}"
          style:width="{widthOf(chart)}px"
          aria-label="{title}: {format(chart.value)} {chart.units}"
        >
          <figcaption class="org-netdata-title">{title}</figcaption>
          {#if kind === 'ring'}
            <div class="relative">
              <svg viewBox="0 0 100 100" aria-hidden="true">
                <circle
                  cx="50"
                  cy="50"
                  r="45"
                  fill="none"
                  class="org-netdata-track"
                  stroke-width="6"
                />
                {#if part > 0}
                  <circle
                    cx="50"
                    cy="50"
                    r="45"
                    fill="none"
                    class="org-netdata-arc"
                    stroke={chart.color}
                    stroke-width="6"
                    stroke-linecap="round"
                    stroke-dasharray="{(part / 100) * RING} {RING}"
                    transform="rotate(-90 50 50)"
                  />
                {/if}
              </svg>
              <div class="absolute inset-0 grid place-content-center">{@render reading(chart)}</div>
            </div>
          {:else if kind === 'gauge'}
            <div class="relative">
              <svg viewBox="0 0 100 76" aria-hidden="true">
                <path
                  d={GAUGE_PATH}
                  fill="none"
                  class="org-netdata-track"
                  stroke-width="10"
                  stroke-linecap="butt"
                />
                {#if part > 0}
                  <path
                    d={GAUGE_PATH}
                    fill="none"
                    class="org-netdata-arc"
                    stroke={chart.color}
                    stroke-width="10"
                    stroke-linecap="butt"
                    stroke-dasharray="{(part / 100) * GAUGE} {GAUGE}"
                  />
                {/if}
                {#each TICKS as tick, index (index)}
                  <line
                    class="org-netdata-tick"
                    x1={tick.from.x}
                    y1={tick.from.y}
                    x2={tick.to.x}
                    y2={tick.to.y}
                  />
                {/each}
              </svg>
              <!-- Centered on the center of the arc, which is at two thirds of the height. -->
              <div class="absolute inset-x-0 top-[32%] bottom-0 grid place-content-center">
                {@render reading(chart)}
              </div>
            </div>
            <div class="org-netdata-limits">
              <span>0</span>
              <span>{format(chart.max, true)}</span>
            </div>
          {:else}
            <div class="grid">{@render reading(chart)}</div>
          {/if}
        </figure>
      {/if}
    {/each}
  </div>
{/if}
