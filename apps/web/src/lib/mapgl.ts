// WebGL2 map renderer (docs/11 § 10.2). Provinces are a pre-triangulated mesh (map/mesh.bin); per-province colour and
// flags live in two small textures, so recolouring the whole map is one texture upload. Lines (province outlines,
// state borders, war fronts, highlights) are screen-constant-width quads. Picking is done on the CPU with a grid of
// triangles, so a tap never waits for the GPU.
import meshUrl from '../../../../packages/content/map/mesh.bin?url';
import type { Geometry } from './geometry';
import { hexToRgb } from './color';

export interface Mesh {
  provinces: number;
  positions: Float32Array;
  prov: Uint16Array;
  indices: Uint32Array;
  ranges: Uint32Array;
}

let pendingMesh: Promise<Mesh> | undefined;
export function loadMesh(): Promise<Mesh> {
  if (pendingMesh) return pendingMesh;
  pendingMesh = fetch(meshUrl)
    .then((r) => {
      if (!r.ok) throw new Error(`Falha ao carregar a malha do mapa (${r.status})`);
      return r.arrayBuffer();
    })
    .then((buf) => {
      const dv = new DataView(buf);
      const magic = String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3));
      if (magic !== 'MPM1') throw new Error('Malha do mapa inválida');
      const P = dv.getUint32(4, true);
      const V = dv.getUint32(8, true);
      const I = dv.getUint32(12, true);
      let o = 16;
      const positions = new Float32Array(buf, o, V * 2);
      o += V * 8;
      const prov = new Uint16Array(buf, o, V);
      o += Math.ceil((V * 2) / 4) * 4;
      const indices = new Uint32Array(buf, o, I);
      o += I * 4;
      const ranges = new Uint32Array(buf, o, P * 2);
      return { provinces: P, positions, prov, indices, ranges };
    });
  return pendingMesh;
}

/** flag bits stored in the flags texture (R channel) */
export const FLAG = { occupied: 1, hover: 2, selected: 4, pick: 8, ally: 16, rival: 32 } as const;

export interface LineStyle {
  color: string;
  alpha: number;
  width: number; // css px
  /** css px: [on, off] or [on, off, on, off] (the 1840 sheet's dash-and-dot borders) */
  dash?: number[];
  /** the colour comes from each province's band colour (setBand), not `color` */
  band?: boolean;
  /** drawn before the fills: only what lies outside the land shows (the coast's water-lines) */
  under?: boolean;
  /** a ring line (built with side 'out'): drawn from `offset` px out of the line, `width` px thick */
  offset?: number;
}

export interface View {
  x: number;
  y: number;
  k: number;
}

const TEX_W = 256;

function compile(gl: WebGL2RenderingContext, vs: string, fs: string): WebGLProgram {
  const mk = (type: number, src: string) => {
    const sh = gl.createShader(type)!;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) ?? 'shader');
    return sh;
  };
  const p = gl.createProgram()!;
  gl.attachShader(p, mk(gl.VERTEX_SHADER, vs));
  gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link');
  return p;
}

const FILL_VS = `#version 300 es
in vec2 a_pos;
in float a_prov;
uniform vec2 u_res;
uniform vec3 u_view;
uniform sampler2D u_colors;
uniform sampler2D u_flags;
uniform sampler2D u_hatch;
out vec4 v_color;
out vec4 v_hatch;
flat out int v_flags;
void main() {
  int p = int(a_prov);
  ivec2 t = ivec2(p % ${TEX_W}, p / ${TEX_W});
  v_color = texelFetch(u_colors, t, 0);
  v_hatch = texelFetch(u_hatch, t, 0);
  v_flags = int(texelFetch(u_flags, t, 0).r * 255.0 + 0.5);
  vec2 px = a_pos * u_view.z + u_view.xy;
  gl_Position = vec4(px / u_res * 2.0 - 1.0, 0.0, 1.0);
  gl_Position.y = -gl_Position.y;
}`;

