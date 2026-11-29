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
    <h2 class="mb-1 text-lg font-semibold">{title}</h2>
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
  <div class="grid gap-2 lg:grid-cols-3">
    {#if weather}
      {@const now = describe(weather.now.code, weather.now.isDay)}
      {@const units = weather.units}
      <section class="card bg-base-200 lg:col-span-3" aria-label="Weather">
        <div class="card-body gap-2 p-3">
          <p class="flex items-center gap-3">
            <span class="oi-weathericon org-weather-icon-large {now.icon}" aria-hidden="true"
            ></span>
            <span class="text-2xl font-semibold">
              {whole(weather.now.temperature, units.temperature)}
            </span>
            <span>{now.text}</span>
          </p>
          <dl class="flex flex-wrap gap-x-4 text-sm">
            {#if whole(weather.now.feelsLike, units.temperature)}
              <div>
                <dt class="inline">Feels like</dt>
                <dd class="inline">{whole(weather.now.feelsLike, units.temperature)}</dd>
              </div>
            {/if}
            {#if percent(weather.now.humidity)}
              <div>
                <dt class="inline">Humidity</dt>
                <dd class="inline">{percent(weather.now.humidity)}</dd>
              </div>
            {/if}
            {#if whole(weather.now.wind, units.wind)}
              <div>
                <dt class="inline">Wind</dt>
                <dd class="inline">{whole(weather.now.wind, units.wind)}</dd>
              </div>
            {/if}
          </dl>
          <h3 class="text-sm font-medium">Next hours</h3>
          <ul class="org-weather-row flex gap-3 overflow-x-auto text-sm" aria-label="Next hours">
            {#each weather.hours as hour, index (index)}
              <li class="org-weather-cell">
                <div class="opacity-70">{hour.time}</div>
                <span
                  class="oi-weathericon text-xl {describe(hour.code, hour.isDay).icon}"
                  aria-hidden="true"
                ></span>
                <div class="font-medium">{whole(hour.temperature, units.temperature)}</div>
                <div class="text-xs opacity-70">{percent(hour.precipitation)}</div>
              </li>
            {/each}
          </ul>
          <h3 class="text-sm font-medium">Days</h3>
          <ul class="org-weather-row flex gap-3 overflow-x-auto text-sm" aria-label="Days">
            {#each weather.days as day, index (index)}
              <li class="org-weather-cell">
                <div class="opacity-70">{index === 0 ? 'Today' : dayName(day.date)}</div>
                <span
                  class="oi-weathericon text-xl {describe(day.code, true).icon}"
                  aria-hidden="true"
                ></span>
                <div class="font-medium">{whole(day.max, units.temperature)}</div>
                <div class="text-xs opacity-70">{whole(day.min, units.temperature)}</div>
              </li>
            {/each}
          </ul>
        </div>
      </section>
    {/if}
    {#if showAir}
      <section class="card bg-base-200" aria-label="Air quality">
        <div class="card-body gap-1 p-3">
          <h3 class="font-medium">Air quality</h3>
          {#if category}
            <p class="flex items-center gap-2">
              <span class="text-2xl font-semibold">{Math.round(aqi ?? 0)}</span>
              <span class="badge org-weather-aqi-{category.level}">{category.name}</span>
            </p>
          {/if}
          <ul class="text-sm">
            {#each pollutants as [name, value] (name)}
              {#if decimal(value)}
                <li>{name} {decimal(value)} µg/m³</li>
              {/if}
            {/each}
          </ul>
        </div>
      </section>
    {/if}
    {#if pollen}
      <section class="card bg-base-200" aria-label="Pollen">
        <div class="card-body gap-1 p-3">
          <h3 class="font-medium">Pollen</h3>
          {#if noPollen}
            <p class="text-sm">No pollen in the air now</p>
          {:else}
            <ul class="text-sm">
              {#each pollen as kind (kind.kind)}
                <li class="flex justify-between gap-2">
                  <span>{capitalize(kind.kind)}</span>
                  <span>
                    {#if kind.value !== null && kind.value !== undefined}
                      {decimal(kind.value)} grains/m³ · {pollenLevel(kind.value)}
                    {/if}
                  </span>
                </li>
              {/each}
            </ul>
          {/if}
        </div>
      </section>
    {/if}
  </div>
  <p class="mt-2 text-xs opacity-70">
    <a href="https://open-meteo.com/" target="_blank" rel="noopener" class="link">
      Weather data by Open-Meteo
    </a>
  </p>
{/if}
