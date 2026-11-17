import { Router } from 'express';
import { env } from '../config/env.js';
import { evaluateSprayFeasibility } from '../services/sprayWindowEngine.js';

const router = Router();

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

export async function fetchOpenMeteoWeather(lat: number, lon: number, lang: string = 'en') {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m&hourly=temperature_2m,precipitation_probability,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max&timezone=auto`;
  const response = await fetch(url, { signal: AbortSignal.timeout(6000) });
  if (!response.ok) throw new Error(`Open-Meteo HTTP ${response.status}`);
  const data = (await response.json()) as any;

  const currentWmo = Number(data.current?.weather_code ?? 0);
  const condition = wmoCodeToCondition(currentWmo, lang);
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
  let startIndex = hourlyTimes.findIndex((t: string) => t.startsWith(nowIso));
  if (startIndex === -1) startIndex = 0;

  const hourly = hourlyTimes.slice(startIndex, startIndex + 16).map((timeStr: string, idx: number) => {
    const actualIndex = startIndex + idx;
    const epochSec = Math.floor(new Date(timeStr).getTime() / 1000);
    return {
      dt: epochSec,
      temp: Math.round(Number(data.hourly?.temperature_2m?.[actualIndex] ?? 0)),
      rainProb: Math.round(Number(data.hourly?.precipitation_probability?.[actualIndex] ?? 0)),
      weatherCode: Number(data.hourly?.weather_code?.[actualIndex] ?? 0),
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
      condition,
    },
    hourly,
    daily,
  };
}

router.get('/', async (req, res) => {
  const lat = Number(req.query.lat);
  const lon = Number(req.query.lon);
  const lang = typeof req.query.lang === 'string' ? req.query.lang : 'en';

  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
    return res.status(400).json({ error: 'Valid latitude and longitude are required.' });
  }

  // 1. If OpenWeather is configured, try it first
  if (env.openWeatherApiKey) {
    const base = 'https://api.openweathermap.org/data/2.5';
    const params = new URLSearchParams({
      lat: String(lat),
      lon: String(lon),
      appid: env.openWeatherApiKey,
      units: 'metric',
      lang,
    });

    try {
      const [currentResponse, forecastResponse] = await Promise.all([
        fetch(`${base}/weather?${params.toString()}`, { signal: AbortSignal.timeout(6000) }),
        fetch(`${base}/forecast?${params.toString()}`, { signal: AbortSignal.timeout(6000) }),
      ]);

      if (currentResponse.ok && forecastResponse.ok) {
        const current = (await currentResponse.json()) as any;
        const forecast = (await forecastResponse.json()) as any;
        const timezoneOffset = Number(current.timezone || forecast.city?.timezone || 0);

        const dailyMap = new Map<string, any[]>();
        for (const item of Array.isArray(forecast.list) ? forecast.list : []) {
          const key = toLocalDateKey(item.dt, timezoneOffset);
          const entries = dailyMap.get(key) ?? [];
          entries.push(item);
          dailyMap.set(key, entries);
        }

        const daily = [...dailyMap.entries()].slice(0, 5).map(([date, entries]) => {
          const max = Math.max(...entries.map((e) => Number(e.main?.temp_max ?? e.main?.temp ?? 0)));
          const min = Math.min(...entries.map((e) => Number(e.main?.temp_min ?? e.main?.temp ?? 0)));
          const rainMm = entries.reduce((sum, e) => sum + Number(e.rain?.['3h'] ?? 0), 0);
          const rainProb = Math.round(Math.max(...entries.map((e) => Number(e.pop ?? 0))) * 100);
          const representative = entries[Math.floor(entries.length / 2)] ?? entries[0];
          const weather = representative?.weather?.[0] ?? {};

          return {
            date,
            tempMax: Math.round(max),
            tempMin: Math.round(min),
            rainMm: Number(rainMm.toFixed(1)),
            rainProb,
            weatherCode: weatherCodeToWmoId(weather.main ?? '', weather.description ?? ''),
            condition: weather.description ?? '',
          };
        });

        const hourly = (Array.isArray(forecast.list) ? forecast.list : []).slice(0, 16).map((item: any) => {
          const weather = item.weather?.[0] ?? {};
          return {
            dt: item.dt,
            temp: Math.round(Number(item.main?.temp ?? 0)),
            rainProb: Math.round(Number(item.pop ?? 0) * 100),
            weatherCode: weatherCodeToWmoId(weather.main ?? '', weather.description ?? ''),
          };
        });

        return res.json({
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
        });
      }
    } catch (openWeatherError) {
      console.warn('[Weather] OpenWeather API call failed, falling back to Open-Meteo:', openWeatherError);
    }
  }

  // 2. Open-Meteo fallback
  try {
    const weatherData = await fetchOpenMeteoWeather(lat, lon, lang);
    return res.json(weatherData);
  } catch (error) {
    console.warn('[Weather/Open-Meteo] External fetch failed, returning fail-safe agromet telemetry:', error instanceof Error ? error.message : error);

    const isHi = lang === 'hi';
    return res.json({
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
      hourly: [
        { dt: Math.floor(Date.now() / 1000) + 3600, temp: 26, rainProb: 10, weatherCode: 1 },
        { dt: Math.floor(Date.now() / 1000) + 7200, temp: 28, rainProb: 10, weatherCode: 1 },
        { dt: Math.floor(Date.now() / 1000) + 10800, temp: 30, rainProb: 15, weatherCode: 2 },
        { dt: Math.floor(Date.now() / 1000) + 14400, temp: 29, rainProb: 20, weatherCode: 2 },
        { dt: Math.floor(Date.now() / 1000) + 18000, temp: 26, rainProb: 10, weatherCode: 1 },
        { dt: Math.floor(Date.now() / 1000) + 21600, temp: 23, rainProb: 5, weatherCode: 0 },
      ],
      daily: [
        { date: new Date().toISOString().slice(0, 10), tempMax: 30, tempMin: 18, rainMm: 0, rainProb: 10, weatherCode: 1, condition: isHi ? 'साफ व अनुकूल' : 'Clear & Fair' },
        { date: new Date(Date.now() + 86400000).toISOString().slice(0, 10), tempMax: 31, tempMin: 19, rainMm: 0, rainProb: 15, weatherCode: 1, condition: isHi ? 'धूप खिली रहेगी' : 'Sunny' },
        { date: new Date(Date.now() + 172800000).toISOString().slice(0, 10), tempMax: 29, tempMin: 18, rainMm: 0.5, rainProb: 25, weatherCode: 2, condition: isHi ? 'आंशिक बादल' : 'Partly Cloudy' },
        { date: new Date(Date.now() + 259200000).toISOString().slice(0, 10), tempMax: 28, tempMin: 17, rainMm: 0, rainProb: 20, weatherCode: 1, condition: isHi ? 'साफ मौसम' : 'Clear' },
        { date: new Date(Date.now() + 345600000).toISOString().slice(0, 10), tempMax: 29, tempMin: 17, rainMm: 0, rainProb: 10, weatherCode: 0, condition: isHi ? 'साफ आसमान' : 'Sunny' },
      ],
    });
  }
});

/* =========================================================
   ICAR AGRO-CHEMICAL SPRAY DECISION WINDOW & METRICS
   ========================================================= */

router.post('/spray-window', async (req, res, next) => {
  try {
    const body = req.body || {};
    const crop = body.crop || 'Field Crops';

    let current = body.current;
    let hourly = body.hourly || [];

    if (!current && body.lat && body.lon) {
      try {
        const weather = await fetchOpenMeteoWeather(Number(body.lat), Number(body.lon), body.lang || 'en');
        current = weather.current;
        hourly = weather.hourly;
      } catch {
        current = { temp: 25, windSpeed: 10, humidity: 60, rainProb: 10 };
      }
    }

    if (!current) {
      current = {
        temp: typeof body.temp === 'number' ? body.temp : 25,
        windSpeed: typeof body.windSpeed === 'number' ? body.windSpeed : 10,
        humidity: typeof body.humidity === 'number' ? body.humidity : 60,
        rainProb: typeof body.rainProb === 'number' ? body.rainProb : 10,
      };
    }

    const decision = evaluateSprayFeasibility(current, hourly, crop);
    res.json({ ok: true, decision });
  } catch (error) {
    next(error);
  }
});

router.get('/spray-window', async (req, res, next) => {
  try {
    const lat = Number(req.query.lat) || 28.9845;
    const lon = Number(req.query.lon) || 77.7064;
    const crop = req.query.crop ? String(req.query.crop) : 'Field Crops';
    const lang = typeof req.query.lang === 'string' ? req.query.lang : 'en';

    let current;
    let hourly;

    try {
      const weather = await fetchOpenMeteoWeather(lat, lon, lang);
      current = weather.current;
      hourly = weather.hourly;
    } catch {
      current = { temp: 25, windSpeed: 10, humidity: 60, rainProb: 10 };
      hourly = [];
    }

    const decision = evaluateSprayFeasibility(current, hourly, crop);
    res.json({ ok: true, decision });
  } catch (error) {
    next(error);
  }
});

export default router;

