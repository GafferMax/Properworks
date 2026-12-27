import { useEffect, useState } from "react";

interface WorkshopEvent {
  title: string;
  startDate: string;
  details?: string;
  description?: string;
  postponed?: boolean;
}

export default function EventsList() {
  const [events, setEvents] = useState<WorkshopEvent[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    let cancelled = false;
    fetch("/api/events/")
      .then((res) =>
        res.ok ? res.json() : Promise.reject(new Error("fetch failed")),
      )
      .then((payload: { events?: WorkshopEvent[] }) => {
        if (cancelled) return;
        setEvents(Array.isArray(payload.events) ? payload.events : []);
        setState("ready");
        window.dispatchEvent(new CustomEvent("lenis:refresh"));
      })
      .catch(() => {
        if (!cancelled) setState("error");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (state === "loading") {
    return (
      <div className="rounded-[var(--radius-md)] border border-white/10 bg-black/50 p-6 text-[0.9375rem] text-white/70">
        Memuat agenda workshop Properworks Kediri...
      </div>
    );
  }

  if (state === "error") {
    return (
      <div
        role="alert"
        className="rounded-[var(--radius-md)] border border-red-400/40 bg-red-500/10 p-6 text-[0.9375rem] text-red-100"
      >
        Agenda workshop belum dapat dimuat saat ini. Silakan pantau Instagram{" "}
        <a
          href="https://www.instagram.com/properworks.id"
          target="_blank"
          rel="noopener noreferrer"
          className="underline text-yellow"
        >
          @properworks.id
        </a>
        .
      </div>
    );
  }

  if (!events.length) {
    return (
      <div className="rounded-[var(--radius-md)] border border-white/15 bg-black/55 p-8 backdrop-blur-md">
        <div className="pw-index mb-2">Agenda Terbuka</div>
        <h3 className="m-0 text-[1.375rem] font-semibold text-white">
          Belum ada jadwal sesi edukasi publik bulan ini.
        </h3>
        <p className="mt-3 mb-0 max-w-[56ch] text-[1rem] text-white/75">
          Pembaruan clinic detailing, sesi tanya-jawab perawatan cat, dan
          dokumentasi pengerjaan terbaru dibagikan rutin melalui{" "}
          <a
            href="https://www.instagram.com/properworks.id"
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-yellow underline"
          >
            @properworks.id
          </a>
          .
        </p>
      </div>
    );
  }

  return (
    <div className="grid gap-4">
      {events.map((ev) => (
        <article
          key={`${ev.title}-${ev.startDate}`}
          className="rounded-[var(--radius-md)] border border-white/15 bg-black/60 p-6 backdrop-blur-md"
        >
          <div className="pw-index mb-1">{ev.startDate}</div>
          <h3 className="m-0 text-[1.375rem] font-semibold text-white">
            {ev.title}
          </h3>
          {ev.details && (
            <p className="mt-1 mb-0 text-[0.875rem] text-yellow">
              {ev.details}
            </p>
          )}
          {ev.description && (
            <p className="mt-2 mb-0 text-[1rem] text-white/75">
              {ev.description}
            </p>
          )}
        </article>
      ))}
    </div>
  );
}