const FILL_FS = `#version 300 es
precision mediump float;
in vec4 v_color;
in vec4 v_hatch;
flat in int v_flags;
uniform vec3 u_ink;
uniform vec3 u_gilt;
uniform float u_dpr;
out vec4 o;
void main() {
  vec3 c = v_color.rgb;
  if ((v_flags & 8) != 0) c = mix(c, u_gilt, 0.5);
  if ((v_flags & 1) != 0) {
    float s = mod(gl_FragCoord.x + gl_FragCoord.y, 7.0 * 1.4142 * u_dpr);
    // spec 0.18.0 ui-6: the stripes in the occupier's colour (alpha set), else ink (rebels, spheres)
    bool own = v_hatch.a > 0.5;
    if (s < (own ? 2.6 : 1.6) * 1.4142 * u_dpr) c = own ? v_hatch.rgb : mix(c, u_ink, 0.6);
  }
  if ((v_flags & 2) != 0) c = mix(c, vec3(1.0), 0.16);
  o = vec4(c, 1.0);
}`;

const LINE_VS = `#version 300 es
in vec2 a_pos;
in vec2 a_nrm;
in float a_dist;
in float a_prov;
uniform vec2 u_res;
uniform vec3 u_view;
uniform float u_width;
uniform float u_dpr;
uniform sampler2D u_flags;
uniform sampler2D u_band;
uniform int u_perProvince;
uniform int u_ring;
uniform float u_off;
uniform vec3 u_color;
uniform vec3 u_ally;
uniform vec3 u_rival;
uniform float u_alpha;
out float v_dist;
out vec4 v_color;
void main() {
  float w = u_width;
  vec4 col = vec4(u_color, u_alpha);
  if (u_perProvince == 1) {
    int p = int(a_prov);
    int f = int(texelFetch(u_flags, ivec2(p % ${TEX_W}, p / ${TEX_W}), 0).r * 255.0 + 0.5);
    if ((f & 16) != 0) { w = 1.2; col = vec4(u_ally, 1.0); }
    else if ((f & 32) != 0) { w = 1.2; col = vec4(u_rival, 1.0); }
  } else if (u_perProvince == 2) {
    int p = int(a_prov);
    col = vec4(texelFetch(u_band, ivec2(p % ${TEX_W}, p / ${TEX_W}), 0).rgb, u_alpha);
  }
  // a ring line: its base vertices (province -2) sit at the offset, the others a width further out
  float ext = u_ring == 1 ? u_off + (a_prov < -1.5 ? 0.0 : w) : w * 0.5 + 0.35;
  vec2 px = a_pos * u_view.z + u_view.xy + a_nrm * ext;
  v_dist = a_dist * u_view.z;
  v_color = col;
  gl_Position = vec4(px / u_res * 2.0 - 1.0, 0.0, 1.0);
  gl_Position.y = -gl_Position.y;
}`;

const LINE_FS = `#version 300 es
precision mediump float;
in float v_dist;
in vec4 v_color;
uniform vec4 u_dash;
out vec4 o;
void main() {
  if (u_dash.x > 0.0) {
    float m = mod(v_dist, u_dash.x + u_dash.y + u_dash.z + u_dash.w);
    if (!(m < u_dash.x || (m >= u_dash.x + u_dash.y && m < u_dash.x + u_dash.y + u_dash.z))) discard;
  }
  o = vec4(v_color.rgb * v_color.a, v_color.a);
}`;

interface LineBuffer {
  vao: WebGLVertexArrayObject;
  buf: WebGLBuffer;
  count: number;
  /** vertices sorted by grid cell (CELLS_X × CELLS_Y, then the lines that span cells): first vertex and count of each */
  starts: Int32Array;
  counts: Int32Array;
}

/** the culling grid: the world in cells, so a frame draws only the cells in view (a phone at 16× sees ~1/250 of it) */
const CELLS_X = 48;
const CELLS_Y = 24;
const SPAN = CELLS_X * CELLS_Y; // the bucket of what crosses cells (always drawn)

/** sort quads (`per` floats each) into grid cells by their first and third points; returns the sorted data and the
 *  start and count of each cell (in units of `unit` floats) */
function bucket(data: ArrayLike<number>, per: number, unit: number, W: number, H: number, pt: (q: number, k: 0 | 1) => [number, number]) {
  const n = Math.floor(data.length / per);
  const cell = new Int32Array(n);
  const counts = new Int32Array(SPAN + 1);
  const cw = W / CELLS_X;
  const ch = H / CELLS_Y;
  for (let q = 0; q < n; q++) {
    const [ax, ay] = pt(q, 0);
    const [bx, by] = pt(q, 1);
    const cx0 = Math.floor(Math.min(ax, bx) / cw);
    const cx1 = Math.floor(Math.max(ax, bx) / cw);
    const cy0 = Math.floor(Math.min(ay, by) / ch);
    const cy1 = Math.floor(Math.max(ay, by) / ch);
    const c = cx0 !== cx1 || cy0 !== cy1 || cx0 < 0 || cy0 < 0 || cx1 >= CELLS_X || cy1 >= CELLS_Y ? SPAN : cy0 * CELLS_X + cx0;
    cell[q] = c;
    counts[c]++;
  }
  const starts = new Int32Array(SPAN + 1);
  for (let c = 1; c <= SPAN; c++) starts[c] = starts[c - 1] + counts[c - 1];
  const fill = starts.slice();
  return { cell, starts, counts, fill, n, unit };
}

