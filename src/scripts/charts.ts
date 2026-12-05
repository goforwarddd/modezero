// Small charts for the admin, drawn as SVG by hand: columns (also stacked) and a line.
//
// The rules they keep to: thin marks, round numbers on the axis, a quiet grid, one tooltip per
// position that also shows on keyboard focus, and text in the page's own ink (never in the
// colour of a mark). Every chart is drawn at the width it gets, and again when that changes.
// The numbers behind a chart are always also on the page as a table: the caller puts it there.

const NS = 'http://www.w3.org/2000/svg';
type Attrs = Record<string, string | number | undefined>;

function el<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Attrs = {}, ...kids: (Node | string)[]) {
  const node = document.createElementNS(NS, tag);
  for (const [key, value] of Object.entries(attrs)) if (value !== undefined) node.setAttribute(key, String(value));
  node.append(...kids);
  return node;
}
function html(tag: string, cls = '', ...kids: (Node | string)[]) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  node.append(...kids);
  return node;
}

export interface Series {
  key: string;
  label: string;
  color: string;
}
/** One position along the bottom: a day, a month. */
export interface Band {
  /** Under the axis; empty for a position without a label. */
  tick: string;
  /** The heading of the tooltip, in full: "Tuesday 8 December". */
  title: string;
  values: Record<string, number>;
  /** More lines for the tooltip: names, a count. */
  more?: string[];
}
interface Common {
  bands: Band[];
  /** How a value is written: on the axis, in the tooltip. */
  format: (n: number) => string;
  /** What the chart shows, for someone who cannot see it. */
  label: string;
  /** Said in place of the chart when every value is zero. */
  empty: string;
  height?: number;
  /** Whole numbers only on the axis (people, payments). */
  whole?: boolean;
}

/** Round numbers for the axis: about four lines above the bottom one. */
function steps(max: number, whole = false) {
  if (max <= 0) return { top: 1, step: 1, ticks: [0, 1] };
  const rough = max / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  let step = (whole ? [1, 2, 5, 10] : [1, 2, 2.5, 5, 10]).map((m) => m * power).find((s) => s >= rough) ?? 10 * power;
  if (whole) step = Math.max(1, Math.round(step));
  const top = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= top + step / 2; v += step) ticks.push(+v.toFixed(6));
  return { top, step, ticks };
}

// one drawing per place: a new chart in the same place takes over the watching of its width
const watching = new WeakMap<HTMLElement, ResizeObserver>();
function mount(host: HTMLElement, draw: (width: number) => Node) {
  watching.get(host)?.disconnect();
  let last = 0;
  const paint = (force = false) => {
    const width = Math.round(host.clientWidth);
    if (!width || (width === last && !force)) return;
    last = width;
    host.replaceChildren(draw(width));
  };
  const watch = new ResizeObserver(() => paint());
  watch.observe(host);
  watching.set(host, watch);
  paint(true);
}

