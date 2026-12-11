import type { ReactNode } from "react";

// Glyphs from the DiagramPad design: 16px viewBox, 1.6 stroke, currentColor.
const glyphs = {
  brand: (
    <>
      <rect x="5" y="1.5" width="6" height="4" rx="1" />
      <rect x="1.5" y="10.5" width="5" height="4" rx="1" />
      <rect x="9.5" y="10.5" width="5" height="4" rx="1" />
      <path d="M8 5.5v2.5M4 10.5V8h8v2.5" />
    </>
  ),
  plus: <path d="M8 3v10M3 8h10" />,
  minus: <path d="M3.5 8h9" />,
  zoomIn: <path d="M3.5 8h9M8 3.5v9" />,
  search: (
    <>
      <circle cx="7" cy="7" r="4.5" />
      <path d="M10.5 10.5L14 14" />
    </>
  ),
  close: <path d="M4 4l8 8M12 4l-8 8" />,
  collapse: (
    <>
      <rect x="2" y="2.5" width="12" height="11" rx="2" />
      <path d="M6 2.5v11M10.5 6L8.5 8l2 2" />
    </>
  ),
  expand: (
    <>
      <rect x="2" y="2.5" width="12" height="11" rx="2" />
      <path d="M6 2.5v11M8.5 6l2 2-2 2" />
    </>
  ),
  keyboard: (
    <>
      <rect x="1.5" y="4" width="13" height="8" rx="1.5" />
      <path d="M4 6.5h.5M7 6.5h.5M10 6.5h.5M5 9.5h6" />
    </>
  ),
  download: <path d="M8 2v8M4.5 6.5L8 10l3.5-3.5M2.5 13.5h11" />,
  chevronDown: <path d="M4 6l4 4 4-4" />,
  copy: (
    <>
      <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" />
      <path d="M10.5 5.5V3.5a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2" />
    </>
  ),
  fit: <path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10" />,
  check: <path d="M3 8.5l3 3 7-7" />,
  alert: (
    <>
      <circle cx="8" cy="8" r="6.5" />
      <path d="M8 4.5v4M8 11v.5" />
    </>
  ),
  warning: (
    <>
      <path d="M8 2L14.5 13.5h-13z" />
      <path d="M8 6.5v3.5M8 11.8v.4" />
    </>
  ),
  folder: (
    <path d="M2 4.5A1.5 1.5 0 0 1 3.5 3h3l1.5 1.5h4.5A1.5 1.5 0 0 1 14 6v5.5a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 11.5z" />
  ),
  external: <path d="M9 3h4v4M13 3L7 9M11.5 9.5v3a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1h3" />,
  pencil: <path d="M10.5 2.5l3 3-8 8h-3v-3z" />,
  trash: <path d="M2.5 4.5h11M6 4.5V3h4v1.5M4 4.5l.7 9h6.6l.7-9" />,
  code: <path d="M5.5 4.5L2 8l3.5 3.5M10.5 4.5L14 8l-3.5 3.5" />,
  image: (
    <>
      <rect x="2" y="3" width="12" height="10" rx="1.5" />
      <circle cx="6" cy="6.5" r="1.2" />
      <path d="M2.5 12l3.5-3.5 2.5 2.5 2-2 3 3" />
    </>
  ),
  file: (
    <>
      <path d="M4 2.5h5.5L12.5 5.5v8H4z" />
      <path d="M9.5 2.5v3h3M6 9h4.5M6 11.5h3" />
    </>
  ),
  markdown: (
    <>
      <rect x="1.5" y="3.5" width="13" height="9" rx="1.5" />
      <path d="M4 10V6l1.5 2L7 6v4M10.5 6v4M9 8.5l1.5 1.5L12 8.5" />
    </>
  ),
  more: (
    <g fill="currentColor" stroke="none">
      <circle cx="3.5" cy="8" r="1.3" />
      <circle cx="8" cy="8" r="1.3" />
      <circle cx="12.5" cy="8" r="1.3" />
    </g>
  ),
  layoutColumns: (
    <>
      <rect x="2" y="2.5" width="12" height="11" rx="2" />
      <path d="M8 2.5v11" />
    </>
  ),
  layoutRows: (
    <>
      <rect x="2" y="2.5" width="12" height="11" rx="2" />
      <path d="M2 8h12" />
    </>
  ),
  layoutSingle: <rect x="2" y="2.5" width="12" height="11" rx="2" />,
  wrap: <path d="M2.5 4h11M2.5 8h9a2 2 0 0 1 0 4H9.5M11 10.5L9.5 12l1.5 1.5M2.5 12h4" />,
  spinner: <path d="M8 2a6 6 0 1 1-6 6" strokeLinecap="round" />,
  filter: <path d="M2 3h12l-4.5 5.5V13l-3-1.5v-3z" />,
  sort: <path d="M5 3v10M2.5 10.5L5 13l2.5-2.5M11 13V3M8.5 5.5L11 3l2.5 2.5" />,
  arrowDown: <path d="M8 3.5v9M4.5 9L8 12.5 11.5 9" />,
  arrowUp: <path d="M8 12.5v-9M4.5 7L8 3.5 11.5 7" />,
  tag: (
    <>
      <path d="M2 2.5h5.5l6.5 6.5-5 5-6.5-6.5z" />
      <circle cx="5.2" cy="5.7" r="1" fill="currentColor" stroke="none" />
    </>
  ),
  tagAdd: (
    <>
      <path d="M2 2.5h5l5.5 5.5-4.5 4.5L2.5 7z" />
      <circle cx="5" cy="5.5" r=".9" fill="currentColor" stroke="none" />
      <path d="M12.5 10.5v4M10.5 12.5h4" />
    </>
  ),
  sliders: (
    <>
      <path d="M2.5 4.5h7M12.5 4.5h1M2.5 11.5h1M6.5 11.5h7" />
      <circle cx="11" cy="4.5" r="1.5" />
      <circle cx="5" cy="11.5" r="1.5" />
    </>
  ),
  closeSmall: <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" />,

} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof glyphs;

export function Icon({ name, size = 16, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      aria-hidden="true"
      focusable="false"
    >
      {glyphs[name]}
    </svg>
  );
}
