import { type KeyboardEvent, useRef, useState } from "react";
import type { ServiceTierComparison } from "../../content/properworks";

interface Props {
  features: string[];
  tiers: ServiceTierComparison[];
  footnote: string;
}

export default function BenefitsTable({ features, tiers, footnote }: Props) {
  const [selectedId, setSelectedId] = useState<string>(
    tiers[1]?.id ?? tiers[0]?.id ?? "detailing",
  );
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const activeTier = tiers.find((t) => t.id === selectedId) ?? tiers[0];

  function selectByIndex(index: number) {
    const normalized = (index + tiers.length) % tiers.length;
    const nextTier = tiers[normalized];
    if (!nextTier) return;
    setSelectedId(nextTier.id);
    tabRefs.current[normalized]?.focus();
    window.dispatchEvent(new CustomEvent("lenis:refresh"));
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, idx: number) {
    if (event.key === "ArrowRight") {
      event.preventDefault();
      selectByIndex(idx + 1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      selectByIndex(idx - 1);
    } else if (event.key === "Home") {
      event.preventDefault();
      selectByIndex(0);
    } else if (event.key === "End") {
      event.preventDefault();
      selectByIndex(tiers.length - 1);
    }
  }

  return (
    <div className="rounded-[var(--radius-md)] border border-white/15 bg-black/60 p-6 backdrop-blur-md">
      <div
        role="tablist"
        aria-label="Pilih kategori layanan Properworks"
        className="mb-6 flex flex-wrap gap-2"
      >
        {tiers.map((tier, idx) => {
          const isActive = tier.id === activeTier.id;
          return (
            <button
              key={tier.id}
              ref={(el) => {
                tabRefs.current[idx] = el;
              }}
              id={`pw-tab-${tier.id}`}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-controls={`pw-tabpanel-${tier.id}`}
              tabIndex={isActive ? 0 : -1}
              onKeyDown={(e) => handleKeyDown(e, idx)}
              onClick={() => {
                setSelectedId(tier.id);
                window.dispatchEvent(new CustomEvent("lenis:refresh"));
              }}
              className={`cursor-pointer rounded-[0.25rem] px-4 py-2.5 text-[0.875rem] font-semibold transition-colors ${
                isActive
                  ? "bg-yellow text-black"
                  : "border border-white/15 bg-white/5 text-white/80 hover:border-yellow/60 hover:text-white"
              }`}
            >
              {tier.name}
            </button>
          );
        })}
      </div>

      <div
        id={`pw-tabpanel-${activeTier.id}`}
        role="tabpanel"
        aria-labelledby={`pw-tab-${activeTier.id}`}
        className="mb-6 rounded-[0.2813rem] border border-white/10 bg-white/[0.03] p-5"
      >
        <div className="pw-index mb-1">{activeTier.tagline}</div>
        <h3 className="m-0 text-[1.5rem] font-semibold text-white">
          {activeTier.name}
        </h3>
        <p className="mt-2 mb-0 max-w-[60ch] text-[1rem] text-white/75">
          {activeTier.description}
        </p>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-[0.9375rem]">
          <thead>
            <tr className="border-b border-white/15 text-[0.8125rem] uppercase tracking-wider text-white/70">
              <th className="py-3 pr-4 font-medium">Cakupan Pekerjaan</th>
              {tiers.map((tier) => (
                <th
                  key={tier.id}
                  className={`px-3 py-3 text-center font-semibold ${
                    tier.id === activeTier.id ? "text-yellow" : "text-white/75"
                  }`}
                >
                  {tier.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {features.map((feature, idx) => (
              <tr key={feature} className="border-b border-white/10">
                <td className="py-3 pr-4 text-white/85">{feature}</td>
                {tiers.map((tier) => {
                  const included = Boolean(tier.included[idx]);
                  return (
                    <td
                      key={`${tier.id}-${feature}`}
                      className={`px-3 py-3 text-center ${
                        tier.id === activeTier.id ? "bg-yellow/[0.06]" : ""
                      }`}
                    >
                      {included ? (
                        <>
                          <span
                            aria-hidden="true"
                            className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-yellow/20 text-yellow"
                          >
                            ✓
                          </span>
                          <span className="sr-only">Termasuk</span>
                        </>
                      ) : (
                        <>
                          <span aria-hidden="true" className="text-white/45">
                            —
                          </span>
                          <span className="sr-only">Tidak termasuk</span>
                        </>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="mt-5 mb-0 text-[0.8125rem] text-white/70">{footnote}</p>
    </div>
  );
}