/** A column that grows from the line it stands on: square there, rounded at its far end. */
function column(x: number, y: number, w: number, h: number, round: number, down = false) {
  const r = Math.max(0, Math.min(round, w / 2, h));
  if (down) return `M${x},${y}H${x + w}V${y + h - r}Q${x + w},${y + h} ${x + w - r},${y + h}H${x + r}Q${x},${y + h} ${x},${y + h - r}Z`;
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

/** The small box with the numbers of one position. Values first, names after. */
function tip(wrap: HTMLElement) {
  const box = html('div', 'chart-tip');
  box.hidden = true;
  wrap.append(box);
  return {
    show(title: string, rows: { color?: string; value: string; label: string }[], more: string[], x: number, width: number) {
      box.replaceChildren(
        html('p', 'chart-tip-title', title),
        ...rows.map((row) => {
          const key = html('i');
          if (row.color) key.style.background = row.color;
          else key.style.visibility = 'hidden';
          return html('p', 'chart-tip-row', key, html('strong', '', row.value), html('span', '', row.label));
        }),
        ...more.map((line) => html('p', 'chart-tip-more', line)),
      );
      box.hidden = false;
      // beside the position, on the side with the most room
      const right = x < width / 2;
      box.style.left = right ? `${Math.round(x + 14)}px` : 'auto';
      box.style.right = right ? 'auto' : `${Math.round(width - x + 14)}px`;
    },
    hide() {
      box.hidden = true;
    },
  };
}

/** The frame both charts share: the lines across, the numbers beside them, the labels below. */
function frame(opts: Common, width: number, up: ReturnType<typeof steps>, lowTop: number) {
  const height = opts.height ?? 220;
  const widest = Math.max(...up.ticks.map((t) => opts.format(t).length));
  const pad = { left: Math.round(widest * 7.4 + 12), right: 6, top: 22, bottom: 28 };
  const plot = { w: Math.max(40, width - pad.left - pad.right), h: height };
  const total = pad.top + plot.h + pad.bottom;
  const span = up.top + lowTop;
  const y = (v: number) => pad.top + ((up.top - v) / span) * plot.h;
  const svg = el('svg', { width, height: total, viewBox: `0 0 ${width} ${total}`, role: 'img', 'aria-label': opts.label });
  // lines and numbers for what stands on the bottom line; what hangs under it is read from its tooltip and the table
  for (const t of up.ticks) {
    svg.append(
      el('line', { x1: pad.left, x2: pad.left + plot.w, y1: Math.round(y(t)) + 0.5, y2: Math.round(y(t)) + 0.5, class: t === 0 ? 'chart-base' : 'chart-grid' }),
      el('text', { x: pad.left - 8, y: y(t) + 4, 'text-anchor': 'end', class: 'chart-num' }, opts.format(t)),
    );
  }
  const band = plot.w / opts.bands.length;
  opts.bands.forEach((b, i) => {
    if (b.tick) svg.append(el('text', { x: pad.left + band * (i + 0.5), y: pad.top + plot.h + 19, 'text-anchor': 'middle', class: 'chart-num' }, b.tick));
  });
  return { svg, pad, plot, band, y };
}

/**
 * Columns, one per position. Several series stand on each other in the order given, with a
 * hairline of background between them; `below` hangs under the line (what was given back).
 */
export function columns(host: HTMLElement, opts: Common & { series: Series[]; below?: Series; cap?: (band: Band, index: number) => string | undefined }) {
  const up = (b: Band) => opts.series.reduce((sum, s) => sum + Math.max(0, b.values[s.key] ?? 0), 0);
  const down = (b: Band) => (opts.below ? Math.abs(Math.min(0, b.values[opts.below.key] ?? 0)) : 0);
  mount(host, (width) => {
    const wrap = html('div', 'chart-plot');
    const high = Math.max(0, ...opts.bands.map(up));
    const low = Math.max(0, ...opts.bands.map(down));
    if (!high && !low) {
      wrap.append(html('p', 'chart-empty', opts.empty));
      return wrap;
    }
    const scale = steps(high, opts.whole);
    // room under the line for what was given back: as deep as it needs, and never a sliver
    const lowTop = low ? Math.max(low * 1.2, scale.top * 0.07) : 0;
    const { svg, pad, plot, band, y } = frame(opts, width, scale, lowTop);
    const thick = Math.max(3, Math.min(24, band * 0.62));
    const box = tip(wrap);

    opts.bands.forEach((b, i) => {
      const middle = pad.left + band * (i + 0.5);
      const x = middle - thick / 2;
      const marks = el('g', { class: 'chart-mark' });
      const parts = opts.series.filter((s) => (b.values[s.key] ?? 0) > 0);
      let at = 0;
      parts.forEach((s, k) => {
        const from = y(at);
        at += b.values[s.key];
        const to = y(at);
        // a hairline of background between two parts of one column
        const gap = k > 0 ? 2 : 0;
        marks.append(el('path', { d: column(x, to, thick, Math.max(1, from - to - gap), k === parts.length - 1 ? 4 : 0), fill: s.color }));
      });
      if (opts.below && down(b)) marks.append(el('path', { d: column(x, y(0) + 2, thick, Math.max(1, y(-down(b)) - y(0) - 2), 4, true), fill: opts.below.color }));
      const said = opts.cap?.(b, i);
      if (said) marks.append(el('text', { x: middle, y: y(up(b)) - 7, 'text-anchor': 'middle', class: 'chart-cap' }, said));

      const rows = [...parts].reverse().map((s) => ({ color: s.color, value: opts.format(b.values[s.key]), label: s.label }));
      if (opts.below && down(b)) rows.push({ color: opts.below.color, value: opts.format(-down(b)), label: opts.below.label });
      if (rows.length > 1) rows.push({ color: undefined as unknown as string, value: opts.format(up(b) - down(b)), label: 'In total' });
      if (!rows.length) rows.push({ color: undefined as unknown as string, value: opts.format(0), label: opts.series[0].label });
      const hit = el('rect', {
        x: pad.left + band * i,
        y: pad.top - 8,
        width: band,
        height: plot.h + 16,
        class: 'chart-hit',
        tabindex: 0,
        role: 'img',
        'aria-label': `${b.title}: ${rows.map((r) => `${r.label} ${r.value}`).join(', ')}${b.more?.length ? `. ${b.more.join(', ')}` : ''}`,
      });
      const on = () => {
        marks.classList.add('on');
        box.show(b.title, rows, b.more ?? [], middle, width);
      };
      const off = () => {
        marks.classList.remove('on');
        box.hide();
      };
      hit.addEventListener('pointerenter', on);
      hit.addEventListener('pointerleave', off);
      hit.addEventListener('focus', on);
      hit.addEventListener('blur', off);
      svg.append(marks, hit);
    });
    wrap.prepend(svg);
    return wrap;
  });
}

/** One line over time, with a soft wash under it, its last value written at its end, and a hairline that follows the pointer. */
export function line(host: HTMLElement, opts: Common & { series: Series }) {
  const key = opts.series.key;
  mount(host, (width) => {
    const wrap = html('div', 'chart-plot');
    const values = opts.bands.map((b) => b.values[key] ?? 0);
    const high = Math.max(0, ...values);
    if (!high) {
      wrap.append(html('p', 'chart-empty', opts.empty));
      return wrap;
    }
    const { svg, pad, plot, band, y } = frame(opts, width, steps(high, opts.whole), 0);
    const x = (i: number) => pad.left + band * (i + 0.5);
    const path = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
    const last = values.length - 1;
    svg.append(
      el('path', { d: `${path}L${x(last).toFixed(1)},${y(0)}L${x(0).toFixed(1)},${y(0)}Z`, fill: opts.series.color, opacity: 0.1 }),
      el('path', { d: path, fill: 'none', stroke: opts.series.color, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }),
      el('circle', { cx: x(last), cy: y(values[last]), r: 4, fill: opts.series.color, class: 'chart-dot' }),
      el('text', { x: x(last), y: y(values[last]) - 11, 'text-anchor': 'middle', class: 'chart-cap' }, opts.format(values[last])),
    );
    const cross = el('line', { y1: pad.top, y2: pad.top + plot.h, class: 'chart-cross', visibility: 'hidden' });
    const dot = el('circle', { r: 4, fill: opts.series.color, class: 'chart-dot', visibility: 'hidden' });
    svg.append(cross, dot);
    const box = tip(wrap);
    opts.bands.forEach((b, i) => {
      const rows = [{ color: opts.series.color, value: opts.format(values[i]), label: opts.series.label }];
      const hit = el('rect', {
        x: pad.left + band * i,
        y: pad.top - 8,
        width: band,
        height: plot.h + 16,
        class: 'chart-hit',
        tabindex: 0,
        role: 'img',
        'aria-label': `${b.title}: ${opts.series.label} ${opts.format(values[i])}${b.more?.length ? `. ${b.more.join(', ')}` : ''}`,
      });
      const on = () => {
        for (const mark of [cross, dot]) mark.setAttribute('visibility', 'visible');
        cross.setAttribute('x1', String(Math.round(x(i)) + 0.5));
        cross.setAttribute('x2', String(Math.round(x(i)) + 0.5));
        dot.setAttribute('cx', String(x(i)));
        dot.setAttribute('cy', String(y(values[i])));
        box.show(b.title, rows, b.more ?? [], x(i), width);
      };
      const off = () => {
        for (const mark of [cross, dot]) mark.setAttribute('visibility', 'hidden');
        box.hide();
      };
      hit.addEventListener('pointerenter', on);
      hit.addEventListener('pointerleave', off);
      hit.addEventListener('focus', on);
      hit.addEventListener('blur', off);
      svg.append(hit);
    });
    wrap.prepend(svg);
    return wrap;
  });
}

/** The names of the series with their colour, for charts with more than one. */
export function legend(series: Series[]) {
  return html(
    'ul',
    'chart-legend',
    ...series.map((s) => {
      const key = html('i');
      key.style.background = s.color;
      return html('li', '', key, s.label);
    }),
  );
}
