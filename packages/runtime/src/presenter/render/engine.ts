// PixiJS, started the way spec 03 section 4 asks. The first import must stay first: it replaces the parts of PixiJS that
// build functions from text, which our content security policy refuses.
import 'pixi.js/unsafe-eval'
import {
  type Container,
  compileHighShaderGlProgram,
  GlProgram,
  generateTextureBatchBitGl,
  localUniformBitGl,
  roundPixelsBitGl,
  Shader,
  type TextureSource,
  Ticker,
  WebGLRenderer,
} from 'pixi.js'
import 'pixi.js/mesh'
import 'pixi.js/graphics'

/** Reads the sharper mipmap, so a picture is used in full until it is shrunk to half. Spec 03 section 4. */
const BIAS = '-0.5'
/** Adds the bias to every texture read in some GLSL. */
const sharper = (source: string) =>
  source.replaceAll(/texture\(([^()]+), vUV\)/g, `texture($1, vUV, ${BIAS})`)
/** What `_roundPixels` holds in a sprite that is drawn as a silhouette. PixiJS itself uses 0 and 1. */
const SILHOUETTE = 2
/**
 * How many pages one drawing call may use. PixiJS would take all the card allows, 16 or 32, and its shader then chooses among them for
 * every pixel. Without a graphics card that is half the time of a picture; with one, few scenes have more pages than this.
 */
const PAGES_AT_ONCE = 4

// A page is 2048 pixels wide. Half-precision numbers, which many phones use when allowed, cannot name each of them.
GlProgram.defaultOptions.preferredFragmentPrecision = 'highp'

// PixiJS would ask for every frame for as long as the page is open, only to clean up once a minute. See tidy().
Ticker.system.autoStart = false
Ticker.system.stop()

/**
 * PixiJS has no setting for a mipmap bias, nor for painting a picture in one colour. Its sprite shader is made from this
 * part, which it keeps for each number of textures, so changing it before the first sprite is drawn is enough.
 */
function changeSpriteShader(maxTextures: number): void {
  const bit = generateTextureBatchBitGl(maxTextures)
  const { vertex, fragment } = bit
  if (!vertex?.header || !vertex.main || !fragment?.header || !fragment.main)
    throw new Error('This version of PixiJS has another sprite shader.')
  if (fragment.main.includes(BIAS)) return
  vertex.header += '\nout float vSilhouette;'
  vertex.main += `\nvSilhouette = aTextureIdAndRound.x == ${SILHOUETTE}. ? 1. : 0.;`
  fragment.header += '\nin float vSilhouette;'
  fragment.main = `${sharper(fragment.main)}\nif (vSilhouette > 0.5) outColor = vec4(outColor.a);`
}
/** Makes a new sprite show its texture as one flat colour, its tint. */
export function asSilhouette(sprite: Container): void {
  ;(sprite as unknown as { _roundPixels: number })._roundPixels = SILHOUETTE
}

let tileProgram: GlProgram | null = null
/** For tile chunks: many quads on one page. */
export function tileShader(page: TextureSource): Shader {
  tileProgram ??= compileHighShaderGlProgram({
    name: 'tiles',
    bits: [
      localUniformBitGl,
      {
        name: 'tile-texture',
        fragment: {
          header: 'uniform sampler2D uTexture;',
          main: sharper('outColor = texture(uTexture, vUV);'),
        },
      },
      roundPixelsBitGl,
    ],
  })
  return new Shader({ glProgram: tileProgram, resources: { uTexture: page, uSampler: page.style } })
}

export interface Engine {
  renderer: WebGLRenderer
  /** The context has gone. Nothing can be drawn until it is back. */
  isLost(): boolean
  /** Lets PixiJS clean up when it is time. Once after each picture: while nothing is drawn, nothing gathers. */
  tidy(): void
  destroy(): void
}
export interface ContextEvents {
  lost(): void
  /** Every texture has to be made again. */
  restored(): void
}
export async function startEngine(
  canvas: HTMLCanvasElement,
  { antialias }: { antialias: boolean },
  events: ContextEvents,
): Promise<Engine> {
  const context = canvas.getContext('webgl2', {
    alpha: false,
    antialias,
    stencil: true,
    premultipliedAlpha: true,
    powerPreference: 'default',
  })
  if (!context) throw new Error('This browser cannot draw the game: WebGL 2 is missing or switched off.')
  const renderer = new WebGLRenderer()
  await renderer.init({
    canvas,
    context,
    width: canvas.width,
    height: canvas.height,
    resolution: 1,
    autoDensity: false,
    antialias,
    // Everything we draw with is imported above. The rest of PixiJS listens to the page, which is not ours to do.
    skipExtensionImports: true,
  })
  const { limits } = renderer
  limits.maxBatchableTextures = Math.min(limits.maxBatchableTextures, PAGES_AT_ONCE)
  changeSpriteShader(limits.maxBatchableTextures)
  // Added after PixiJS's own, so it has recovered by the time ours run.
  const lost = (e: Event) => {
    e.preventDefault()
    events.lost()
  }
  const restored = () => events.restored()
  canvas.addEventListener('webglcontextlost', lost)
  canvas.addEventListener('webglcontextrestored', restored)
  return {
    renderer,
    isLost: () => context.isContextLost(),
    tidy: () => Ticker.system.update(),
    destroy() {
      canvas.removeEventListener('webglcontextlost', lost)
      canvas.removeEventListener('webglcontextrestored', restored)
      renderer.destroy()
    },
  }
}
