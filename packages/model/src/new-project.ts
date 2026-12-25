import type { Id, ProjectDoc, Scene } from './document.ts'

export function emptyLayer(): Scene['layers'][number] {
  return { id: 'l_main', name: 'Main', fixed: false, parallax: { x: 1, y: 1 }, opacity: 100, visible: true }
}
export function emptyScene(): Scene {
  return {
    id: 's_first',
    name: 'Scene 1',
    view: { kind: 'flat', tile: { width: 32, height: 32 } },
    width: 640,
    height: 360,
    background: '#1c1a24',
    layers: [emptyLayer()],
    copies: [],
    values: [],
    useSharedRules: true,
    rules: { items: [] },
    cameraStart: { x: 320, y: 180 },
  }
}
/** What "New project" makes: one empty scene, and smooth pictures. */
export function newProject(id: Id, title: string): ProjectDoc {
  const scene = emptyScene()
  return {
    format: 1,
    id,
    title,
    author: '',
    viewSize: { width: 640, height: 360 },
    picture: 'smooth',
    barColour: '#000000',
    firstScene: scene.id,
    scenes: [scene],
    things: [],
    groups: [],
    values: [],
    controls: [],
    tilesets: [],
    palette: [],
    sharedRules: { items: [] },
    paths: [],
    assets: [],
  }
}
