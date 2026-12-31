// The app's icons: one outline set, drawn for HUIYI on a 24-unit grid with a
// 1.75 stroke in the current text colour. Icons are decorative
// (aria-hidden); the control that holds one carries the accessible name.
// The app uses no emoji.

const PATHS = {
  back: ['M19 12H5', 'M11 18l-6-6 6-6'],
  forward: ['M5 12h14', 'M13 6l6 6-6 6'],
  external: ['M8 6H5v13h13v-3', 'M10 14 20 4M12 4h8v8'],
  search: ['M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 1 0 0-13z', 'M20 20l-4.8-4.8'],
  download: ['M12 4v11', 'M7 10l5 5 5-5', 'M5 20h14'],
  upload: ['M12 15V4', 'M7 9l5-5 5 5', 'M5 20h14'],
  check: ['M5 12.5l4.5 4.5L19 7.5'],
  cross: ['M6 6l12 12', 'M18 6 6 18'],
  info: ['M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18z', 'M12 11v6', 'M12 7.5v.5'],
  home: ['M4.5 10 12 4l7.5 6v10h-15z', 'M10 20v-6h4v6'],
  settings: [
    'M12 9a3 3 0 1 0 0 6 3 3 0 1 0 0-6z',
    'M19.4 13.5a7.6 7.6 0 0 0 0-3l2-1.6-2-3.4-2.4 1a7.5 7.5 0 0 0-2.6-1.5L14 2.5h-4l-.4 2.5A7.5 7.5 0 0 0 7 6.5l-2.4-1-2 3.4 2 1.6a7.6 7.6 0 0 0 0 3l-2 1.6 2 3.4 2.4-1A7.5 7.5 0 0 0 9.6 19l.4 2.5h4l.4-2.5a7.5 7.5 0 0 0 2.6-1.5l2.4 1 2-3.4z',
  ],
  menu: ['M3 8h18', 'M3 16h12'],
  sun: ['M12 8a4 4 0 1 0 0 8 4 4 0 1 0 0-8z', 'M12 2.5v2', 'M12 19.5v2', 'M2.5 12h2', 'M19.5 12h2', 'M5.3 5.3l1.4 1.4', 'M17.3 17.3l1.4 1.4', 'M5.3 18.7l1.4-1.4', 'M17.3 6.7l1.4-1.4'],
  moon: ['M20.5 14A8.5 8.5 0 0 1 10 3.5a8.5 8.5 0 1 0 10.5 10.5z'],
  monitor: ['M4 4.5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-10a1 1 0 0 1 1-1z', 'M12 16.5v4', 'M8 20.5h8'],
  book: ['M12 6.5C9.5 4.5 6.5 4 3.5 5v14c3-1 6-.5 8.5 1.5 2.5-2 5.5-2.5 8.5-1.5V5c-3-1-6-.5-8.5 1.5z', 'M12 6.5v14'],
  layers: ['M12 3.5 3 8l9 4.5L21 8z', 'M3 12.5 12 17l9-4.5', 'M3 16.5 12 21l9-4.5'],
  target: ['M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18z', 'M12 7.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 1 0 0-9z', 'M12 11.2a.8.8 0 1 0 0 1.6.8.8 0 1 0 0-1.6z'],
  sound: ['M4 9.5h3.5L12 5.5v13l-4.5-4H4z', 'M15.5 9.5a3.5 3.5 0 0 1 0 5', 'M18 7a7 7 0 0 1 0 10'],
  speech: ['M4 5.5h16v10H9.5L5 19.5v-4H4z', 'M8 9.5h8', 'M8 12.5h5'],
  sparkle: ['M12 3.5l1.9 5.1 5.1 1.9-5.1 1.9L12 17.5l-1.9-5.1L5 10.5l5.1-1.9z', 'M18.5 16v4', 'M16.5 18h4'],
  skip: ['M5 6l7 6-7 6z', 'M13 6l7 6-7 6z'],
  keyboard: ['M3.5 6h17a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-17a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1z', 'M6.5 10h.01', 'M10 10h.01', 'M14 10h.01', 'M17.5 10h.01', 'M8 14h8'],
  flag: ['M6 21V4', 'M6 4.5h12l-3 4.25 3 4.25H6'],
  reset: ['M4 12a8 8 0 1 0 2.4-5.7', 'M4 4.5v4.5h4.5'],
} as const

export type IconName = keyof typeof PATHS

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg
      className="icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {PATHS[name].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  )
}
