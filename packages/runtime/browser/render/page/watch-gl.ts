// Listens to WebGL from outside, so that tests can count what is on the graphics card and read the shaders.
// Import it before anything that draws.
export interface Texture {
  width: number
  height: number
  mipmaps: boolean
}
const bound = new WeakMap<WebGL2RenderingContext, Map<number, WebGLTexture | null>>()
const unit = new WeakMap<WebGL2RenderingContext, number>()
export const textures = new Map<WebGLTexture, Texture>()
export const shaders: string[] = []
export const counts = { draws: 0, uploads: 0 }

const proto = WebGL2RenderingContext.prototype
function after<K extends keyof WebGL2RenderingContext>(
  name: K,
  then: (gl: WebGL2RenderingContext, args: unknown[]) => void,
): void {
  const real = proto[name] as unknown as (...args: unknown[]) => unknown
  Object.defineProperty(proto, name, {
    value(this: WebGL2RenderingContext, ...args: unknown[]) {
      const result = real.apply(this, args)
      then(this, args)
      return result
    },
  })
}
const current = (gl: WebGL2RenderingContext) => bound.get(gl)?.get(unit.get(gl) ?? 0) ?? null
after('activeTexture', (gl, [which]) => unit.set(gl, (which as number) - gl.TEXTURE0))
after('bindTexture', (gl, [target, texture]) => {
  if (target !== gl.TEXTURE_2D) return
  const units = bound.get(gl) ?? new Map()
  units.set(unit.get(gl) ?? 0, texture as WebGLTexture | null)
  bound.set(gl, units)
})
after('texImage2D', (gl, args) => {
  const texture = current(gl)
  if (!texture || args[1] !== 0) return
  counts.uploads++
  const source = args.at(-1) as { width?: number; height?: number } | null
  const [width, height] =
    args.length > 6 ? [args[3] as number, args[4] as number] : [source?.width ?? 0, source?.height ?? 0]
  textures.set(texture, { width, height, mipmaps: false })
})
after('texSubImage2D', () => {
  counts.uploads++
})
after('generateMipmap', (gl) => {
  const known = textures.get(current(gl) as WebGLTexture)
  if (known) known.mipmaps = true
})
after('deleteTexture', (_, [texture]) => {
  textures.delete(texture as WebGLTexture)
})
after('drawElements', () => {
  counts.draws++
})
after('shaderSource', (_, [, source]) => {
  shaders.push(source as string)
})
/** The pages of a smooth project: the textures with mipmaps, but for our own particles, which are 448 wide. */
export const pageSizes = () => [...textures.values()].filter((t) => t.mipmaps && t.width !== 448)
/** Their size with mipmaps, in MB of 2^20 bytes. */
export const pagesMB = (): number =>
  pageSizes().reduce((sum, { width, height }) => sum + (width * height * 16) / 3, 0) / 2 ** 20
