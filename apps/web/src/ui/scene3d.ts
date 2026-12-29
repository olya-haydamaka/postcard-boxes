import { familyFill } from '@boxes/commands';
import type { Cell } from '@boxes/core';
import {
  AmbientLight,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  DirectionalLight,
  DoubleSide,
  EdgesGeometry,
  Group,
  LineBasicMaterial,
  LineDashedMaterial,
  LineSegments,
  Mesh,
  MeshLambertMaterial,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Material,
  type Object3D,
} from 'three';
import { Geometry } from '../app/geometry.ts';
import type { App } from '../app/state.ts';
import { cam, INK, PAPER, standOf, WALL, WALL_S } from './view3d.ts';

/**
 * The 3D tab's scene (three.js, loaded the first time the tab opens): the drawer seen at an angle, every box the
 * engine's real mesh. Plan millimetres map to three.js as x = east, y = up, z = south, so the scene stays
 * right-handed and, seen from the front (north), east is on the left.
 */
/** Plan (x, y) and height z → three.js. */
const P3 = (x: number, y: number, z: number) => new Vector3(x, z, -y);

/** The scene: kept between renders, rebuilt only when the layout changes. */
export class Scene3D {
  readonly #geo: Geometry;
  #renderer: WebGLRenderer | undefined;
  #scene = new Scene();
  #camera = new OrthographicCamera(-1, 1, 1, -1, -5000, 5000);
  #content = new Group();
  #key = '';
  #meshes = new Map<string, BufferGeometry>();
  #center = new Vector3();
  #radius = 300;
  #label: HTMLElement | null = null;
  #front = new Vector3();
  readonly #materials: Material[] = [];

  constructor(geo: Geometry) {
    this.#geo = geo;
    this.#scene.add(new AmbientLight('#ffffff', 1.9));
    // from the front left and above (the front is north, −z here), so the walls facing the reader are lit
    const sun = new DirectionalLight('#ffffff', 1.7);
    sun.position.set(0.5, 1, -0.9);
    this.#scene.add(sun);
    const fill = new DirectionalLight('#ffffff', 0.6);
    fill.position.set(0.8, 0.4, -0.6);
    this.#scene.add(fill);
    this.#scene.add(this.#content);
  }

