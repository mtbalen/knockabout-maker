// A plain check of a screen: names, contrast, sizes and ids. For the tests of every part of the bench.
import type { Page } from '@playwright/test'

/** What is wrong with the page as it is now. Only what can be seen counts. */
export const faults = (page: Page) =>
  page.evaluate(() => {
    const out: string[] = []
    const seen = (element: Element) => {
      const { width, height } = element.getBoundingClientRect()
      return (
        width > 1 &&
        height > 1 &&
        element.checkVisibility({ visibilityProperty: true, opacityProperty: true })
      )
    }
    const say = (element: Element) => element.outerHTML.slice(0, 140)
    const labelOf = (element: Element) => {
      const by = element.getAttribute('aria-labelledby')?.split(' ') ?? []
      const labels = element instanceof HTMLInputElement ? [...(element.labels ?? [])] : []
      return [
        element.getAttribute('aria-label'),
        ...by.map((id) => document.getElementById(id)?.textContent),
        ...labels.map(({ textContent }) => textContent),
        element.textContent,
      ].some((words) => words?.trim())
    }
    const ids = [...document.querySelectorAll('[id]')].map(({ id }) => id)
    for (const id of new Set(ids)) if (ids.filter((each) => each === id).length > 1) out.push(`two of #${id}`)
    const controls =
      'button, input, textarea, a[href], [role="button"], [role="menuitem"], [role="radio"], [role="option"]'
    for (const control of document.querySelectorAll(controls)) {
      if (!seen(control) || control.closest('[inert], [aria-hidden="true"]')) continue
      if (!labelOf(control)) out.push(`no name: ${say(control)}`)
      // A box or circle may be small if its whole label can be pressed.
      const { width, height } = (control.closest('label') ?? control).getBoundingClientRect()
      if (width < 24 || height < 24) out.push(`${width} x ${height}: ${say(control)}`)
    }
    for (const image of document.querySelectorAll('img'))
      if (!image.hasAttribute('alt')) out.push(`no alt: ${say(image)}`)
    for (const point of document.querySelectorAll('[aria-labelledby], [aria-describedby], [aria-controls]'))
      for (const name of ['aria-labelledby', 'aria-describedby'])
        for (const id of point.getAttribute(name)?.split(' ') ?? [])
          if (!document.getElementById(id)) out.push(`${name} to nothing: ${say(point)}`)

    // Words and background that fade pass through the same colour, which a slow computer shows for a while.
    for (const control of document.querySelectorAll(controls)) {
      const { transitionProperty, transitionDuration } = getComputedStyle(control)
      if (/all|color/.test(transitionProperty) && /[1-9]/.test(transitionDuration))
        out.push(`its colours fade: ${say(control)}`)
    }

    // Contrast, by the WCAG formula. Colours are flat here, so the nearest background that is not clear is what is behind.
    const pen = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })
    if (!pen) throw new Error('No canvas')
    const rgba = (colour: string) => {
      pen.clearRect(0, 0, 1, 1)
      pen.fillStyle = colour
      pen.fillRect(0, 0, 1, 1)
      return [...pen.getImageData(0, 0, 1, 1).data]
    }
    const light = (colour: number[]) => {
      const [r = 0, g = 0, b = 0] = colour.map((n) => {
        const c = n / 255
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
      })
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    while (walk.nextNode()) {
      const parent = walk.currentNode.parentElement
      if (
        !walk.currentNode.textContent?.trim() ||
        !parent ||
        !seen(parent) ||
        parent.closest('.unseen, :disabled, [data-disabled], [aria-hidden="true"], svg')
      )
        continue
      const style = getComputedStyle(parent)
      let behind: Element | null = parent
      while (behind && (rgba(getComputedStyle(behind).backgroundColor)[3] ?? 0) < 255)
        behind = behind.parentElement
      if (!behind) continue
      const [a, b] = [light(rgba(style.color)), light(rgba(getComputedStyle(behind).backgroundColor))]
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
      if (ratio < 4.5) out.push(`${ratio.toFixed(2)}:1 "${walk.currentNode.textContent.trim().slice(0, 40)}"`)
      if (Number.parseFloat(style.fontSize) < 13) out.push(`${style.fontSize}: ${say(parent)}`)
    }
    return out
  })
