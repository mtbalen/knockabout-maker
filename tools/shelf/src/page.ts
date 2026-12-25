// A page to look at a set: every item on its colour, its Looks playing, what bumps into things drawn round it.

import { writePng } from './pictures.ts'
import type { ReadySet, Sheet } from './sets.ts'

const text = (words: string) =>
  words.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string)
const url = ({ picture }: Sheet) =>
  `data:image/png;base64,${Buffer.from(writePng(picture)).toString('base64')}`

export function pageOf(set: ReadySet, look: readonly string[]): string {
  const cards = set.items.map((item) => {
    const head = `<h2>${text(item.name)}</h2>`
    const foot = `<p>${text(item.description)}</p><p class="q">${text(item.group)} · ${text(item.id)}<br>${text(item.words.join(', '))}</p>`
    if (item.kind === 'backdrop') {
      const layers = item.layers.map(
        ({ sheet, follows }) =>
          `<div class="layer" data-follows="${follows}" style="background-image:url(${url(sheet)})"></div>`,
      )
      return `<article class="wide">${head}<div class="backdrop" style="background-color:${item.colour}">${layers.join('')}</div>${foot}</article>`
    }
    if (item.kind === 'tiles') {
      const { tileWidth, tileHeight, tiles } = item.tileset
      const { density } = item.sheet
      const w = item.sheet.picture.width / density
      const plain = `<img class="tiles" src="${url(item.sheet)}" width="${w}" alt="">`
      const one = `<canvas class="many" width="${(tileWidth / density) * 6}" height="${(tileHeight / density) * 4}" data-w="${tileWidth}" data-h="${tileHeight}" data-across="${item.sheet.picture.width / tileWidth}" data-count="${tiles.length}"></canvas>`
      return `<article class="wide">${head}<div class="row">${plain}${one}</div>${foot}<p class="q">${tiles.map(({ shape }) => shape).join(' ')}</p></article>`
    }
    const src = url(item.sheet)
    const looks = item.thing.looks.map((each) => {
      const d = item.sheet.density
      const facings = each.facings.map((facing) => {
        const from = facing && 'mirrorOf' in facing ? each.facings[facing.mirrorOf] : facing
        const frames = from && 'frames' in from ? from.frames : []
        const isMirrored = facing !== null && 'mirrorOf' in facing
        const [{ w, h } = { w: 0, h: 0 }] = frames
        const { shape, anchor } = each
        const box =
          set.view === 'isometric' || shape.kind === 'none'
            ? ''
            : shape.kind === 'box'
              ? `<i style="left:${anchor.x + shape.x}px;top:${anchor.y + shape.y}px;width:${shape.w}px;height:${shape.h}px"></i>`
              : `<i class="o" style="left:${anchor.x + shape.x - shape.r}px;top:${anchor.y + shape.y - shape.r}px;width:${shape.r * 2}px;height:${shape.r * 2}px"></i>`
        const at = JSON.stringify(frames.map(({ x, y }) => [x / d, y / d]))
        return `<span class="frame" data-fps="${each.fps}" data-repeats="${each.repeats}" data-at='${at}' style="width:${w / d}px;height:${h / d}px;background-image:url(${src});background-size:${item.sheet.picture.width / d}px;${isMirrored ? 'transform:scaleX(-1)' : ''}">${box}</span>`
      })
      return `<figure><div class="row">${facings.join('')}</div><figcaption>${text(each.name)}</figcaption></figure>`
    })
    const traits = item.thing.traits.map(({ type }) => type).join(', ')
    return `<article>${head}<div class="row">${looks.join('')}</div>${foot}${traits ? `<p class="q">${text(traits)}</p>` : ''}</article>`
  })
  return `<!doctype html><html lang="en-GB"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${text(set.title)}</title>
<style>body{font:15px/1.4 system-ui;margin:16px;background:#dfe8e4;color:#14231e}main{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:12px}article{background:#fff;border-radius:8px;padding:10px;overflow:auto}.wide{grid-column:1/-1}h2{font-size:16px;margin:0 0 6px}p{margin:6px 0 0}.q{color:#55645e;font-size:13px}.row{display:flex;flex-wrap:wrap;gap:12px;align-items:end;background:#9cc6b4;padding:8px;border-radius:6px}figure{margin:0}figcaption{font-size:12px}.frame{display:inline-block;position:relative;background-repeat:no-repeat}.frame i{position:absolute;box-sizing:border-box;border:1px dashed #d22}.frame .o{border-radius:50%}.nobody i{display:none}.backdrop{position:relative;width:640px;height:360px;overflow:hidden}.layer{position:absolute;inset:0;background-size:640px 360px;background-repeat:repeat-x}.dark .row{background:#23303a}.look{color:#8a3b00}</style>
<h1>${text(set.title)}</h1><p>${text(set.about)} · ${set.items.length} items · ${set.view} · ${set.style}</p>
<p><label><input type="checkbox" onchange="document.body.classList.toggle('nobody')"> hide what bumps</label> <label><input type="checkbox" onchange="document.body.classList.toggle('dark')"> dark</label></p>
${look.map((each) => `<p class="look">${text(each)}</p>`).join('')}<main>${cards.join('')}</main>
<script>
for(const f of document.querySelectorAll('.frame')){const at=JSON.parse(f.dataset.at),n=at.length;let i=0;const show=()=>{let k=i%n;if(f.dataset.repeats==='backAndForth'&&n>1){const t=i%(2*n-2);k=t<n?t:2*n-2-t}f.style.backgroundPosition=-at[k][0]+'px '+-at[k][1]+'px';i++};show();if(n>1)setInterval(show,1000/f.dataset.fps)}
for(const c of document.querySelectorAll('.many')){const img=c.previousElementSibling,g=c.getContext('2d'),w=+c.dataset.w,h=+c.dataset.h,a=+c.dataset.across,dw=c.width/6,dh=c.height/4;const go=()=>{for(let y=0;y<4;y++)for(let x=0;x<6;x++)g.drawImage(img,0,0,w,h,x*dw,y*dh,dw,dh)};img.complete?go():img.onload=go}
let t=0;setInterval(()=>{t+=1;for(const l of document.querySelectorAll('.layer'))l.style.backgroundPositionX=-t*l.dataset.follows+'px'},33)
</script></html>`
}
