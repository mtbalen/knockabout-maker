// The shared controls and hooks, for every folder of the editor. Import from here only.
// Page styles are in tokens.css and controls.css; the shell loads them once.
export {
  BenchProvider,
  type OpenBench,
  PlayingProvider,
  useBench,
  useIsPlaying,
  useProject,
  useView,
} from './bench.tsx'
export * from './buttons.tsx'
export { countOf, pluralOf } from './count.ts'
export * from './fields.tsx'
export * from './icons.tsx'
export {
  isTyping,
  Keys,
  keyName,
  keyWords,
  type Pane,
  type Shortcut,
  ShortcutContext,
  type ShortcutRegistry,
  useShortcuts,
} from './keys.tsx'
export { createLocal, type Local, useLocal } from './local.ts'
export {
  Dialog,
  MenuButton,
  type MenuButtonProps,
  type MenuEntry,
  MenuItems,
  type MenuList,
  PopoverButton,
} from './menus.tsx'
export { createPictures, firstFrame, type Pictures, type PortraitOf } from './pictures.ts'
export * from './pieces.tsx'
export { pngOf } from './png.ts'
