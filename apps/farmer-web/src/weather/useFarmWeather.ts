import { useState, useEffect, useMemo } from "react";
import type { Farm } from "../api";
import type { FarmerProfile } from "../auth/types";
import { api } from "../api";
import {
  getWmoDetails,
  resolveFarmCoordinates,
  type WeatherCoordinates,
} from "./weatherTelemetry";

export interface HourlyForecastItem {
  time: string;
  temp: string;
  rain: string;
  iconName: string;
  wind: string;
}

export interface DailyForecastItem {
  day: string;
  date: string;
  tempMax: number;
  tempMin: number;
  temp: string;
  rainMm: string;
  iconName: string;
  condition: string;
  spraySafe: boolean;
}

export function useFarmWeather(
  currentFarm: Farm | undefined,
  farmer: FarmerProfile,
  isHindi: boolean
) {
  const currentCoords: WeatherCoordinates = useMemo(
    () => resolveFarmCoordinates(currentFarm, farmer),
    [currentFarm, farmer]
  );

  const [loading, setLoading] = useState(true);
  const [currentWeather, setCurrentWeather] = useState({
    temp: 28,
    feelsLike: 30,
    humidity: 62,
    windSpeed: 12,
    rainMm: 0,
    weatherCode: 1,
  });

  const [hourlyList, setHourlyList] = useState<HourlyForecastItem[]>([
    { time: "6 AM", temp: "24°", rain: "10%", iconName: "sun", wind: "8 km/h" },
    { time: "9 AM", temp: "28°", rain: "15%", iconName: "cloud-sun", wind: "10 km/h" },
    { time: "12 PM", temp: "32°", rain: "20%", iconName: "sun", wind: "14 km/h" },
    { time: "3 PM", temp: "33°", rain: "25%", iconName: "cloud-sun", wind: "12 km/h" },
    { time: "6 PM", temp: "29°", rain: "20%", iconName: "cloud-sun", wind: "9 km/h" },
    { time: "9 PM", temp: "26°", rain: "10%", iconName: "moon", wind: "7 km/h" },
  ]);

  const [weeklyList, setWeeklyList] = useState<DailyForecastItem[]>([]);

  useEffect(() => {
    let active = true;
    setLoading(true);

    const fetchWeather = async () => {
      try {
        const data = await api.weather.get(currentCoords.lat, currentCoords.lon, isHindi ? "hi" : "en");

        if (!active) return;

        setCurrentWeather({
          temp: data.current.temp,
          feelsLike: data.current.feelsLike,
          humidity: data.current.humidity,
          windSpeed: data.current.windSpeed,
          rainMm: data.current.rainMm,
          weatherCode: data.current.weatherCode,
        });

        if (data.hourly?.length) {
          const nextHours = data.hourly.slice(0, 10).map((entry) => {
            const date = new Date(entry.dt * 1000);
            const hour = date.getHours();
            const hourNum = hour % 12 === 0 ? 12 : hour % 12;
            const ampm = hour >= 12 ? "PM" : "AM";
            const wmo = getWmoDetails(entry.weatherCode, isHindi);
            return {
              time: `${hourNum} ${ampm}`,
              temp: `${entry.temp}°`,
              rain: `${entry.rainProb}%`,
              iconName: wmo.iconName,
              wind: `${data.current.windSpeed} km/h`,
            };
          });
          setHourlyList(nextHours);
        }

        if (data.daily?.length) {
          const daysOfWeekEn = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
          const daysOfWeekHi = ["रवि", "सोम", "मंगल", "बुध", "गुरु", "शुक्र", "शनि"];
          const daysList = data.daily.slice(0, 7).map((entry, i) => {
            const dateObj = new Date(`${entry.date}T12:00:00`);
            const dayName = isHindi ? daysOfWeekHi[dateObj.getDay()] : daysOfWeekEn[dateObj.getDay()];
            const wmo = getWmoDetails(entry.weatherCode, isHindi);
            const isSpraySafe = entry.rainMm < 2 && entry.rainProb < 35;
            return {
              day: i === 0 ? (isHindi ? "आज" : "Today") : i === 1 ? (isHindi ? "कल" : "Tomorrow") : dayName,
              date: `${dateObj.getDate()} ${dateObj.toLocaleString("en-US", { month: "short" })}`,
              tempMax: entry.tempMax,
              tempMin: entry.tempMin,
              temp: `${entry.tempMax}° / ${entry.tempMin}°`,
              rainMm: `${entry.rainMm.toFixed(1)} mm`,
              iconName: wmo.iconName,
              condition: wmo.condition,
              spraySafe: isSpraySafe,
            };
          });
          setWeeklyList(daysList);
        }
      } catch (err) {
        console.warn("[useFarmWeather] Live fetch failed, using cached fallback:", err);
      } finally {
        if (active) setLoading(false);
      }
    };

    fetchWeather();

    return () => {
      active = false;
    };
  }, [currentFarm?.id, currentCoords.lat, currentCoords.lon, isHindi]);

  const currentWmo = getWmoDetails(currentWeather.weatherCode, isHindi);
  const isSpraySafeNow = currentWeather.windSpeed <= 15 && currentWeather.rainMm < 1;
  const sprayStatus: "safe" | "warning" | "danger" = !isSpraySafeNow
    ? currentWeather.windSpeed > 22 || currentWeather.rainMm > 5
      ? "danger"
      : "warning"
    : "safe";

  // Daily Temperature Extrema & Hargreaves ET0 Evapotranspiration
  const todayEntry = weeklyList[0];
  const maxTemp = todayEntry ? todayEntry.tempMax : currentWeather.temp + 4;
  const minTemp = todayEntry ? todayEntry.tempMin : Math.max(10, currentWeather.temp - 7);
  const evapotranspiration = Math.max(
    1.8,
    Math.min(8.5, 0.0023 * (currentWeather.temp + 17.8) * Math.sqrt(Math.max(2, maxTemp - minTemp)) * 3.8)
  ).toFixed(1);

  return {
    currentCoords,
    loading,
    currentWeather,
    currentWmo,
    hourlyList,
    weeklyList,
    isSpraySafeNow,
    sprayStatus,
    maxTemp,
    minTemp,
    evapotranspiration,
  };
}
