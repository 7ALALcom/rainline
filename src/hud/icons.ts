const SVG_NS = 'http://www.w3.org/2000/svg';

export type HudIconName = 'gas' | 'brake' | 'drift' | 'nitro' | 'chassis' | 'radio' | 'skip' | 'swap' | 'pin' | 'garage' | 'siren' | 'pause' | 'reset' | 'camera' | 'settings' | 'back' | 'left' | 'right' | 'speaker' | 'plane' | 'boat' | 'sub' | 'drill' | 'ship';

interface SvgShape {
  readonly tag: 'path' | 'circle' | 'rect' | 'line';
  readonly attrs: Readonly<Record<string, string>>;
}

export const SHAPES: Record<HudIconName, readonly SvgShape[]> = {
  gas: [{ tag: 'path', attrs: { d: 'M4 14h12l3-5H7L4 14zM6 14v4h11v-4M9 18v2M15 18v2' } }],
  brake: [{ tag: 'circle', attrs: { cx: '12', cy: '12', r: '8' } }, { tag: 'path', attrs: { d: 'M8 12h8M12 8v8' } }],
  drift: [{ tag: 'path', attrs: { d: 'M3 16h8c4 0 5-8 10-8M4 8l3-3M4 8l3 3M16 18l3-2-3-2' } }],
  nitro: [
    { tag: 'path', attrs: { d: 'M9 3h6M12 3v3' } },
    { tag: 'path', attrs: { d: 'M9.5 6h5a2.5 2.5 0 0 1 2.5 2.5v9.5a3 3 0 0 1-3 3h-4a3 3 0 0 1-3-3V8.5A2.5 2.5 0 0 1 9.5 6z' } },
    { tag: 'path', attrs: { d: 'M12.6 9.5l-2.4 4.2h2.2l-1 4 3.2-4.8h-2.2l.2-3.4z', fill: 'currentColor', stroke: 'none' } },
  ],
  chassis: [
    { tag: 'path', attrs: { d: 'M8.5 3.5h7l2 3.5v10.5l-1.5 3h-8l-1.5-3V7l2-3.5z' } },
    { tag: 'path', attrs: { d: 'M8.8 9.2h6.4l-.8 4.8H9.6l-.8-4.8z' } },
    { tag: 'path', attrs: { d: 'M5.2 7.2v2.6M18.8 7.2v2.6M5.2 14.4v2.6M18.8 14.4v2.6' } },
  ],
  radio: [
    { tag: 'circle', attrs: { cx: '12', cy: '12', r: '2', fill: 'currentColor', stroke: 'none' } },
    { tag: 'path', attrs: { d: 'M8.2 15.8a5.4 5.4 0 0 1 0-7.6M15.8 8.2a5.4 5.4 0 0 1 0 7.6' } },
    { tag: 'path', attrs: { d: 'M5.2 18.8a9.6 9.6 0 0 1 0-13.6M18.8 5.2a9.6 9.6 0 0 1 0 13.6' } },
  ],
  skip: [
    { tag: 'path', attrs: { d: 'M6 6.5l8 5.5-8 5.5V6.5z', fill: 'currentColor', stroke: 'none' } },
    { tag: 'path', attrs: { d: 'M17.5 6.5v11' } },
  ],
  swap: [
    { tag: 'path', attrs: { d: 'M5 9h13l-3.5-3.5M19 15H6l3.5 3.5' } },
  ],
  pause: [
    { tag: 'path', attrs: { d: 'M8 5.5v13M16 5.5v13', 'stroke-width': '3.4' } },
  ],
  reset: [
    { tag: 'path', attrs: { d: 'M5 12a7.2 7.2 0 1 0 2.4-5.4L4.8 9' } },
    { tag: 'path', attrs: { d: 'M4.6 4.4V9h4.6' } },
  ],
  camera: [
    { tag: 'path', attrs: { d: 'M4 8.2h3.6L9.2 6h5.6l1.6 2.2H20v10.3H4z' } },
    { tag: 'circle', attrs: { cx: '12', cy: '13.1', r: '3' } },
  ],
  settings: [
    { tag: 'path', attrs: { d: 'M4 7h8.5M18.5 7H20M4 12h2.5M12.5 12H20M4 17h9.5M19.5 17h.5' } },
    { tag: 'circle', attrs: { cx: '15.5', cy: '7', r: '2.4' } },
    { tag: 'circle', attrs: { cx: '9.5', cy: '12', r: '2.4' } },
    { tag: 'circle', attrs: { cx: '16.5', cy: '17', r: '2.4' } },
  ],
  back: [
    { tag: 'path', attrs: { d: 'M14.5 6L8.5 12l6 6' } },
  ],
  left: [
    { tag: 'path', attrs: { d: 'M15 5.5L7.5 12l7.5 6.5z', fill: 'currentColor' } },
  ],
  right: [
    { tag: 'path', attrs: { d: 'M9 5.5l7.5 6.5L9 18.5z', fill: 'currentColor' } },
  ],
  speaker: [
    { tag: 'path', attrs: { d: 'M4 9v6h4l5 4V5L8 9H4z', fill: 'currentColor', stroke: 'none' } },
    { tag: 'path', attrs: { class: 'wave', d: 'M16 9.5a4 4 0 0 1 0 5M18.6 7a7.6 7.6 0 0 1 0 10' } },
    { tag: 'path', attrs: { class: 'slash', d: 'M16.5 9.5l5 5M21.5 9.5l-5 5' } },
  ],
  plane: [
    { tag: 'path', attrs: { d: 'M12 2.2c1 0 1.6 1.5 1.6 3.4v3.2l8 5v2.3l-8-2.5v4.2l2.4 1.8v1.8L12 20.3l-4 1.1v-1.8l2.4-1.8v-4.2l-8 2.5v-2.3l8-5V5.6c0-1.9.6-3.4 1.6-3.4z', fill: 'currentColor', stroke: 'none' } },
  ],
  boat: [
    { tag: 'path', attrs: { d: 'M1.8 12.2h20.4c-1.3 2.9-3.2 4.7-5.6 5.6H5.4c-2-1.2-3.2-3.1-3.6-5.6zM8 10.4l2-4h4.6l3.6 4z', fill: 'currentColor', stroke: 'none' } },
    { tag: 'path', attrs: { d: 'M2.4 21c1.6 0 1.6-.9 3.2-.9s1.6.9 3.2.9 1.6-.9 3.2-.9 1.6.9 3.2.9 1.6-.9 3.2-.9 1.6.9 3.2.9', 'stroke-width': '1.7' } },
  ],
  sub: [
    { tag: 'path', attrs: { d: 'M3.4 14c0-2.4 3.5-4.2 8.3-4.2h4c3.2 0 5.7 1.9 5.7 4.2s-2.5 4.2-5.7 4.2h-4c-4.8 0-8.3-1.8-8.3-4.2zM10.2 8.8V5.2h4.3l1 3.6z', fill: 'currentColor', stroke: 'none' } },
    { tag: 'path', attrs: { d: 'M1.8 10.6v6.8', 'stroke-width': '1.9' } },
  ],
  drill: [
    { tag: 'path', attrs: { d: 'M3.6 2.6h16.8v3.2H3.6zM5.2 7.4h13.6l-1.5 3.4H6.7zM7.4 12.4h9.2l-1.5 3.3H8.9zM9.6 17.3h4.8L12 22.6z', fill: 'currentColor', stroke: 'none' } },
  ],
  ship: [
    { tag: 'path', attrs: { d: 'M12 1.4c2.9 2.4 4.2 5.5 4.2 9v4.8H7.8v-4.8c0-3.5 1.3-6.6 4.2-9zM6.6 10.8v5.4l-3.4 2.6v-3.6zM17.4 10.8v5.4l3.4 2.6v-3.6zM9.9 16.8h4.2L12 23z', fill: 'currentColor', stroke: 'none' } },
  ],
  pin: [
    { tag: 'path', attrs: { d: 'M12 21s-6-5.6-6-10.5a6 6 0 1 1 12 0C18 15.4 12 21 12 21z' } },
    { tag: 'circle', attrs: { cx: '12', cy: '10.5', r: '2.2' } },
  ],
  garage: [
    { tag: 'path', attrs: { d: 'M3.5 10.5L12 4.5l8.5 6v9h-3.5v-6.5h-10v6.5H3.5v-9z' } },
    { tag: 'path', attrs: { d: 'M9.5 16h5M9.5 18.8h5' } },
  ],
  siren: [
    { tag: 'path', attrs: { d: 'M7.5 17.5v-3.5a4.5 4.5 0 0 1 9 0v3.5M5 17.5h14' } },
    { tag: 'path', attrs: { d: 'M12 4v2.2M5.6 7.4l1.6 1.5M18.4 7.4l-1.6 1.5' } },
  ],
};

export function paintHudIcon(name: HudIconName, context: Pick<CanvasRenderingContext2D, 'lineCap' | 'lineJoin' | 'lineWidth' | 'fill' | 'stroke'>): void {
  context.lineCap = context.lineJoin = 'round';
  for (const { attrs } of SHAPES[name]) {
    const path = new Path2D(attrs['d']);
    context.lineWidth = Number(attrs['stroke-width'] ?? 2);
    if (attrs['stroke'] === 'none') context.fill(path);
    else context.stroke(path);
  }
}

export function createHudIcon(name: HudIconName, className = 'hud-icon'): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '15');
  svg.setAttribute('height', '15');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', className);
  for (const shape of SHAPES[name]) {
    const node = document.createElementNS(SVG_NS, shape.tag);
    for (const [key, value] of Object.entries(shape.attrs)) node.setAttribute(key, value);
    svg.append(node);
  }
  return svg;
}
