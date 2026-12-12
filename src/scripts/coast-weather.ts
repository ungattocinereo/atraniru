// Live weather and sea state for Atrani from Open-Meteo (free, no key, nothing about the visitor is sent).
const PLACE = 'latitude=40.636&longitude=14.609';
const SEA = 'latitude=40.62&longitude=14.61';
const FORECAST = `https://api.open-meteo.com/v1/forecast?${PLACE}&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m,wind_gusts_10m,wind_direction_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset&wind_speed_unit=ms&timezone=Europe%2FRome&forecast_days=6`;
const MARINE = `https://marine-api.open-meteo.com/v1/marine?${SEA}&current=sea_surface_temperature,wave_height&timezone=Europe%2FRome`;

export interface WeatherNow { temperature: number; feels: number; code: number; wind: number; gusts: number; windFrom: number }
export interface SeaNow { temperature: number; wave: number }
export interface WeatherDay { date: string; code: number; high: number; low: number; rain: number; sunrise: string; sunset: string }

async function getJson(url: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(10_000), referrerPolicy: 'no-referrer' });
  if (!response.ok) throw new Error(`Weather request failed: ${response.status}`);
  return response.json();
}

export async function loadCoastWeather(): Promise<{ now: WeatherNow; sea: SeaNow | null; days: WeatherDay[] }> {
  const [forecast, marine] = await Promise.all([getJson(FORECAST), getJson(MARINE).catch(() => null)]);
  const { current, daily } = forecast;
  const hasSea = marine && typeof marine.current?.sea_surface_temperature === 'number' && typeof marine.current?.wave_height === 'number';
  return {
    now: {
      temperature: current.temperature_2m, feels: current.apparent_temperature, code: current.weather_code,
      wind: current.wind_speed_10m, gusts: current.wind_gusts_10m, windFrom: current.wind_direction_10m,
    },
    sea: hasSea ? { temperature: marine.current.sea_surface_temperature, wave: marine.current.wave_height } : null,
    days: daily.time.map((date: string, i: number) => ({
      date, code: daily.weather_code[i], high: daily.temperature_2m_max[i], low: daily.temperature_2m_min[i],
      rain: daily.precipitation_probability_max[i] ?? 0, sunrise: daily.sunrise[i].slice(11), sunset: daily.sunset[i].slice(11),
    })),
  };
}

/** WMO weather code in plain Russian. */
export function skyText(code: number): string {
  if (code === 0) return 'ясно';
  if (code <= 2) return 'немного облаков';
  if (code === 3) return 'облачно';
  if (code <= 48) return 'туман';
  if (code <= 57) return 'морось';
  if (code <= 67) return 'дождь';
  if (code <= 77) return 'снег';
  if (code <= 82) return 'ливень';
  if (code <= 86) return 'снегопад';
  return 'гроза';
}

export function windSide(degrees: number): string {
  return ['северный', 'северо-восточный', 'восточный', 'юго-восточный', 'южный', 'юго-западный', 'западный', 'северо-западный'][Math.round(degrees / 45) % 8];
}

/** One sentence about swimming. It describes the numbers above and never replaces the flag on the beach. */
export function seaVerdict(now: WeatherNow, sea: SeaNow | null): string {
  if (now.code >= 95) return 'Гроза: в воду сейчас не стоит.';
  if (!sea) return 'Данных о море сейчас нет, ориентируйтесь на флаг на пляже.';
  if (sea.wave >= 1.2 || now.wind >= 11) return 'Море неспокойное, купаться сейчас не стоит. Паромы могут отменить.';
  if (sea.temperature < 18) return 'Вода холодная, зато на набережной хорошо гулять.';
  if (sea.temperature < 21) return sea.wave < .6 ? 'Море спокойное, вода прохладная: для тех, кто любит бодро.' : 'Вода прохладная и есть волна, хороший день для прогулки.';
  return sea.wave < .6 ? 'Хороший момент, чтобы искупаться: вода тёплая, волны почти нет.' : 'Вода тёплая, но есть волна. С детьми лучше в Атрани или Майори, у берега.';
}
