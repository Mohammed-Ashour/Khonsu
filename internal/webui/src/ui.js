// Small DOM helpers shared by the views. Icons come from the inline SVG sprite in index.html,
// so nothing is fetched from elsewhere and the CSP stays strict.

const SVG = 'http://www.w3.org/2000/svg';

// An icon from the sprite, hidden from assistive technology: the control it sits in names it.
export function icon(name, className = 'icon', doc = globalThis.document) {
  const svg = doc.createElementNS(SVG, 'svg');
  svg.setAttribute('class', className);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const use = doc.createElementNS(SVG, 'use');
  use.setAttribute('href', `#i-${name}`);
  svg.append(use);
  return svg;
}

// Replaces the icon inside a control, keeping any text beside it.
export function setIcon(node, name, className = 'icon', doc = globalThis.document) {
  const current = node.querySelector?.('svg');
  const next = icon(name, className, doc);
  if (current) current.replaceWith(next);
  else node.prepend(next);
}
