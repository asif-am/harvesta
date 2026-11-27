import type { Request, Response } from 'express';
import { evaluateSprayFeasibility, type WeatherTelemetryInput } from '../services/sprayWindowEngine.js';
import { fetchOpenMeteoWeather, fetchOpenWeather, getFailSafeWeather } from '../services/weatherService.js';
import { ExpressError } from '../utils/ExpressError.js';

export { fetchOpenMeteoWeather };

export const weatherController = {
  async getForecast(req: Request, res: Response) {
    const lat = Number(req.query.lat);
    const lon = Number(req.query.lon);
    const lang = typeof req.query.lang === 'string' ? req.query.lang : 'en';

    if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      throw new ExpressError(400, 'Valid latitude and longitude are required.', 'BAD_REQUEST');
    }

    try {
      const openWeather = await fetchOpenWeather(lat, lon, lang);
      if (openWeather) return res.json(openWeather);
    } catch (openWeatherError) {
      console.warn('[Weather] OpenWeather API call failed, falling back to Open-Meteo:', openWeatherError);
    }

    try {
      return res.json(await fetchOpenMeteoWeather(lat, lon, lang));
    } catch (error) {
      console.warn('[Weather/Open-Meteo] External fetch failed, returning fail-safe agromet telemetry:', error instanceof Error ? error.message : error);
      return res.json(getFailSafeWeather(lat, lon, lang));
    }
  },

  async evaluateSprayPost(req: Request, res: Response) {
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

    res.json({ ok: true, decision: evaluateSprayFeasibility(current, hourly, crop) });
  },

  async evaluateSprayGet(req: Request, res: Response) {
    const lat = Number(req.query.lat) || 28.9845;
    const lon = Number(req.query.lon) || 77.7064;
    const crop = req.query.crop ? String(req.query.crop) : 'Field Crops';
    const lang = typeof req.query.lang === 'string' ? req.query.lang : 'en';

    let current: WeatherTelemetryInput = { temp: 25, windSpeed: 10, humidity: 60, rainProb: 10 };
    let hourly: WeatherTelemetryInput[] = [];

    try {
      const weather = await fetchOpenMeteoWeather(lat, lon, lang);
      current = weather.current;
      hourly = weather.hourly;
    } catch {
      // fall through with default agromet conditions
    }

    res.json({ ok: true, decision: evaluateSprayFeasibility(current, hourly, crop) });
  },
};
