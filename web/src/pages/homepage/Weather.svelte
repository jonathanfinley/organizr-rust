<script lang="ts">
  // The weather and air item: the weather now, the next hours and days, the air quality and
  // the pollen, all from Open-Meteo.
  import { itemData } from '../../lib/itemData.svelte';
  import { aqiCategory, describe, pollenLevel } from './weatherCodes';

  type Value = number | null | undefined;

  interface Hour {
    time: string;
    temperature: Value;
    code: number;
    isDay: boolean;
    precipitation: Value;
  }

  interface Day {
    date: string;
    max: Value;
    min: Value;
    code: number;
    precipitation: Value;
  }

  interface Forecast {
    units: { temperature?: string | null; wind?: string | null };
    now: {
      time: string;
      temperature: Value;
      feelsLike: Value;
      humidity: Value;
      wind: Value;
      code: number;
      isDay: boolean;
    };
    hours: Hour[];
    days: Day[];
  }

  interface Air {
    usAqi: Value;
    europeanAqi: Value;
    pm2_5: Value;
    pm10: Value;
    ozone: Value;
    nitrogenDioxide: Value;
  }

  interface Answer {
    content: {
      place?: string;
      aqiScale: 'us' | 'european';
      weather: false | Forecast;
      air: false | Air;
      pollen: false | { kind: string; value: Value }[];
    };
  }

  let { title }: { title: string } = $props();

  const item = itemData<Answer>('homepage/weather/data', 'homepageWeatherAndAirRefresh');

  const content = $derived(item.data?.content);
  const weather = $derived(content?.weather || undefined);
  const air = $derived(content?.air || undefined);
  const pollen = $derived(Array.isArray(content?.pollen) ? content.pollen : undefined);
  const noPollen = $derived(!!pollen && pollen.every((kind) => kind.value === 0));
  const scale = $derived<'us' | 'european'>(content?.aqiScale === 'european' ? 'european' : 'us');
  const aqi = $derived(air ? (scale === 'european' ? air.europeanAqi : air.usAqi) : undefined);
  const category = $derived(
    aqi === null || aqi === undefined ? undefined : aqiCategory(scale, aqi),
  );
  const pollutants = $derived<[string, Value][]>(
    air
      ? [
          ['PM2.5', air.pm2_5],
          ['PM10', air.pm10],
          ['Ozone', air.ozone],
          ['NO₂', air.nitrogenDioxide],
        ]
      : [],
  );
  // The section shows when the answer has the index or any pollutant.
  const showAir = $derived(
    category !== undefined || pollutants.some(([, value]) => value !== null && value !== undefined),
  );
  const nothing = $derived(!weather && !showAir && !pollen);
  /** The columns of the row of tiles on a wide screen: one per tile that shows. */
  const tileColumns = $derived(
    ({ 1: '', 2: 'md:grid-cols-2', 3: 'xl:grid-cols-3' } as Record<number, string>)[
      [weather, showAir, pollen].filter(Boolean).length
    ] ?? '',
  );

  const weekday = new Intl.DateTimeFormat('en', { weekday: 'short' });

  /** A number rounded to a whole number, with a unit. Empty when there is no number. */
  function whole(value: Value, unit?: string | null): string {
    if (value === null || value === undefined) return '';
    return `${Math.round(value)} ${unit ?? ''}`.trim();
  }

  /** A number with at most one decimal. */
  function decimal(value: Value): string {
    if (value === null || value === undefined) return '';
    return String(Math.round(value * 10) / 10);
  }

  /** Whether a chance of rain shows as more than 0 %. */
  function isWet(value: Value): boolean {
    return Math.round(value ?? 0) > 0;
  }

  function percent(value: Value): string {
    return value === null || value === undefined ? '' : `${Math.round(value)} %`;
  }

  /** The short name of the weekday of a date "YYYY-MM-DD", read as a calendar date. */
  function dayName(date: string): string {
    const [year = 1970, month = 1, day = 1] = date.split('-').map(Number);
    return weekday.format(new Date(year, month - 1, day));
  }

  function capitalize(text: string): string {
    return text.charAt(0).toUpperCase() + text.slice(1);
  }
</script>

