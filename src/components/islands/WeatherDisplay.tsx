import { useEffect, useState } from "react";

interface WeatherData {
  location: string;
  region: string;
  temperature: number;
  condition: string;
  condition_code: number;
}

const FALLBACK_WEATHER: WeatherData = {
  location: "Kediri",
  region: "Jawa Timur",
  temperature: 30,
  condition: "Cerah Berawan",
  condition_code: 1003,
};

const CACHE_KEY = "pw_weather_v2";
const CACHE_TTL_MS = 10 * 60 * 1000;

interface WeatherDisplayProps {
  compact?: boolean;
}

export default function WeatherDisplay({
  compact = false,
}: WeatherDisplayProps) {
  const [weather, setWeather] = useState<WeatherData>(FALLBACK_WEATHER);

  useEffect(() => {
    let cancelled = false;
    try {
      const cached = sessionStorage.getItem(CACHE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached) as { ts: number; data: WeatherData };
        if (Date.now() - parsed.ts < CACHE_TTL_MS && parsed.data?.location) {
          setWeather(parsed.data);
          return;
        }
      }
    } catch {
      // Ignore storage access restrictions.
    }

    fetch("/api/weather/")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: WeatherData | null) => {
        if (cancelled || !data || typeof data.temperature !== "number") return;
        setWeather(data);
        try {
          sessionStorage.setItem(
            CACHE_KEY,
            JSON.stringify({ ts: Date.now(), data }),
          );
        } catch {
          // Ignore storage quota errors.
        }
      })
      .catch(() => {
        // Keep Kediri fallback data.
      });

    return () => {
      cancelled = true;
    };
  }, []);

  if (compact) {
    return (
      <div
        className="inline-flex items-center gap-2.5 rounded-[0.3125rem] border border-white/10 bg-[#121212]/80 px-3 py-1.5 text-white/85"
        aria-label={`Cuaca ${weather.location}, ${weather.region}: ${weather.temperature} derajat Celsius, ${weather.condition}`}
      >
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className="shrink-0 text-yellow"
        >
          <circle cx="12" cy="12" r="4.5" fill="currentColor" />
          <path
            d="M12 2v2.5M12 19.5V22M4.93 4.93l1.77 1.77M17.3 17.3l1.77 1.77M2 12h2.5M19.5 12H22M4.93 19.07l1.77-1.77M17.3 6.7l1.77-1.77"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </svg>
        <span className="font-mono text-[0.75rem] font-semibold tracking-tight text-white">
          {Math.round(weather.temperature)}°C
        </span>
        <span className="hidden font-mono text-[0.75rem] tracking-[0.06em] text-white/60 sm:inline">
          {weather.condition}
        </span>
      </div>
    );
  }

  return (
    <div
      className="pw-panel-surface flex h-full w-full items-center justify-between gap-3 rounded-[var(--radius-md)] px-4 py-3 text-white"
      aria-label={`Cuaca ${weather.location}, ${weather.region}: ${weather.temperature} derajat Celsius, ${weather.condition}`}
    >
      <div className="min-w-0 flex-1">
        <div className="truncate text-[0.75rem] leading-tight text-white/70">
          {weather.location}, {weather.region}
        </div>
        <div className="truncate text-[0.8125rem] font-semibold leading-snug text-white">
          {weather.condition}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2 text-right">
        <span className="text-[1.0625rem] font-semibold leading-none tracking-tight text-white">
          {Math.round(weather.temperature)}°C
        </span>
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className="text-yellow"
        >
          <circle cx="12" cy="12" r="4.5" fill="currentColor" />
          <path
            d="M12 2v2.5M12 19.5V22M4.93 4.93l1.77 1.77M17.3 17.3l1.77 1.77M2 12h2.5M19.5 12H22M4.93 19.07l1.77-1.77M17.3 6.7l1.77-1.77"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </svg>
      </div>
    </div>
  );
}
