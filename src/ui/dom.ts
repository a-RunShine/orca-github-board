const SVG_NS = 'http://www.w3.org/2000/svg'

/** Creates an element with a class and optional text, the one builder every UI file uses. */
export function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  text?: string
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

/** Creates an SVG element, optionally setting its class, inside the SVG namespace. */
export function svgElement<K extends keyof SVGElementTagNameMap>(
  tag: K,
  className?: string
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, tag)
  if (className) node.setAttribute('class', className)
  return node
}

/** An unfilled SVG path from a `d` string; the shared primitive under the relation lines. */
export function svgPath(d: string, className: string): SVGPathElement {
  const path = svgElement('path', className)
  path.setAttribute('d', d)
  path.setAttribute('fill', 'none')
  return path
}

/** Rounds to one decimal place so path coordinates stay stable and small. */
export function round(value: number): number {
  return Math.round(value * 10) / 10
}
