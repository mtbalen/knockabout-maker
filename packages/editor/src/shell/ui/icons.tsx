// Our own icons: 20 px, one 2 px line, square ends. They stand alone only for undo, redo, zoom, close and drawing tools.
const PATHS = {
  undo: 'M4 8h8a4 4 0 0 1 0 8H8M7 4 3 8l4 4',
  redo: 'M16 8H8a4 4 0 0 0 0 8h4M13 4l4 4-4 4',
  minus: 'M4 10h12',
  plus: 'M10 4v12M4 10h12',
  close: 'M5 5l10 10M15 5 5 15',
  search: 'M8.5 3.5a5 5 0 1 0 0 10 5 5 0 0 0 0-10M12.5 12.5 17 17',
  down: 'M5 8l5 5 5-5',
  up: 'M5 12l5-5 5 5',
  right: 'M8 5l5 5-5 5',
  tick: 'M4 10.5 8.5 15 16 6',
  select: 'M5 3v13l4-4 3 6 2-1-3-6h5Z',
  brush: 'M16 4 9 11M9 11c-3 0-4 2-4 5 3 0 5-1 5-4M8 12l-1-1',
  rectangle: 'M3 5h14v10H3Z',
  fill: 'M4 10l6-6 6 6-6 6ZM17 13v4',
  eraser: 'M8 16l-4-4 8-8 5 5-7 7H6M8 8l5 5',
  dropper: 'M12 4l4 4M10 6l4 4M11 7l-7 7v2h2l7-7',
  stack: 'M10 3l6 3-6 3-6-3ZM4 6v7l6 4 6-4V6M10 9v8',
  takeOff: 'M10 8l6 3-6 3-6-3ZM4 11v3l6 4 6-4v-3M10 7V2M7.5 4 10 1.5 12.5 4',
  eye: 'M2 10c4-6 12-6 16 0-4 6-12 6-16 0ZM10 8.5v3',
  eyeShut: 'M2 9c4 5 12 5 16 0M5 13l-1 2M10 14v2M15 13l1 2',
  lock: 'M5 9h10v8H5ZM7 9V6a3 3 0 0 1 6 0v3',
  unlock: 'M5 9h10v8H5ZM7 9V6a3 3 0 0 1 6-1',
  more: 'M4 10h.01M10 10h.01M16 10h.01',
  text: 'M4 5h12M10 5v11',
  button: 'M3 6h14v8H3ZM7 10h6',
  sound: 'M3 8h3l4-4v12l-4-4H3M13 7c1.5 2 1.5 4 0 6M15.5 5c3 3 3 7 0 10',
  picture: 'M3 4h14v12H3ZM3 14l4-4 3 3 3-4 4 5',
} as const
export type IconName = keyof typeof PATHS

export function Icon({ name }: { name: IconName }) {
  return (
    <svg className="icon" viewBox="0 0 20 20" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  )
}
