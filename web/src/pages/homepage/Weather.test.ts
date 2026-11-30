import { render, screen, within } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';

import { stubApi } from '../../test-helpers';
import Weather from './Weather.svelte';

const WEATHER = {
  units: { temperature: '°F', wind: 'mph' },
  now: {
    time: '13:30',
    temperature: 40.6,
    feelsLike: 37.2,
    humidity: 61,
    wind: 12.4,
    code: 2,
    isDay: true,
  },
  hours: Array.from({ length: 8 }, (_, i) => ({
    time: `${14 + i}:00`,
    temperature: 41 + i,
    code: 61,
    isDay: true,
    precipitation: 30,
  })),
  days: ['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03'].map((date) => ({
    date,
    max: 45.4,
    min: 30.2,
    code: 3,
    precipitation: 10,
  })),
};
const AIR = {
  usAqi: 101.4,
  europeanAqi: 29,
  pm2_5: 12.34,
  pm10: 20,
  ozone: 55.5,
  nitrogenDioxide: 8,
};

function answer(content: Record<string, unknown>) {
  stubApi({
    'GET homepage/weather/data': {
      data: { content: { place: 'Berlin, Germany', aqiScale: 'us', ...content } },
    },
  });
}

describe('Weather', () => {
  it('shows the place, the weather now, the hours and the days', async () => {
    answer({ weather: WEATHER, air: false, pollen: false });
    render(Weather, { title: 'At home' });

    expect(await screen.findByText('Berlin, Germany')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'At home' })).toBeTruthy();
    // The weather now is a tile, as are the air and the pollen; the hours and the days
    // are tiles of their own under them.
    const weather = screen.getByRole('region', { name: 'Weather now' });
    expect(weather.textContent).toContain('41 °F');
    expect(weather.textContent).toContain('Partly cloudy');
    expect(weather.textContent).toContain('Feels like 37 °F');
    expect(weather.textContent).toContain('Humidity 61 %');
    expect(weather.textContent).toContain('Wind 12 mph');
    const hours = within(screen.getByRole('region', { name: 'Next hours' })).getByRole('list', {
      name: 'Next hours',
    });
    expect(within(hours).getAllByRole('listitem')).toHaveLength(8);
    expect(hours.textContent).toContain('14:00');
    expect(hours.textContent).toContain('30 %');
    const days = within(screen.getByRole('region', { name: 'Days' })).getByRole('list', {
      name: 'Days',
    });
    expect(within(days).getAllByRole('listitem')).toHaveLength(5);
    expect(days.textContent).toContain('Today');
    expect(days.textContent).toContain('Mon');
    expect(days.textContent).not.toContain('Sun');
    expect(days.textContent).toContain('45 °F');
    expect(weather.querySelector('.oi-weathericon.wi-day-sunny-overcast')).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Pollen' })).toBeNull();
  });

  it('shows the air quality by the scale', async () => {
    answer({ weather: false, air: AIR, pollen: false });
    const { unmount } = render(Weather, { title: '' });
    let air = await screen.findByRole('region', { name: 'Air quality' });
    expect(air.textContent).toContain('101');
    expect(air.textContent).toContain('Unhealthy for Sensitive Groups');
    expect(air.textContent).toContain('PM2.5 12.3 µg/m³');
    expect(air.textContent).toContain('Ozone 55.5 µg/m³');
    expect(air.querySelector('.org-weather-aqi-3')).toBeTruthy();
    expect(screen.queryByRole('heading', { level: 2 })).toBeNull();
    unmount();

    answer({ aqiScale: 'european', weather: false, air: AIR, pollen: false });
    render(Weather, { title: '' });
    air = await screen.findByRole('region', { name: 'Air quality' });
    expect(air.textContent).toContain('Fair');
    expect(air.querySelector('.org-weather-aqi-2')).toBeTruthy();
  });

  it('shows the pollutants when the chosen index is missing', async () => {
    answer({
      weather: false,
      air: { ...AIR, usAqi: null, pm2_5: 9.7, pm10: null, ozone: null, nitrogenDioxide: null },
      pollen: false,
    });
    render(Weather, { title: '' });
    const air = await screen.findByRole('region', { name: 'Air quality' });
    expect(air.textContent).toContain('PM2.5 9.7 µg/m³');
    expect(air.querySelector('.badge')).toBeNull();
    expect(screen.queryByText(/The weather service gave no data/)).toBeNull();
  });

  it('shows the pollen when the check found some', async () => {
    answer({ weather: false, air: false, pollen: [{ kind: 'grass', value: 12 }] });
    render(Weather, { title: '' });
    const pollen = await screen.findByRole('region', { name: 'Pollen' });
    expect(pollen.textContent).toContain('Grass');
    expect(pollen.textContent).toContain('12 grains/m³');
    expect(pollen.textContent).toContain('Moderate');
    // The level has the color of its level.
    expect(pollen.querySelector('.org-weather-pollen-moderate')?.textContent).toBe('Moderate');
  });

  it('colors the icons, the chance of rain and the high and low of a day', async () => {
    answer({ weather: WEATHER, air: false, pollen: false });
    render(Weather, { title: '' });
    const now = await screen.findByRole('region', { name: 'Weather now' });
    // Partly cloudy by day: the sun.
    expect(now.querySelector('.org-weather-tone-sun')).not.toBeNull();
    const hours = screen.getByRole('region', { name: 'Next hours' });
    expect(hours.querySelectorAll('.org-weather-tone-rain')).toHaveLength(8);
    expect(hours.querySelectorAll('.org-weather-wet')).toHaveLength(8);
    const days = screen.getByRole('region', { name: 'Days' });
    expect(days.querySelectorAll('.org-weather-tone-cloud')).toHaveLength(5);
    expect(days.querySelector('.org-weather-high')?.textContent).toContain('45');
    expect(days.querySelector('.org-weather-low')?.textContent).toContain('30');
  });

  it('says so when every pollen count is zero', async () => {
    answer({
      weather: false,
      air: false,
      pollen: [
        { kind: 'grass', value: 0 },
        { kind: 'birch', value: 0 },
      ],
    });
    render(Weather, { title: '' });
    const pollen = await screen.findByRole('region', { name: 'Pollen' });
    expect(pollen.textContent).toContain('No pollen in the air now');
    expect(within(pollen).queryByRole('list')).toBeNull();
  });

  it('uses the US scale when the scale is unknown', async () => {
    answer({ aqiScale: '', weather: false, air: AIR, pollen: false });
    render(Weather, { title: '' });
    const air = await screen.findByRole('region', { name: 'Air quality' });
    expect(air.textContent).toContain('Unhealthy for Sensitive Groups');
  });

  it('links to the data provider', async () => {
    answer({ weather: WEATHER, air: false, pollen: false });
    render(Weather, { title: '' });
    const link = await screen.findByRole('link', { name: 'Weather data by Open-Meteo' });
    expect(link.getAttribute('href')).toBe('https://open-meteo.com/');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener');
  });

  it('says so when the service gave nothing', async () => {
    answer({ weather: false, air: false, pollen: false });
    render(Weather, { title: '' });
    expect(
      await screen.findByText(
        'The weather service gave no data. Look at the place and the kinds of data that are switched on.',
      ),
    ).toBeTruthy();
  });
});
