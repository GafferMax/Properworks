import { Icon } from "./Icon";

export type BannerMessage = { kind: "ok" | "err"; text: string };

export function Banner({
  message,
  onClose,
}: {
  message: BannerMessage | null;
  onClose: () => void;
}) {
  if (!message) return null;
  return (
    <div
      role={message.kind === "err" ? "alert" : "status"}
      className={`ov-banner ov-banner-${message.kind}`}
    >
      <span>{message.text}</span>
      <button type="button" aria-label="Tutup pesan" onClick={onClose}>
        <Icon name="close" size={16} />
      </button>
    </div>
  );
}