/** CPU line geometry: each segment becomes a quad (two triangles) with an outward unit normal per vertex. */
export class LineBuilder {
  data: number[] = [];
  /** points: flat [x0,y0,x1,y1,...] in world units; prov: province index (or -1). `side`: 'both' grows to both
   *  sides; 'in' only to the left of its direction (the inner band of a ring wound with its inside on the left);
   *  'out' only to the right, as a ring line (LineStyle.offset: the coast's water-lines) */
  polyline(pts: ArrayLike<number>, prov = -1, closed = false, side: boolean | 'both' | 'in' | 'out' = 'both'): void {
    const oneSided = side === true || side === 'in';
    const out = side === 'out';
    const n = pts.length / 2;
    if (n < 2) return;
    const segs = closed ? n : n - 1;
    // each segment's unit normal, then a mitred normal at each joint so neighbouring quads meet (no comb of gaps
    // and overlaps along curves); sharp turns keep the plain normal
    const sn = new Float64Array(segs * 2);
    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % n;
      const dx = pts[2 * j] - pts[2 * i];
      const dy = pts[2 * j + 1] - pts[2 * i + 1];
      const len = Math.hypot(dx, dy) || 1;
      sn[2 * i] = -dy / len;
      sn[2 * i + 1] = dx / len;
    }
    const joint = (v: number, seg: number): [number, number] => {
      // v: the vertex; seg: the segment drawn; the segments before and after v (or seg itself at an open end)
      const prev = v > 0 ? v - 1 : closed ? segs - 1 : -1;
      const next = v < segs ? v : closed ? 0 : -1;
      const a = prev >= 0 ? prev : seg;
      const b = next >= 0 ? next : seg;
      let mx = sn[2 * a] + sn[2 * b];
      let my = sn[2 * a + 1] + sn[2 * b + 1];
      const ml = Math.hypot(mx, my);
      if (ml < 1e-6) return [sn[2 * seg], sn[2 * seg + 1]];
      mx /= ml;
      my /= ml;
      // a sharp turn would throw a long spike: keep the segment's own normal there
      const c = mx * sn[2 * seg] + my * sn[2 * seg + 1];
      if (c < 0.7) return [sn[2 * seg], sn[2 * seg + 1]];
      return [mx / c, my / c];
    };
    let dist = 0;
    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % n;
      const x0 = pts[2 * i];
      const y0 = pts[2 * i + 1];
      const x1 = pts[2 * j];
      const y1 = pts[2 * j + 1];
      const len = Math.hypot(x1 - x0, y1 - y0);
      if (len === 0) continue;
      let [ax, ay] = joint(i, i);
      let [bx, by] = joint(j, i);
      if (out) {
        [ax, ay, bx, by] = [-ax, -ay, -bx, -by];
        // the base vertices carry the normal too, marked by province -2
        this.data.push(x0, y0, ax, ay, dist, -2, x0, y0, ax, ay, dist, prov, x1, y1, bx, by, dist + len, -2);
        this.data.push(x1, y1, bx, by, dist + len, -2, x0, y0, ax, ay, dist, prov, x1, y1, bx, by, dist + len, prov);
        dist += len;
        continue;
      }
      const d0 = dist;
      const d1 = dist + len;
      dist = d1;
      // two triangles: (0+,0-,1+) (1+,0-,1-); one-sided, the minus side stays on the line
      const amx = oneSided ? 0 : -ax;
      const amy = oneSided ? 0 : -ay;
      const bmx = oneSided ? 0 : -bx;
      const bmy = oneSided ? 0 : -by;
      this.data.push(x0, y0, ax, ay, d0, prov, x0, y0, amx, amy, d0, prov, x1, y1, bx, by, d1, prov);
      this.data.push(x1, y1, bx, by, d1, prov, x0, y0, amx, amy, d0, prov, x1, y1, bmx, bmy, d1, prov);
    }
  }
}

