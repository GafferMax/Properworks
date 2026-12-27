const paths = {
  more: "M4 12h.1m7.9 0h.1m7.9 0h.1",
  refresh: "M20 10a8 8 0 1 0-1 7M20 4v6h-6",
  download: "M12 3v12m-5-5 5 5 5-5M3 16v3q0 2 2 2h14q2 0 2-2v-3",
  menu: "M3 5h18M3 12h18M3 19h18",
  close: "m5 5 14 14M19 5 5 19",
  home: "M3 10Q3 8 5 7L10 3Q12 1 14 3L19 7Q21 8 21 10V18Q21 22 17 22H7Q3 22 3 18Z M8 16Q12 19 16 16L16 18Q12 21 8 18Z",
  products:
    "M2 22h20M5 19v-6m7 6V9m7 10v-6M6 8l4-3m4 0 4 3M7 9a2 2 0 1 1-4 0 2 2 0 0 1 4 0m7-5a2 2 0 1 1-4 0 2 2 0 0 1 4 0m7 5a2 2 0 1 1-4 0 2 2 0 0 1 4 0",
  cash: "M2 6Q6 8 12 6T22 6V18Q18 16 12 18T2 18ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0M2 10q3 0 3-3m14 0q0 3 3 3M2 14q3 0 3 4m14-1q0-3 3-3",
  file: "M13 2H8Q4 2 4 6v12q0 4 4 4h8q4 0 4-4v-8ZM13 2v5q0 3 3 3h4M8 12h3m-3 4h8",
  team: "M6 2h12q4 0 4 4v9q0 4-4 4H6q-4 0-4-4V6q0-4 4-4ZM8 14v-4m4 4V6m4 8v-2M9 19l-4 4m10-4 4 4m-7-4v3",
  customers:
    "M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM2 19q0-5 7-5t7 5q0 2-7 2t-7-2ZM16 3q7 4 0 8m2 3q7 5 0 7",
  bill: "M4 22V6q0-4 4-4h8q4 0 4 4v16l-4-3-4 3-4-3ZM8 7h8m-8 5h4",
  settings:
    "M10 2h4l1 3 3 1 2 3-1 3 1 3-2 3-3 1-1 3h-4l-1-3-3-1-2-3 1-3-1-3 2-3 3-1ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
  search: "M20 11a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-2 7 4 4",
  bell: "M5 10a7 7 0 0 1 14 0q0 3 2 5t-2 3H5q-4-1-2-3t2-5ZM9 20q3 4 6 0",
  calendar:
    "M6 4h12q4 0 4 4v10q0 4-4 4H6q-4 0-4-4V8q0-4 4-4ZM7 2v5m10-5v5M2 10h20M7 14h.3m4.7 0h.3m4.7 0h.3M7 18h.3m4.7 0h.3",
  right: "m9 5 7 7-7 7",
  sort: "M6 9l6-7 6 7ZM6 15l6 7 6-7Z",
  plus: "M5 12h14m-7-7v14",
  wrench:
    "M14.7 6.3a4.5 4.5 0 0 0 5.6 5.6l-7.8 7.8a2.1 2.1 0 1 1-3-3l7.8-7.8a4.5 4.5 0 0 0-2.6-2.6Z",
  check: "m5 13 4 4L19 7",
  printer:
    "M6 9V3h12v6M6 18H4q-2 0-2-2v-5q0-2 2-2h16q2 0 2 2v5q0 2-2 2h-2M6 14h12v7H6Z",
  shield: "M12 2 4 5v6c0 5.2 3.4 9.7 8 11 4.6-1.3 8-5.8 8-11V5l-8-3Z",
  ban: "M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20Zm-7 3 14 14",
  sparkle: "M12 2 14.4 9.6 22 12l-7.6 2.4L12 22l-2.4-7.6L2 12l7.6-2.4Z",
  book: "M4 5q0-2 2-2h12q2 0 2 2v14q0 2-2 2H6q-2 0-2-2ZM8 3v18M12 8h5m-5 4h5",
  copy: "M9 9h10q2 0 2 2v8q0 2-2 2H9q-2 0-2-2v-8q0-2 2-2ZM5 15H4q-2 0-2-2V5q0-2 2-2h8q2 0 2 2v1",
  send: "M22 2 11 13M22 2l-7 20-4-9-9-4Z",
};

export type Glyph = keyof typeof paths;

export function Icon({ name, size = 21 }: { name: Glyph; size?: number }) {
  const solid = name === "home" || name === "sort";
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={solid ? "currentColor" : "none"}
      fillRule="evenodd"
      stroke={solid ? "none" : "currentColor"}
      strokeWidth={name === "more" ? 3.6 : name === "search" ? 2.1 : 1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}
