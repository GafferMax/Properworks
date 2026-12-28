import { useState } from "react";
import { SITE } from "../../content/properworks";

interface ChatFallbackProps {
  message: string;
}

/** Shown when a form could not be saved: the visitor sends the text themselves. */
export default function ChatFallback({ message }: ChatFallbackProps) {
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">(
    "idle",
  );

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(message);
      setCopyState("copied");
    } catch {
      setCopyState("failed");
    }
  }

  return (
    <section
      aria-label="Kirim lewat chat"
      className="grid gap-3 rounded-[0.2813rem] border border-yellow/60 bg-yellow/10 p-4 text-[0.875rem] text-white"
    >
      <strong className="font-semibold">Kirim lewat Instagram saja</strong>
      <p className="m-0 text-white/85">
        Isian Anda sudah kami susun menjadi pesan. Salin, buka Instagram{" "}
        {SITE.social.instagramHandle}, lalu tempel dan kirim. Tanpa pesan itu,
        workshop mungkin tidak mengetahui permintaan Anda.
      </p>
      <textarea
        readOnly
        aria-label="Pesan siap kirim"
        value={message}
        rows={Math.min(12, message.split("\n").length + 2)}
        onFocus={(event) => event.currentTarget.select()}
        className="pw-input"
      />
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="pw-btn pw-btn--yellow justify-center"
        >
          Salin Pesan
        </button>
        <a
          href={SITE.social.instagram}
          target="_blank"
          rel="noopener noreferrer"
          className="pw-btn pw-btn--ghost justify-center"
        >
          Buka Instagram
        </a>
      </div>
      <output className="block text-white/85">
        {copyState === "copied" ? "Pesan tersalin." : null}
        {copyState === "failed"
          ? "Pesan belum tersalin. Ketuk kotak pesan di atas, lalu salin secara manual."
          : null}
      </output>
    </section>
  );
}