export function parsePath(d: string): number[][] {
  const out: number[][] = [];
  for (const part of d.split(/[MZ]/)) {
    const nums = part.match(/-?\d+(?:\.\d+)?/g);
    if (!nums || nums.length < 4) continue;
    out.push(nums.map(Number));
  }
  return out;
}

export class MapRenderer {
  readonly gl: WebGL2RenderingContext;
  private fillProg: WebGLProgram;
  private lineProg: WebGLProgram;
  private fillVao: WebGLVertexArrayObject;
  private fillStarts!: Int32Array;
  private fillCounts!: Int32Array;
  /** the screen x of the map copy being drawn (culling) */
  private curCx = 0;
  private colorTex: WebGLTexture;
  private flagTex: WebGLTexture;
  private hatchTex: WebGLTexture;
  private bandTex: WebGLTexture;
  private colors: Uint8Array;
  private hatch: Uint8Array;
  private band: Uint8Array;
  readonly flags: Uint8Array;
  private outlines: LineBuffer;
  private layers = new Map<string, { buf: LineBuffer; style: LineStyle; styles: LineStyle[] }>();
  private order: string[] = [];
  private grid: { cell: number; cols: number; rows: number; minX: number; minY: number; cells: Int32Array[] };
  private dirty = true;
  private raf = 0;
  view: View = { x: 0, y: 0, k: 1 };
  ink: string = '#2b2117';
  provStroke: [string, number] = ['#2b2117', 0.26];
  /** the province outlines' dash (the 1840 sheet dots them) */
  provDash: number[] | undefined;
  good = '#4d6b3c';
  war = '#8e2a1f';
  gilt = '#94721f';
  onFrame?: () => void;
  /** timings of the last frame (ms): GL draw (with gl.finish when `measure`), overlay callback */
  stats = { draw: 0, overlay: 0, recolor: 0 };
  measure = false;
  /** e2e: layers left out of the draw ('fills' and 'outlines' too), to measure each one's cost */
  hidden = new Set<string>();
  /** animate: a layer whose alpha pulses (war fronts); null when nothing animates */
  pulse: string | null = null;