{#if item.error}
  <div role="alert" class="alert alert-error"><span>Weather: {item.error}</span></div>
{:else if item.data}
  {#if title}
    <h2 class="org-item-title">{title}<span aria-hidden="true">:</span></h2>
  {/if}
  {#if content?.place}
    <p class="mb-2 text-sm opacity-70">{content.place}</p>
  {/if}
  {#if nothing}
    <p class="text-sm">
      The weather service gave no data. Look at the place and the kinds of data that are switched
      on.
    </p>
  {/if}
  <div class="grid gap-2.5 {tileColumns}">
    {#if weather}
      {const now = $derived(describe(weather.now.code, weather.now.isDay))}
      {const units = $derived(weather.units)}
      <section class="org-weather-tile" aria-label="Weather now">
        <h3 class="org-weather-heading">Now</h3>
        <p class="flex items-center gap-3">
          <span
            class="oi-weathericon org-weather-icon-large org-weather-tone-{now.tone} {now.icon}"
            aria-hidden="true"
          ></span>
          <span class="text-4xl font-bold whitespace-nowrap">
            {whole(weather.now.temperature, units.temperature)}
          </span>
          <span class="text-lg">{now.text}</span>
        </p>
        <dl class="mt-2 flex flex-wrap gap-x-4 gap-y-1">
          {#if whole(weather.now.feelsLike, units.temperature)}
            <div>
              <dt class="inline opacity-70">Feels like</dt>
              <dd class="inline">{whole(weather.now.feelsLike, units.temperature)}</dd>
            </div>
          {/if}
          {#if percent(weather.now.humidity)}
            <div>
              <dt class="inline opacity-70">Humidity</dt>
              <dd class="inline">{percent(weather.now.humidity)}</dd>
            </div>
          {/if}
          {#if whole(weather.now.wind, units.wind)}
            <div>
              <dt class="inline opacity-70">Wind</dt>
              <dd class="inline">{whole(weather.now.wind, units.wind)}</dd>
            </div>
          {/if}
        </dl>
      </section>
    {/if}
    {#if showAir}
      <section class="org-weather-tile" aria-label="Air quality">
        <h3 class="org-weather-heading">Air quality</h3>
        {#if category}
          <p class="flex items-center gap-3">
            <span class="text-4xl font-bold">{Math.round(aqi ?? 0)}</span>
            <span class="badge org-weather-aqi-{category.level}">{category.name}</span>
          </p>
        {/if}
        <ul class="mt-2 grid grid-cols-2 gap-x-4 gap-y-1">
          {#each pollutants as [name, value] (name)}
            {#if decimal(value)}
              <li class="whitespace-nowrap">
                <span class="opacity-70">{name}</span>
                {decimal(value)} µg/m³
              </li>
            {/if}
          {/each}
        </ul>
      </section>
    {/if}
    {#if pollen}
      <section class="org-weather-tile" aria-label="Pollen">
        <h3 class="org-weather-heading">Pollen</h3>
        {#if noPollen}
          <p>No pollen in the air now</p>
        {:else}
          <ul>
            {#each pollen as kind (kind.kind)}
              <li class="flex justify-between gap-2">
                <span class="opacity-70">{capitalize(kind.kind)}</span>
                <span>
                  {#if kind.value !== null && kind.value !== undefined}
                    {const level = $derived(pollenLevel(kind.value))}
                    {decimal(kind.value)} grains/m³ ·
                    <span class="org-weather-pollen-{level.toLowerCase()}">{level}</span>
                  {/if}
                </span>
              </li>
            {/each}
          </ul>
        {/if}
      </section>
    {/if}
  </div>
  {#if weather}
    {const units = $derived(weather.units)}
    <div class="mt-2.5 grid gap-2.5 xl:grid-cols-2">
      <section class="org-weather-tile min-w-0" aria-label="Next hours">
        <h3 class="org-weather-heading">Next hours</h3>
        <ul class="org-weather-row" aria-label="Next hours">
          {#each weather.hours as hour, index (index)}
            {const sky = $derived(describe(hour.code, hour.isDay))}
            <li class="org-weather-cell">
              <div class="text-sm opacity-70">{hour.time}</div>
              <span
                class="oi-weathericon text-2xl org-weather-tone-{sky.tone} {sky.icon}"
                aria-hidden="true"
              ></span>
              <div class="font-semibold">{whole(hour.temperature, units.temperature)}</div>
              <div
                class={[
                  'text-sm',
                  {
                    'org-weather-wet': isWet(hour.precipitation),
                    'opacity-70': !isWet(hour.precipitation),
                  },
                ]}
              >
                {percent(hour.precipitation)}
              </div>
            </li>
          {/each}
        </ul>
      </section>
      <section class="org-weather-tile min-w-0" aria-label="Days">
        <h3 class="org-weather-heading">Days</h3>
        <ul class="org-weather-row" aria-label="Days">
          {#each weather.days as day, index (index)}
            {const sky = $derived(describe(day.code, true))}
            <li class="org-weather-cell">
              <div class="text-sm opacity-70">{index === 0 ? 'Today' : dayName(day.date)}</div>
              <span
                class="oi-weathericon text-2xl org-weather-tone-{sky.tone} {sky.icon}"
                aria-hidden="true"
              ></span>
              <div class="org-weather-high font-semibold">{whole(day.max, units.temperature)}</div>
              <div class="org-weather-low text-sm">{whole(day.min, units.temperature)}</div>
            </li>
          {/each}
        </ul>
      </section>
    </div>
  {/if}
  <p class="mt-2 text-xs opacity-70">
    <a href="https://open-meteo.com/" target="_blank" rel="noopener" class="link">
      Weather data by Open-Meteo
    </a>
  </p>
{/if}
