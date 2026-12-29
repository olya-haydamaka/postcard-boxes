import type { Family } from '@boxes/core';
import {
  AmbientLight,
  BufferAttribute,
  BufferGeometry,
  DirectionalLight,
  EdgesGeometry,
  Group,
  LineBasicMaterial,
  LineDashedMaterial,
  LineSegments,
  Mesh,
  MeshLambertMaterial,
  OrthographicCamera,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three';
import type { Geometry } from '../app/geometry.ts';
import type { App } from '../app/state.ts';
import { preset } from './render.ts';

/**
 * The popup's 3D figures (three.js, loaded the first time the popup opens): the box, the box lowered onto its
 * neighbour, the joined pair. They share one WebGL renderer and copy its picture into their own canvas, so the popup
 * costs one GL context however many figures it has.
 */
const INK = '#2b241d';

/* ---------- 3D figures ---------- */

interface FigBox {
  readonly family: Family;
  readonly sides: readonly string[];
  readonly x: number;
  readonly y: number;
  readonly z?: number;
  readonly size: readonly [number, number, number];
}

interface FigSpec {
  readonly boxes: readonly FigBox[];
  readonly az: number;
  readonly el: number;
  /** Dashed landing guides: point pairs in plan mm (x, y, z). */
  readonly guides?: readonly (readonly [readonly [number, number, number], readonly [number, number, number]])[];
}

interface FigState extends FigSpec {
  az: number;
  el: number;
  zoom: number;
  readonly az0: number;
  readonly el0: number;
}

const P3 = (x: number, y: number, z: number) => new Vector3(x, z, -y);

export class Figures {
  readonly #geo: Geometry;
  #renderer: WebGLRenderer | undefined;
  readonly #figs = new Map<string, FigState>();
  readonly #meshes = new Map<string, BufferGeometry>();

  constructor(geo: Geometry) {
    this.#geo = geo;
  }

  specs(app: App): Record<string, FigSpec> {
    const rf = preset(app, 'postcard_a6');
    if (!rf) return {};
    const [w, d, h] = rf.shape.size;
    const G = app.d.ctx.d.G;
    const x2 = w + G;
    const lift = h * 1.05;
    const box = (sides: string[], x: number, z = 0): FigBox => ({ family: rf.family, sides, x, y: 0, z, size: [w, d, h] });
    return {
      one: { boxes: [box(['N', 'E', 'S', 'W'], 0)], az: -35, el: 30 },
      two: {
        boxes: [box(['N', 'E'], 0), box(['N', 'W'], x2, lift)],
        az: 40,
        el: 22,
        guides: [
          [[x2, 0, lift], [x2, 0, 0]],
          [[x2 + w, 0, lift], [x2 + w, 0, 0]],
          [[x2 + w, d, lift], [x2 + w, d, 0]],
          [[x2 + w, 0, 0], [x2 + w, d, 0]],
          [[x2, 0, 0], [x2 + w, 0, 0]],
        ],
      },
      done: { boxes: [box(['N', 'E'], 0), box(['N', 'W'], x2)], az: -35, el: 30 },
    };
  }

  /** Draw every figure in the open popup (after it is rendered, and when a mesh arrives). */
  drawAll(app: App): void {
    for (const el of document.querySelectorAll<HTMLElement>('[data-v3fig]')) this.draw(app, el.dataset['v3fig']!);
  }

  state(app: App, key: string): FigState | undefined {
    let s = this.#figs.get(key);
    const spec = this.specs(app)[key];
    if (!spec) return undefined;
    if (!s) {
      s = { ...spec, zoom: 1, az0: spec.az, el0: spec.el };
      this.#figs.set(key, s);
    }
    return s;
  }

  reset(app: App, key: string): void {
    const s = this.state(app, key);
    if (!s) return;
    Object.assign(s, { az: s.az0, el: s.el0, zoom: 1 });
    this.draw(app, key);
  }

  orbit(app: App, key: string, az: number, el: number): void {
    const s = this.state(app, key);
    if (!s) return;
    s.az = az;
    s.el = Math.max(8, Math.min(88, el));
    this.draw(app, key);
  }

  zoomBy(app: App, key: string, f: number): void {
    const s = this.state(app, key);
    if (!s) return;
    s.zoom = Math.max(0.6, Math.min(4, s.zoom * f));
    this.draw(app, key);
  }

  draw(app: App, key: string): void {
    const host = document.querySelector<HTMLElement>(`[data-v3fig="${key}"]`);
    const canvas = host?.querySelector<HTMLCanvasElement>('canvas.figc');
    const s = this.state(app, key);
    if (!host || !canvas || !s) return;
    const width = Math.max(200, host.clientWidth);
    const height = Number(canvas.dataset['h'] ?? 220);
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    this.#renderer ??= new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    const r = this.#renderer;
    r.setPixelRatio(ratio);
    r.setSize(width, height, false);
    const scene = new Scene();
    scene.add(new AmbientLight('#ffffff', 1.9));
    const sun = new DirectionalLight('#ffffff', 1.7);
    sun.position.set(0.5, 1, -0.9);
    scene.add(sun);
    let x0 = Infinity, y0 = Infinity, z1 = 0, x1 = -Infinity, y1 = -Infinity;
    for (const b of s.boxes) {
      const [w, d, h] = b.size;
      x0 = Math.min(x0, b.x);
      y0 = Math.min(y0, b.y);
      x1 = Math.max(x1, b.x + w);
      y1 = Math.max(y1, b.y + d);
      z1 = Math.max(z1, (b.z ?? 0) + h);
      const g = new Group();
      g.position.copy(P3(b.x, b.y, b.z ?? 0));
      const mk = `${b.family.id}|${b.sides.join('')}`;
      const geo = this.#meshes.get(mk);
      if (geo) {
        g.add(new Mesh(geo, new MeshLambertMaterial({ color: '#B4B2A9', flatShading: true })));
        g.add(new LineSegments(new EdgesGeometry(geo, 35), new LineBasicMaterial({ color: '#5F5E5A' })));
      } else {
        void this.#geo.build(app.doc.profile, b.family, b.sides, { mesh: true }).then((res) => {
          if (!res.positions || !res.indices || this.#meshes.has(mk)) return;
          const bg = new BufferGeometry();
          const p = res.positions;
          const out = new Float32Array(p.length);
          for (let i = 0; i < p.length; i += 3) {
            out[i] = p[i]!;
            out[i + 1] = p[i + 2]!;
            out[i + 2] = -p[i + 1]!;
          }
          bg.setAttribute('position', new BufferAttribute(out, 3));
          bg.setIndex(new BufferAttribute(res.indices, 1));
          bg.computeVertexNormals();
          this.#meshes.set(mk, bg);
          this.drawAll(app);
        }, () => undefined);
      }
      scene.add(g);
    }
    for (const [a, b] of s.guides ?? []) {
      const l = new LineSegments(new BufferGeometry().setFromPoints([P3(...a), P3(...b)]), new LineDashedMaterial({ color: INK, dashSize: 4, gapSize: 3 }));
      l.computeLineDistances();
      scene.add(l);
    }
    const center = P3((x0 + x1) / 2, (y0 + y1) / 2, z1 / 2);
    const R = Math.hypot(x1 - x0, y1 - y0, z1) / 2 / s.zoom + 6;
    const aspect = width / height;
    const camera = new OrthographicCamera(-R * aspect, R * aspect, R, -R, -5000, 5000);
    const az = (s.az * Math.PI) / 180;
    const el = (s.el * Math.PI) / 180;
    camera.position.copy(center).addScaledVector(P3(-Math.sin(az) * Math.cos(el), Math.cos(az) * Math.cos(el), Math.sin(el)), 1000);
    camera.lookAt(center);
    r.render(scene, camera);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(r.domElement, 0, 0, canvas.width, canvas.height);
  }
}