  #mat<T extends Material>(m: T): T {
    this.#materials.push(m);
    return m;
  }

  /** Put the canvas into the 3D tab's #v3d (again after every page render). */
  mount(host: HTMLElement, app: App, width: number, height: number): void {
    if (!this.#renderer) {
      this.#renderer = new WebGLRenderer({ antialias: true, alpha: true });
      this.#renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    }
    const canvas = this.#renderer.domElement;
    canvas.classList.add('v3d');
    host.prepend(canvas);
    this.#renderer.setSize(width, height);
    this.#label = host.querySelector('.v3front');
    this.update(app);
    this.render();
  }

  /** Rebuild the scene when the layout, the drawer or the contents toggle changed. */
  update(app: App): void {
    const { d, doc } = app;
    const key = JSON.stringify([doc.families, doc.boxes, doc.space, doc.drawer, cam.contents]);
    if (key === this.#key) return;
    this.#key = key;
    for (const o of [...this.#content.children]) this.#content.remove(o);
    const dr = doc.space === 'drawer' ? doc.drawer : null;
    const fp = d.footprints;
    const x0 = Math.min(dr ? 0 : Infinity, ...fp.map((f) => f.x));
    const y0 = Math.min(dr ? 0 : Infinity, ...fp.map((f) => f.y));
    const x1 = Math.max(dr ? dr.width : -Infinity, ...fp.map((f) => f.x + f.w));
    const y1 = Math.max(dr ? dr.depth : -Infinity, ...fp.map((f) => f.y + f.d));
    const H = dr?.height;
    this.#center = P3((x0 + x1) / 2, (y0 + y1) / 2, 50);
    this.#radius = Math.hypot(x1 - x0, y1 - y0, H ?? 160) / 2 + 20;
    this.#front = P3((x0 + x1) / 2, y1, 0);
    this.#content.add(this.#floor(x0, y0, x1, y1));
    if (dr) this.#content.add(this.#walls(dr.width, dr.depth, Math.min(H ?? 60, 60)));
    if (dr && H) this.#content.add(this.#lid(dr.width, dr.depth, H));
    const T = d.ctx.d.T;
    const floor = d.ctx.profile.print.floor;
    for (const c of d.layout.cells) this.#content.add(this.#box(app, c, T, floor, H));
  }

  #floor(x0: number, y0: number, x1: number, y1: number): Object3D {
    const g = new Group();
    const plane = new Mesh(new PlaneGeometry(x1 - x0 + 40, y1 - y0 + 40), this.#mat(new MeshLambertMaterial({ color: '#f7f3ec' })));
    plane.rotation.x = -Math.PI / 2;
    plane.position.copy(P3((x0 + x1) / 2, (y0 + y1) / 2, -0.2));
    g.add(plane);
    const pts: number[] = [];
    for (let x = Math.ceil(x0 / 50) * 50; x <= x1; x += 50) pts.push(...P3(x, y0, 0).toArray(), ...P3(x, y1, 0).toArray());
    for (let y = Math.ceil(y0 / 50) * 50; y <= y1; y += 50) pts.push(...P3(x0, y, 0).toArray(), ...P3(x1, y, 0).toArray());
    const lines = new BufferGeometry();
    lines.setAttribute('position', new BufferAttribute(new Float32Array(pts), 3));
    g.add(new LineSegments(lines, this.#mat(new LineBasicMaterial({ color: '#e2d9cb' }))));
    return g;
  }

  /** Low, see-through walls at the back and the sides (the front stays open to look in). */
  #walls(w: number, dd: number, h: number): Object3D {
    const g = new Group();
    const mat = this.#mat(new MeshLambertMaterial({ color: '#d9cfc0', transparent: true, opacity: 0.35, side: DoubleSide, depthWrite: false }));
    const edge = this.#mat(new LineBasicMaterial({ color: '#5b4e3e' }));
    const wall = (len: number, at: Vector3, rotY: number) => {
      const m = new Mesh(new PlaneGeometry(len, h), mat);
      m.position.copy(at);
      m.rotation.y = rotY;
      g.add(m);
      const e = new LineSegments(new EdgesGeometry(m.geometry), edge);
      e.position.copy(at);
      e.rotation.y = rotY;
      g.add(e);
    };
    wall(w, P3(w / 2, 0, h / 2), 0);
    wall(dd, P3(0, dd / 2, h / 2), Math.PI / 2);
    wall(dd, P3(w, dd / 2, h / 2), Math.PI / 2);
    return g;
  }

  /** The usable height as a dashed lid. */
  #lid(w: number, dd: number, h: number): Object3D {
    const pts = [P3(0, 0, h), P3(w, 0, h), P3(w, 0, h), P3(w, dd, h), P3(w, dd, h), P3(0, dd, h), P3(0, dd, h), P3(0, 0, h)];
    const geo = new BufferGeometry().setFromPoints(pts);
    const l = new LineSegments(geo, this.#mat(new LineDashedMaterial({ color: INK, dashSize: 8, gapSize: 5 })));
    l.computeLineDistances();
    return l;
  }

  #box(app: App, c: Cell, T: number, floor: number, H: number | undefined): Object3D {
    const g = new Group();
    const [w, dd] = c.rf.shape.size;
    g.position.copy(P3(c.x + w / 2, c.y + dd / 2, 0));
    if (c.variant.turn === 180) g.rotation.y = Math.PI;
    // the family's colour on the floor inside, so types read at a glance
    const inside = new Mesh(new PlaneGeometry(w - 2 * T, dd - 2 * T), this.#mat(new MeshLambertMaterial({ color: familyFill(c.rf.family.id) })));
    inside.rotation.x = -Math.PI / 2;
    inside.position.y = floor + 0.05;
    g.add(inside);
    // not by its name alone: another project may use the same one for a box of another size
    const key = Geometry.key(app.doc.profile, c.rf.family, c.variant.sides);
    const ready = this.#meshes.get(key);
    if (ready) this.#addMesh(g, ready);
    else {
      void this.#geo.build(app.doc.profile, c.rf.family, c.variant.sides, { mesh: true }).then((r) => {
        if (!r.positions || !r.indices || this.#meshes.has(key)) return;
        const geo = new BufferGeometry();
        const p = r.positions;
        const out = new Float32Array(p.length);
        // part (x, y, z) → three, centred on the box
        for (let i = 0; i < p.length; i += 3) {
          out[i] = p[i]! - w / 2;
          out[i + 1] = p[i + 2]!;
          out[i + 2] = -(p[i + 1]! - dd / 2);
        }
        geo.setAttribute('position', new BufferAttribute(out, 3));
        geo.setIndex(new BufferAttribute(r.indices, 1));
        geo.computeVertexNormals();
        this.#meshes.set(key, geo);
        this.#key = '';
        this.update(app);
        this.render();
      }, () => undefined);
    }
    const stand = standOf(c, floor);
    if (stand !== undefined && cam.contents) {
      const sw = w - 2 * T - 5;
      const sd = dd - 2 * T - 6;
      const top = H !== undefined ? Math.min(stand, H) : stand;
      const block = new Mesh(new BoxGeometry(sw, top - floor, sd), this.#mat(new MeshLambertMaterial({ color: PAPER })));
      block.position.y = floor + (top - floor) / 2;
      g.add(block, this.#edges(block));
      if (H !== undefined && stand > H) {
        const over = new Mesh(new BoxGeometry(sw, stand - H, sd), this.#mat(new MeshLambertMaterial({ color: '#b5533a', transparent: true, opacity: 0.35 })));
        over.position.y = H + (stand - H) / 2;
        g.add(over, this.#edges(over));
      }
    }
    return g;
  }

  #edges(m: Mesh): LineSegments {
    const e = new LineSegments(new EdgesGeometry(m.geometry), this.#mat(new LineBasicMaterial({ color: '#8a7862' })));
    e.position.copy(m.position);
    return e;
  }

  #addMesh(g: Group, geo: BufferGeometry): void {
    g.add(new Mesh(geo, this.#mat(new MeshLambertMaterial({ color: WALL, flatShading: true }))));
    g.add(new LineSegments(new EdgesGeometry(geo, 35), this.#mat(new LineBasicMaterial({ color: WALL_S }))));
  }

  render(): void {
    const r = this.#renderer;
    if (!r) return;
    const size = r.getSize(new Vector2());
    const aspect = size.x / Math.max(1, size.y);
    const R = this.#radius / cam.zoom;
    Object.assign(this.#camera, { left: -R * aspect, right: R * aspect, top: R, bottom: -R });
    this.#camera.updateProjectionMatrix();
    const az = (cam.az * Math.PI) / 180;
    const el = (cam.el * Math.PI) / 180;
    // the front (north) faces the camera at azimuth 0
    const dir = P3(-Math.sin(az) * Math.cos(el), Math.cos(az) * Math.cos(el), Math.sin(el));
    this.#camera.position.copy(this.#center).addScaledVector(dir, 1000);
    this.#camera.up.set(0, 1, 0);
    this.#camera.lookAt(this.#center);
    r.render(this.#scene, this.#camera);
    if (this.#label) {
      const p = this.#front.clone().project(this.#camera);
      this.#label.style.left = `${((p.x + 1) / 2) * size.x}px`;
      this.#label.style.top = `${((1 - p.y) / 2) * size.y + 6}px`;
    }
  }
}