  constructor(
    readonly canvas: HTMLCanvasElement,
    readonly mesh: Mesh,
    readonly geo: Geometry,
  ) {
    const gl = canvas.getContext('webgl2', { antialias: true, premultipliedAlpha: true, alpha: true, preserveDrawingBuffer: false });
    if (!gl) throw new Error('WebGL2 indisponível');
    this.gl = gl;
    this.fillProg = compile(gl, FILL_VS, FILL_FS);
    this.lineProg = compile(gl, LINE_VS, LINE_FS);
    // fill mesh
    this.fillVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.fillVao);
    const pb = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, pb);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.positions, gl.STATIC_DRAW);
    const la = gl.getAttribLocation(this.fillProg, 'a_pos');
    gl.enableVertexAttribArray(la);
    gl.vertexAttribPointer(la, 2, gl.FLOAT, false, 0, 0);
    const vb = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, vb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh.prov), gl.STATIC_DRAW);
    const lp = gl.getAttribLocation(this.fillProg, 'a_prov');
    gl.enableVertexAttribArray(lp);
    gl.vertexAttribPointer(lp, 1, gl.FLOAT, false, 0, 0);
    const ib = gl.createBuffer()!;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    // triangles sorted by grid cell, so a frame draws only those in view (the CPU picking keeps mesh.indices)
    const I = mesh.indices;
    const P = mesh.positions;
    const fb = bucket(I, 3, 3, geo.viewBox[2], geo.viewBox[3], (t, k) => {
      const a = I[t * 3] * 2;
      const b = I[t * 3 + 1] * 2;
      const c = I[t * 3 + 2] * 2;
      return k ? [Math.max(P[a], P[b], P[c]), Math.max(P[a + 1], P[b + 1], P[c + 1])] : [Math.min(P[a], P[b], P[c]), Math.min(P[a + 1], P[b + 1], P[c + 1])];
    });
    const sortedIdx = new Uint32Array(I.length);
    for (let t = 0; t < fb.n; t++) {
      const at = fb.fill[fb.cell[t]]++ * 3;
      sortedIdx[at] = I[t * 3];
      sortedIdx[at + 1] = I[t * 3 + 1];
      sortedIdx[at + 2] = I[t * 3 + 2];
    }
    this.fillStarts = fb.starts.map((x) => x * 3);
    this.fillCounts = fb.counts.map((x) => x * 3);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, sortedIdx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    // per-province textures
    const rows = Math.ceil(mesh.provinces / TEX_W);
    this.colors = new Uint8Array(TEX_W * rows * 4);
    this.flags = new Uint8Array(TEX_W * rows);
    this.colorTex = this.makeTex(gl.RGBA8, gl.RGBA, this.colors, rows);
    this.flagTex = this.makeTex(gl.R8, gl.RED, this.flags, rows);
    this.hatch = new Uint8Array(TEX_W * rows * 4);
    this.hatchTex = this.makeTex(gl.RGBA8, gl.RGBA, this.hatch, rows);
    this.band = new Uint8Array(TEX_W * rows * 4);
    this.bandTex = this.makeTex(gl.RGBA8, gl.RGBA, this.band, rows);
    // province outlines (every ring, with its province index for ally/rival outlines)
    const lb = new LineBuilder();
    geo.ids.forEach((id, p) => {
      for (const ring of parsePath(geo.paths[id] ?? '')) lb.polyline(ring, p, true);
    });
    this.outlines = this.makeLineBuffer(lb);
    this.grid = this.buildGrid();
  }

  private makeTex(internal: number, format: number, data: ArrayBufferView, rows: number): WebGLTexture {
    const gl = this.gl;
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, TEX_W, rows, 0, format, gl.UNSIGNED_BYTE, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  private makeLineBuffer(lb: LineBuilder, prev?: LineBuffer): LineBuffer {
    const gl = this.gl;
    const vao = prev?.vao ?? gl.createVertexArray()!;
    const buf = prev?.buf ?? gl.createBuffer()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    // sort the quads (6 vertices × 6 floats) into cells by their two ends (vertices 0 and 2)
    const d = lb.data;
    const b = bucket(d, 36, 6, this.geo.viewBox[2], this.geo.viewBox[3], (q, k) => (k ? [d[q * 36 + 12], d[q * 36 + 13]] : [d[q * 36], d[q * 36 + 1]]));
    const sorted = new Float32Array(d.length);
    for (let q = 0; q < b.n; q++) {
      const at = b.fill[b.cell[q]]++ * 36;
      for (let i = 0; i < 36; i++) sorted[at + i] = d[q * 36 + i];
    }
    gl.bufferData(gl.ARRAY_BUFFER, sorted, gl.STATIC_DRAW);
    if (!prev) {
      const stride = 6 * 4;
      const at = (name: string, size: number, off: number) => {
        const l = gl.getAttribLocation(this.lineProg, name);
        if (l < 0) return;
        gl.enableVertexAttribArray(l);
        gl.vertexAttribPointer(l, size, gl.FLOAT, false, stride, off * 4);
      };
      at('a_pos', 2, 0);
      at('a_nrm', 2, 2);
      at('a_dist', 1, 4);
      at('a_prov', 1, 5);
    }
    gl.bindVertexArray(null);
    return { vao, buf, count: lb.data.length / 6, starts: b.starts.map((x) => x * 6), counts: b.counts.map((x) => x * 6) };
  }

  /** the vertex (or index) ranges of the cells in view, row by row, plus the cells-spanning bucket; `margin` css px */
  private visibleRanges(starts: Int32Array, counts: Int32Array, cx: number, margin: number): [number, number][] {
    const { k, y } = this.view;
    const [, , W, H] = this.geo.viewBox;
    const m = margin / k;
    const x0 = -cx / k - m;
    const x1 = (this.canvas.clientWidth - cx) / k + m;
    const y0 = -y / k - m;
    const y1 = (this.canvas.clientHeight - y) / k + m;
    const out: [number, number][] = [];
    if (counts[SPAN]) out.push([starts[SPAN], counts[SPAN]]);
    if (x1 < 0 || x0 > W || y1 < 0 || y0 > H) return out;
    const ix0 = Math.max(0, Math.floor(x0 / (W / CELLS_X)));
    const ix1 = Math.min(CELLS_X - 1, Math.floor(x1 / (W / CELLS_X)));
    const iy0 = Math.max(0, Math.floor(y0 / (H / CELLS_Y)));
    const iy1 = Math.min(CELLS_Y - 1, Math.floor(y1 / (H / CELLS_Y)));
    for (let iy = iy0; iy <= iy1; iy++) {
      const a = iy * CELLS_X + ix0;
      const z = iy * CELLS_X + ix1;
      const n = starts[z] + counts[z] - starts[a];
      if (n > 0) out.push([starts[a], n]);
    }
    return out;
  }

  /** set (or replace) a named line layer; layers draw in insertion order after the outlines. Several styles draw
   *  the same lines several times, in order (the coast's water-lines) */
  setLayer(name: string, lb: LineBuilder, style: LineStyle | LineStyle[]): void {
    const cur = this.layers.get(name);
    const buf = this.makeLineBuffer(lb, cur?.buf);
    const styles = Array.isArray(style) ? style : [style];
    this.layers.set(name, { buf, style: styles[0], styles });
    if (!this.order.includes(name)) this.order.push(name);
    this.invalidate();
  }
  /** change a layer's styles without rebuilding its lines (widths that follow the zoom) */
  restyle(name: string, style: LineStyle | LineStyle[]): void {
    const l = this.layers.get(name);
    if (!l) return;
    l.styles = Array.isArray(style) ? style : [style];
    l.style = l.styles[0];
    this.invalidate();
  }
  setLayerOrder(names: string[]): void {
    this.order = names.filter((n) => this.layers.has(n)).concat(this.order.filter((n) => !names.includes(n)));
    this.invalidate();
  }

  setColors(fills: (p: number) => string): void {
    for (let p = 0; p < this.mesh.provinces; p++) {
      const [r, g, b] = hexToRgb(fills(p));
      this.colors.set([r, g, b, 255], p * 4);
    }
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.colorTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, TEX_W, this.colors.length / 4 / TEX_W, gl.RGBA, gl.UNSIGNED_BYTE, this.colors);
    this.invalidate();
  }

  /** spec 0.18.0 ui-6: each occupied province's stripe colour (null: the ink stripes) */
  setHatch(colorOf: (p: number) => string | null): void {
    for (let p = 0; p < this.mesh.provinces; p++) {
      const c = colorOf(p);
      if (c) {
        const [r, g, b] = hexToRgb(c);
        this.hatch.set([r, g, b, 255], p * 4);
      } else this.hatch.set([0, 0, 0, 0], p * 4);
    }
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.hatchTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, TEX_W, this.hatch.length / 4 / TEX_W, gl.RGBA, gl.UNSIGNED_BYTE, this.hatch);
    this.invalidate();
  }

  /** the colour of each province's inner border band (LineStyle.band) */
  setBand(colorOf: (p: number) => string): void {
    for (let p = 0; p < this.mesh.provinces; p++) this.band.set([...hexToRgb(colorOf(p)), 255], p * 4);
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.bandTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, TEX_W, this.band.length / 4 / TEX_W, gl.RGBA, gl.UNSIGNED_BYTE, this.band);
    this.invalidate();
  }

  uploadFlags(): void {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.flagTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, TEX_W, this.flags.length / TEX_W, gl.RED, gl.UNSIGNED_BYTE, this.flags);
    this.invalidate();
  }

  /** the world map wraps horizontally (Miller, docs/11 § 10.1): the Pacific is continuous */
  wrap = true;

  /** screen x offsets (CSS px) of the copies of the map that cross the canvas */
  copies(): number[] {
    const { x, k } = this.view;
    if (!this.wrap) return [x];
    const mw = this.geo.viewBox[2] * k;
    const w = this.canvas.clientWidth;
    const out: number[] = [];
    for (let n = Math.ceil((-x - mw) / mw); x + n * mw < w && out.length < 6; n++) out.push(x + n * mw);
    return out.length ? out : [x];
  }

  setView(v: View): void {
    this.view = v;
    this.invalidate();
  }

  invalidate(): void {
    this.dirty = true;
    if (!this.raf) this.raf = requestAnimationFrame(this.frame);
  }

  private pulseTimer = 0;
  private frame = (t: number) => {
    this.raf = 0;
    if (this.dirty || this.pulse) this.draw(t);
    this.dirty = false;
    // the war-front pulse redraws the whole map: about 10 times a second is enough (phones heat up at 60–120),
    // and the timer, unlike requestAnimationFrame, does not wake the page every frame in between
    if (this.pulse && !this.pulseTimer)
      this.pulseTimer = window.setTimeout(() => {
        this.pulseTimer = 0;
        if (!this.raf && document.visibilityState === 'visible') this.raf = requestAnimationFrame(this.frame);
        else if (!this.raf) this.invalidate();
      }, 100);
  };

  /** resize the drawing buffer to the canvas' CSS size × devicePixelRatio */
  resize(): void {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(this.canvas.clientWidth * dpr));
    const h = Math.max(1, Math.round(this.canvas.clientHeight * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.invalidate();
  }

  draw(time = 0): void {
    const t0 = performance.now();
    const gl = this.gl;
    const dpr = this.canvas.width / Math.max(1, this.canvas.clientWidth);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const res = [this.canvas.width, this.canvas.height];
    const view = [this.view.x * dpr, this.view.y * dpr, this.view.k * dpr];
    const copies = this.copies();
    const rgb = (h: string) => hexToRgb(h).map((x) => x / 255);
    // lines (set up once; drawn under and over the fills)
    gl.useProgram(this.lineProg);
    const lu = (n: string) => gl.getUniformLocation(this.lineProg, n);
    gl.uniform1i(lu('u_flags'), 1);
    gl.uniform1i(lu('u_band'), 3);
    gl.uniform2fv(lu('u_res'), res);
    gl.uniform3fv(lu('u_view'), view);
    gl.uniform1f(lu('u_dpr'), dpr);
    gl.uniform3fv(lu('u_ally'), rgb(this.good));
    gl.uniform3fv(lu('u_rival'), rgb(this.war));
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.flagTex);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, this.bandTex);
    const drawLines = (lb: LineBuffer, st: LineStyle, perProvince: boolean, alpha = st.alpha) => {
      if (!lb.count) return;
      gl.uniform1i(lu('u_perProvince'), st.band ? 2 : perProvince ? 1 : 0);
      gl.uniform1i(lu('u_ring'), st.offset !== undefined ? 1 : 0);
      gl.uniform1f(lu('u_off'), (st.offset ?? 0) * dpr);
      gl.uniform3fv(lu('u_color'), rgb(st.color));
      gl.uniform1f(lu('u_alpha'), alpha);
      gl.uniform1f(lu('u_width'), st.width * dpr);
      const d = st.dash ?? [];
      gl.uniform4fv(lu('u_dash'), [0, 1, 2, 3].map((i) => (d[i] ?? 0) * dpr));
      gl.bindVertexArray(lb.vao);
      // only the cells in view (40 px of margin for widths and the water-lines' offsets)
      for (const [first, n] of this.visibleRanges(lb.starts, lb.counts, this.curCx, 40)) gl.drawArrays(gl.TRIANGLES, first, n);
    };
    const under = this.order.filter((n) => this.layers.get(n)?.style.under && !this.hidden.has(n));
    if (under.length) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      for (const cx of copies) {
        this.curCx = cx;
        gl.uniform3fv(lu('u_view'), [cx * dpr, view[1], view[2]]);
        for (const name of under) for (const st of this.layers.get(name)!.styles) drawLines(this.layers.get(name)!.buf, st, false);
      }
      gl.disable(gl.BLEND);
    }
    // fills
    gl.useProgram(this.fillProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.colorTex);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.flagTex);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.hatchTex);
    const fu = (n: string) => gl.getUniformLocation(this.fillProg, n);
    gl.uniform1i(fu('u_colors'), 0);
    gl.uniform1i(fu('u_flags'), 1);
    gl.uniform1i(fu('u_hatch'), 2);
    gl.uniform2fv(fu('u_res'), res);
    gl.uniform3fv(fu('u_view'), view);
    gl.uniform3fv(fu('u_ink'), rgb(this.ink));
    gl.uniform3fv(fu('u_gilt'), rgb(this.gilt));
    gl.uniform1f(fu('u_dpr'), dpr);
    gl.bindVertexArray(this.fillVao);
    for (const cx of copies) {
      if (this.hidden.has('fills')) break;
      gl.uniform3fv(fu('u_view'), [cx * dpr, view[1], view[2]]);
      for (const [first, n] of this.visibleRanges(this.fillStarts, this.fillCounts, cx, 2)) gl.drawElements(gl.TRIANGLES, n, gl.UNSIGNED_INT, first * 4);
    }
    // lines over the fills
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(this.lineProg);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.flagTex);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, this.bandTex);
    for (const cx of copies) {
      this.curCx = cx;
      gl.uniform3fv(lu('u_view'), [cx * dpr, view[1], view[2]]);
      if (!this.hidden.has('outlines')) drawLines(this.outlines, { color: this.provStroke[0], alpha: this.provStroke[1], width: 0.5, dash: this.provDash }, true);
      for (const name of this.order) {
        const l = this.layers.get(name);
        if (!l || l.style.under || this.hidden.has(name)) continue;
        for (const st of l.styles) {
          const a = name === this.pulse ? st.alpha * (0.72 + 0.28 * Math.cos((time / 1600) * Math.PI)) : st.alpha;
          drawLines(l.buf, st, false, a);
        }
      }
    }
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
    if (this.measure) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    const t1 = performance.now();
    this.onFrame?.();
    this.stats = { ...this.stats, draw: t1 - t0, overlay: performance.now() - t1 };
  }

  // ---------------------------------------------------------------- picking (CPU grid of triangles)
  private buildGrid() {
    const [, , W, H] = this.geo.viewBox;
    const cell = Math.max(W, H) / 160;
    const cols = Math.ceil(W / cell) + 1;
    const rows = Math.ceil(H / cell) + 1;
    const lists: number[][] = Array.from({ length: cols * rows }, () => []);
    const { positions: P, indices: I } = this.mesh;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 2;
      const b = I[t + 1] * 2;
      const c = I[t + 2] * 2;
      const x0 = Math.min(P[a], P[b], P[c]);
      const x1 = Math.max(P[a], P[b], P[c]);
      const y0 = Math.min(P[a + 1], P[b + 1], P[c + 1]);
      const y1 = Math.max(P[a + 1], P[b + 1], P[c + 1]);
      const cx0 = Math.max(0, Math.floor(x0 / cell));
      const cx1 = Math.min(cols - 1, Math.floor(x1 / cell));
      const cy0 = Math.max(0, Math.floor(y0 / cell));
      const cy1 = Math.min(rows - 1, Math.floor(y1 / cell));
      for (let y = cy0; y <= cy1; y++) for (let x = cx0; x <= cx1; x++) lists[y * cols + x].push(t);
    }
    return { cell, cols, rows, minX: 0, minY: 0, cells: lists.map((l) => Int32Array.from(l)) };
  }

  /** world coordinates of a CSS-pixel point in the canvas */
  toWorld(px: number, py: number): [number, number] {
    const W = this.geo.viewBox[2];
    const x = (px - this.view.x) / this.view.k;
    return [this.wrap ? ((x % W) + W) % W : x, (py - this.view.y) / this.view.k];
  }

  /** province index under a CSS-pixel point, or -1 */
  pick(px: number, py: number): number {
    const [wx, wy] = this.toWorld(px, py);
    const g = this.grid;
    const cx = Math.floor(wx / g.cell);
    const cy = Math.floor(wy / g.cell);
    if (cx < 0 || cy < 0 || cx >= g.cols || cy >= g.rows) return -1;
    const { positions: P, indices: I, prov } = this.mesh;
    for (const t of g.cells[cy * g.cols + cx]) {
      const a = I[t] * 2;
      const b = I[t + 1] * 2;
      const c = I[t + 2] * 2;
      const d1 = (wx - P[b]) * (P[a + 1] - P[b + 1]) - (P[a] - P[b]) * (wy - P[b + 1]);
      const d2 = (wx - P[c]) * (P[b + 1] - P[c + 1]) - (P[b] - P[c]) * (wy - P[c + 1]);
      const d3 = (wx - P[a]) * (P[c + 1] - P[a + 1]) - (P[c] - P[a]) * (wy - P[a + 1]);
      const neg = d1 < 0 || d2 < 0 || d3 < 0;
      const pos = d1 > 0 || d2 > 0 || d3 > 0;
      if (!(neg && pos)) return prov[I[t]];
    }
    return -1;
  }

  dispose(): void {
    cancelAnimationFrame(this.raf);
    clearTimeout(this.pulseTimer);
    this.raf = 0;
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}

/**
 * WebGL2 with a hardware renderer. Software renderers (SwiftShader, llvmpipe, Microsoft Basic Render) draw the map
 * slower than the browser's own SVG rasteriser, so the SVG map is used there unless `force` is set.
 */
export function supportsWebGL2(force = false): boolean {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2');
    if (!gl) return false;
    if (force) return true;
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return !/swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
  } catch {
    return false;
  }
}
