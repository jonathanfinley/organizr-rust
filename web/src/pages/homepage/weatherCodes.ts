// The weather codes of the WMO, as Open-Meteo gives them, with a text and an icon of the
// weather icon font (`../../icons/weathericon.css`).

interface Kind {
  text: string;
  day: string;
  night: string;
}

const KINDS: Record<number, Kind> = {
  0: { text: 'Clear sky', day: 'wi-day-sunny', night: 'wi-night-clear' },
  1: { text: 'Mainly clear', day: 'wi-day-sunny-overcast', night: 'wi-night-partly-cloudy' },
  2: { text: 'Partly cloudy', day: 'wi-day-sunny-overcast', night: 'wi-night-partly-cloudy' },
  3: { text: 'Overcast', day: 'wi-cloudy', night: 'wi-cloudy' },
  45: { text: 'Fog', day: 'wi-day-fog', night: 'wi-night-fog' },
  48: { text: 'Rime fog', day: 'wi-day-fog', night: 'wi-night-fog' },
  51: { text: 'Light drizzle', day: 'wi-day-sprinkle', night: 'wi-night-sprinkle' },
  53: { text: 'Drizzle', day: 'wi-day-sprinkle', night: 'wi-night-sprinkle' },
  55: { text: 'Dense drizzle', day: 'wi-day-sprinkle', night: 'wi-night-sprinkle' },
  56: { text: 'Light freezing drizzle', day: 'wi-day-sleet', night: 'wi-night-sleet' },
  57: { text: 'Freezing drizzle', day: 'wi-day-sleet', night: 'wi-night-sleet' },
  61: { text: 'Light rain', day: 'wi-day-rain', night: 'wi-night-rain' },
  63: { text: 'Rain', day: 'wi-day-rain', night: 'wi-night-rain' },
  65: { text: 'Heavy rain', day: 'wi-day-rain', night: 'wi-night-rain' },
  66: { text: 'Light freezing rain', day: 'wi-day-rain-mix', night: 'wi-night-rain-mix' },
  67: { text: 'Freezing rain', day: 'wi-day-rain-mix', night: 'wi-night-rain-mix' },
  71: { text: 'Light snow', day: 'wi-day-snow', night: 'wi-night-snow' },
  73: { text: 'Snow', day: 'wi-day-snow', night: 'wi-night-snow' },
  75: { text: 'Heavy snow', day: 'wi-day-snow', night: 'wi-night-snow' },
  77: { text: 'Snow grains', day: 'wi-day-hail', night: 'wi-night-hail' },
  80: { text: 'Light showers', day: 'wi-day-showers', night: 'wi-night-showers' },
  81: { text: 'Showers', day: 'wi-day-showers', night: 'wi-night-showers' },
  82: { text: 'Heavy showers', day: 'wi-day-storm-showers', night: 'wi-night-storm-showers' },
  85: { text: 'Light snow showers', day: 'wi-day-snow', night: 'wi-night-snow' },
  86: { text: 'Snow showers', day: 'wi-day-snow', night: 'wi-night-snow' },
  95: { text: 'Thunderstorm', day: 'wi-day-thunderstorm', night: 'wi-night-thunderstorm' },
  96: { text: 'Thunderstorm with hail', day: 'wi-day-hail', night: 'wi-night-hail' },
  99: { text: 'Thunderstorm with heavy hail', day: 'wi-day-hail', night: 'wi-night-hail' },
};

/** The color of a weather icon: the sun, the moon, clouds, fog, rain, sleet, snow, a storm. */
export type WeatherTone =
  'sun' | 'moon' | 'cloud' | 'fog' | 'rain' | 'sleet' | 'snow' | 'storm' | 'none';

/** The color of an icon of the weather icon font, by what it shows most. */
export function toneOf(icon: string): WeatherTone {
  if (icon.includes('thunderstorm') || icon.includes('storm')) return 'storm';
  if (icon.includes('snow') || icon.includes('hail')) return 'snow';
  if (icon.includes('sleet') || icon.includes('rain-mix')) return 'sleet';
  if (icon.includes('rain') || icon.includes('showers') || icon.includes('sprinkle')) return 'rain';
  if (icon.includes('fog')) return 'fog';
  if (icon.startsWith('wi-night-')) return 'moon';
  if (icon.includes('sunny')) return 'sun';
  if (icon.includes('cloudy')) return 'cloud';
  return 'none';
}

/** The text, the icon class and the color of a weather code, for the day or the night. */
export function describe(
  code: number,
  isDay: boolean,
): { text: string; icon: string; tone: WeatherTone } {
  const kind = KINDS[code];
  if (!kind) {
    return { text: 'Unknown', icon: 'wi-na', tone: 'none' };
  }
  const icon = isDay ? kind.day : kind.night;
  return { text: kind.text, icon, tone: toneOf(icon) };
}

const AQI_BOUNDS = {
  us: [
    [50, 'Good'],
    [100, 'Moderate'],
    [150, 'Unhealthy for Sensitive Groups'],
    [200, 'Unhealthy'],
    [300, 'Very Unhealthy'],
  ],
  european: [
    [20, 'Good'],
    [40, 'Fair'],
    [60, 'Moderate'],
    [80, 'Poor'],
    [100, 'Very Poor'],
  ],
} as const;

const AQI_LAST = { us: 'Hazardous', european: 'Extremely Poor' } as const;

/** The category of an air quality index on its scale, and its level from 1 to 6. */
export function aqiCategory(
  scale: 'us' | 'european',
  value: number,
): { name: string; level: 1 | 2 | 3 | 4 | 5 | 6 } {
  const bounds = AQI_BOUNDS[scale];
  const index = bounds.findIndex(([top]) => value <= top);
  const found = bounds[index];
  if (!found) {
    return { name: AQI_LAST[scale], level: 6 };
  }
  return { name: found[1], level: (index + 1) as 1 | 2 | 3 | 4 | 5 };
}

/** The level of a pollen count in grains per cubic meter. */
export function pollenLevel(value: number): 'None' | 'Low' | 'Moderate' | 'High' {
  if (value <= 0) return 'None';
  if (value < 10) return 'Low';
  if (value < 50) return 'Moderate';
  return 'High';
}
