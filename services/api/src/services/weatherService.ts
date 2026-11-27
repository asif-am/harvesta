import { env } from '../config/env.js';

function toLocalDateKey(epochSeconds: number, timezoneOffsetSeconds: number): string {
  return new Date((epochSeconds + timezoneOffsetSeconds) * 1000).toISOString().slice(0, 10);
}

function weatherCodeToWmoId(main: string, description: string): number {
  const text = `${main} ${description}`.toLowerCase();
  if (text.includes('thunder')) return 95;
  if (text.includes('snow')) return 71;
  if (text.includes('rain') || text.includes('drizzle')) return text.includes('heavy') ? 65 : 61;
  if (text.includes('mist') || text.includes('fog') || text.includes('haze')) return 45;
  if (text.includes('clear')) return 0;
  if (text.includes('cloud')) return text.includes('overcast') ? 3 : 2;
  return 1;
}

function wmoCodeToCondition(code: number, lang = 'en'): string {
  const isHi = lang === 'hi';
  if (code === 0) return isHi ? 'साफ आसमान' : 'Clear sky';
  if (code === 1 || code === 2) return isHi ? 'आंशिक बादल' : 'Partly cloudy';
  if (code === 3) return isHi ? 'घने बादल' : 'Overcast';
  if (code === 45 || code === 48) return isHi ? 'कोहरा' : 'Fog';
  if (code >= 51 && code <= 55) return isHi ? 'हल्की बूंदाबांदी' : 'Drizzle';
  if (code >= 61 && code <= 65) return isHi ? 'वर्षा' : 'Rain';
  if (code >= 71 && code <= 77) return isHi ? 'बर्फबारी' : 'Snowfall';
  if (code >= 80 && code <= 82) return isHi ? 'तेज़ बारिश' : 'Rain showers';
  if (code >= 95) return isHi ? 'तूफान व आंधी' : 'Thunderstorm';
  return isHi ? 'सामान्य' : 'Fair';
}

export async function fetchOpenMeteoWeather(lat: number, lon: number, lang = 'en') {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m&hourly=temperature_2m,precipitation_probability,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max&timezone=auto`;
  const response = await fetch(url, { signal: AbortSignal.timeout(6000) });
  if (!response.ok) throw new Error(`Open-Meteo HTTP ${response.status}`);
  const data = (await response.json()) as any;

  const currentWmo = Number(data.current?.weather_code ?? 0);
  const timezoneOffset = Number(data.utc_offset_seconds ?? 0);
  const dailyTimes = Array.isArray(data.daily?.time) ? data.daily.time : [];
  const daily = dailyTimes.slice(0, 5).map((date: string, i: number) => {
    const code = Number(data.daily?.weather_code?.[i] ?? 0);
    return {
      date,
      tempMax: Math.round(Number(data.daily?.temperature_2m_max?.[i] ?? 0)),
      tempMin: Math.round(Number(data.daily?.temperature_2m_min?.[i] ?? 0)),
      rainMm: Number(Number(data.daily?.precipitation_sum?.[i] ?? 0).toFixed(1)),
      rainProb: Math.round(Number(data.daily?.precipitation_probability_max?.[i] ?? 0)),
      weatherCode: code,
      condition: wmoCodeToCondition(code, lang),
    };
  });

  const hourlyTimes = Array.isArray(data.hourly?.time) ? data.hourly.time : [];
  const nowIso = new Date().toISOString().slice(0, 13);
  const foundIndex = hourlyTimes.findIndex((t: string) => t.startsWith(nowIso));
  const startIndex = foundIndex === -1 ? 0 : foundIndex;

  const hourly = hourlyTimes.slice(startIndex, startIndex + 16).map((timeStr: string, idx: number) => {
    const i = startIndex + idx;
    return {
      dt: Math.floor(new Date(timeStr).getTime() / 1000),
      temp: Math.round(Number(data.hourly?.temperature_2m?.[i] ?? 0)),
      rainProb: Math.round(Number(data.hourly?.precipitation_probability?.[i] ?? 0)),
      weatherCode: Number(data.hourly?.weather_code?.[i] ?? 0),
    };
  });

  return {
    source: 'open-meteo',
    updatedAt: new Date().toISOString(),
    timezoneOffset,
    location: { name: undefined, country: undefined, lat, lon },
    current: {
      temp: Math.round(Number(data.current?.temperature_2m ?? 0)),
      feelsLike: Math.round(Number(data.current?.apparent_temperature ?? data.current?.temperature_2m ?? 0)),
      humidity: Math.round(Number(data.current?.relative_humidity_2m ?? 0)),
      windSpeed: Number(Number(data.current?.wind_speed_10m ?? 0).toFixed(1)),
      rainMm: Number(Number(data.current?.precipitation ?? 0).toFixed(1)),
      weatherCode: currentWmo,
      condition: wmoCodeToCondition(currentWmo, lang),
    },
    hourly,
    daily,
  };
}

export async function fetchOpenWeather(lat: number, lon: number, lang = 'en') {
  if (!env.openWeatherApiKey) return null;
  const base = 'https://api.openweathermap.org/data/2.5';
  const params = new URLSearchParams({ lat: String(lat), lon: String(lon), appid: env.openWeatherApiKey, units: 'metric', lang });
  const [currentRes, forecastRes] = await Promise.all([
    fetch(`${base}/weather?${params}`, { signal: AbortSignal.timeout(6000) }),
    fetch(`${base}/forecast?${params}`, { signal: AbortSignal.timeout(6000) }),
  ]);
  if (!currentRes.ok || !forecastRes.ok) return null;

  const current = (await currentRes.json()) as any;
  const forecast = (await forecastRes.json()) as any;
  const timezoneOffset = Number(current.timezone || forecast.city?.timezone || 0);
  const list = Array.isArray(forecast.list) ? forecast.list : [];

  const dailyMap = new Map<string, any[]>();
  for (const item of list) {
    const key = toLocalDateKey(item.dt, timezoneOffset);
    const entries = dailyMap.get(key) ?? [];
    entries.push(item);
    dailyMap.set(key, entries);
  }

  const daily = [...dailyMap.entries()].slice(0, 5).map(([date, entries]) => {
    const rep = entries[Math.floor(entries.length / 2)] ?? entries[0];
    const w = rep?.weather?.[0] ?? {};
    return {
      date,
      tempMax: Math.round(Math.max(...entries.map((e) => Number(e.main?.temp_max ?? e.main?.temp ?? 0)))),
      tempMin: Math.round(Math.min(...entries.map((e) => Number(e.main?.temp_min ?? e.main?.temp ?? 0)))),
      rainMm: Number(entries.reduce((sum, e) => sum + Number(e.rain?.['3h'] ?? 0), 0).toFixed(1)),
      rainProb: Math.round(Math.max(...entries.map((e) => Number(e.pop ?? 0))) * 100),
      weatherCode: weatherCodeToWmoId(w.main ?? '', w.description ?? ''),
      condition: w.description ?? '',
    };
  });

  const hourly = list.slice(0, 16).map((item: any) => {
    const w = item.weather?.[0] ?? {};
    return {
      dt: item.dt,
      temp: Math.round(Number(item.main?.temp ?? 0)),
      rainProb: Math.round(Number(item.pop ?? 0) * 100),
      weatherCode: weatherCodeToWmoId(w.main ?? '', w.description ?? ''),
    };
  });

  return {
    source: 'openweather',
    updatedAt: new Date().toISOString(),
    timezoneOffset,
    location: { name: current.name, country: current.sys?.country, lat, lon },
    current: {
      temp: Math.round(Number(current.main?.temp ?? 0)),
      feelsLike: Math.round(Number(current.main?.feels_like ?? 0)),
      humidity: Math.round(Number(current.main?.humidity ?? 0)),
      windSpeed: Number((Number(current.wind?.speed ?? 0) * 3.6).toFixed(1)),
      rainMm: Number((current.rain?.['1h'] ?? current.rain?.['3h'] ?? 0).toFixed?.(1) ?? 0),
      weatherCode: weatherCodeToWmoId(current.weather?.[0]?.main ?? '', current.weather?.[0]?.description ?? ''),
      condition: current.weather?.[0]?.description ?? '',
    },
    hourly,
    daily,
  };
}

export function getFailSafeWeather(lat: number, lon: number, lang = 'en') {
  const isHi = lang === 'hi';
  const nowSec = Math.floor(Date.now() / 1000);
  const dayIso = (offsetDays: number) => new Date(Date.now() + offsetDays * 86_400_000).toISOString().slice(0, 10);
  const hourlyPts = [[1, 26, 10, 1], [2, 28, 10, 1], [3, 30, 15, 2], [4, 29, 20, 2], [5, 26, 10, 1], [6, 23, 5, 0]];
  const dailyPts: Array<[number, number, number, number, number, number, string, string]> = [
    [0, 30, 18, 0, 10, 1, 'साफ व अनुकूल', 'Clear & Fair'],
    [1, 31, 19, 0, 15, 1, 'धूप खिली रहेगी', 'Sunny'],
    [2, 29, 18, 0.5, 25, 2, 'आंशिक बादल', 'Partly Cloudy'],
    [3, 28, 17, 0, 20, 1, 'साफ मौसम', 'Clear'],
    [4, 29, 17, 0, 10, 0, 'साफ आसमान', 'Sunny'],
  ];

  return {
    source: 'offline-failsafe',
    updatedAt: new Date().toISOString(),
    location: { lat, lon, name: isHi ? 'खेत का स्थान' : 'Farm Location' },
    current: {
      temp: 26,
      feelsLike: 27,
      humidity: 58,
      windSpeed: 10.5,
      rainMm: 0,
      weatherCode: 1,
      condition: isHi ? 'साफ आसमान व धूप' : 'Clear & Pleasant',
    },
    hourly: hourlyPts.map(([hrs, temp, rainProb, weatherCode]) => ({ dt: nowSec + hrs * 3600, temp, rainProb, weatherCode })),
    daily: dailyPts.map(([d, tempMax, tempMin, rainMm, rainProb, weatherCode, hi, en]) => ({
      date: dayIso(d),
      tempMax,
      tempMin,
      rainMm,
      rainProb,
      weatherCode,
      condition: isHi ? hi : en,
    })),
  };
}
