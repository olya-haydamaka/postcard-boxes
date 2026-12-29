import { Geometry } from './app/geometry.ts';
import { App, setAside } from './app/state.ts';
import { LANGS, readLang } from './i18n/index.ts';
import { modalHtml } from './ui/about.ts';
import { wire } from './ui/events.ts';
import { morph } from './ui/morph.ts';
import { esc, type ViewBox } from './ui/plan.ts';
import { header, panel, planStage, preset, printList, tabsBar } from './ui/render.ts';
import type { Figures } from './ui/figures.ts';
import type { Scene3D } from './ui/scene3d.ts';
import { view3dHtml } from './ui/view3d.ts';

declare const __APP_VERSION__: string;

/** Loads once, however often it is asked for; a load that failed is tried again the next time. */
function once<T>(load: () => Promise<T>): () => Promise<T> {
  let loading: Promise<T> | undefined;
  return () =>
    (loading ??= load().catch((e: unknown) => {
      loading = undefined;
      throw e;
    }));
}

/**
 * Postcard boxes in the browser: design v2 (docs/spec.md) on the real engine. Every change is a command of
 * @boxes/commands, the same an agent runs over MCP; geometry runs in a worker under the site's CSP.
 */
async function main() {
  const app = App.boot();
  // a link in the address opens before anything is drawn
  const notes = [app.unread ? app.t.unread : null, await app.openLink()].filter((n) => n !== null);
  const geo = new Geometry();
  // three.js (most of the app's code) loads the first time the 3D tab or the popup opens
  let scene: Scene3D | null = null;
  let figs: Figures | null = null;
  const loadScene = once(async () => (scene = new (await import('./ui/scene3d.ts')).Scene3D(geo)));
  const loadFigs = once(async () => (figs = new (await import('./ui/figures.ts')).Figures(geo)));
  const $ = (id: string) => document.getElementById(id)!;
  let plan: { v: ViewBox; s: number } | null = null;
  let viewSize: [number, number] | null = null;
  let toastTimer = 0;
  let noGl = false;

  /** Draws with three.js once it has loaded; where it can't load, or has no WebGL, says so in the picture's place. */
  const draw3d = async <S>(load: () => Promise<S>, draw: (s: S) => void, hosts: () => HTMLElement[]): Promise<void> => {
    const say = (text: string) => {
      for (const h of hosts()) {
        const p = h.querySelector('.v3none') ?? h.appendChild(document.createElement('p'));
        p.className = 'v3none';
        p.textContent = text;
        h.classList.add('v3off');
      }
    };
    if (noGl) return say(app.t.failT);
    let s: S;
    try {
      s = await load();
    } catch (e) {
      console.error(e);
      return say(app.t.v3Failed);
    }
    try {
      draw(s);
    } catch (e) {
      console.error(e);
      noGl = true;
      say(app.t.failT);
    }
  };

  const render = (): void => {
    const T = app.t;
    document.documentElement.lang = app.lang;
    document.title = `${T.title} · ${T.subtitle}`;
    const focused = document.activeElement;
    morph($('hdr'), header(app, geo));
    const stage = $('stage');
    const sw = stage.clientWidth || 900;
    const sh = stage.clientHeight || 700;
    let html = tabsBar(app);
    plan = null;
    if (app.view.tab === 'plan') {
      const [vw, vh] = viewSize ?? [sw - 40, sh - 170];
      const st = planStage(app, { viewW: vw, viewH: vh });
      plan = { v: st.v, s: st.s };
      html += st.html;
    } else if (app.view.tab === 'print') {
      html += `<div id="viewport"><div id="view">${printList(app, geo)}</div></div>`;
    } else {
      html += `<div id="viewport"><div id="view">${view3dHtml(app, sw - 40)}</div></div>`;
    }
    morph(stage, html);
    morph($('panel'), panel(app, geo));
    // a button that has just switched itself off hands the focus to the one beside it (− and +, Undo and Redo)
    if (focused instanceof HTMLButtonElement && focused.disabled) focused.parentElement?.querySelector<HTMLElement>('button:enabled')?.focus();
    const md = $('modal');
    morph(md, modalHtml(app));
    if (md.hidden === app.view.about) {
      // the popup opens or closes: while it is open, the page behind it is out of reach, and the focus is inside
      md.hidden = !app.view.about;
      $('hdr').inert = $('root').inert = app.view.about;
      document.querySelector<HTMLElement>(app.view.about ? '.mbody' : '[data-act="about"]')?.focus();
    }
    const view = document.getElementById('view');
    if (app.view.tab === '3d') {
      const host = document.getElementById('v3d');
      const height = Math.max(180, sh - 54 - 40 - 34 - 150 - 50 - 24 - 12);
      const mount = (s: Scene3D) => {
        if (!host?.isConnected || !view) return;
        s.mount(host, app, host.clientWidth || sw - 88, height);
        // a frame that scrolls by a few pixels takes a finger's whole swipe from the page: make the picture fit
        const over = view.scrollHeight - view.clientHeight;
        if (over > 0) s.mount(host, app, host.clientWidth, Math.max(180, height - over));
      };
      if (host) void draw3d(loadScene, mount, () => [host]);
    }
    if (app.view.about) void draw3d(loadFigs, (f) => f.drawAll(app), () => [...document.querySelectorAll<HTMLElement>('[data-v3fig]')]);
    // zoom 100 % always means "fit": draw again once #view has its real size
    if (view && app.view.tab === 'plan') {
      const size: [number, number] = [view.clientWidth, view.clientHeight];
      if (!viewSize || viewSize[0] !== size[0] || viewSize[1] !== size[1]) {
        viewSize = size;
        render();
      }
    }
  };

  const toast = (msg: string): void => {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    // the longer messages take longer to read
    toastTimer = window.setTimeout(() => el.classList.remove('show'), Math.min(15_000, Math.max(4500, msg.length * 75)));
  };

  app.onChange(render);
  wire({ app, geo, scene: () => scene, figs: () => (noGl ? null : figs), render, toast, plan: () => plan, version: __APP_VERSION__ });
  render();
  if (notes.length) toast(notes.join(' '));
  window.addEventListener('hashchange', () => void app.followAddress().then((note) => note && toast(note)));
  let rz = 0;
  const again = () => {
    viewSize = null;
    clearTimeout(rz);
    rz = window.setTimeout(render, 120);
  };
  window.addEventListener('resize', again);
  if (window.ResizeObserver) new ResizeObserver(again).observe($('stage'));
  void document.fonts?.ready.then(again);
  // start the geometry worker now, so the engine state is known before the first export (and the CSP is tested early)
  const pc = preset(app, 'postcard_a6');
  if (pc) void geo.build(app.doc.profile, pc.family, []).catch(() => undefined);
}

main().catch((err: unknown) => {
  document.documentElement.dataset['engine'] = 'error';
  console.error(err);
  // never a blank page: say what happened, and offer a way on that loses nothing
  const { title, failed } = LANGS[readLang()];
  const root = document.getElementById('root')!;
  root.innerHTML = `<div class="failed"><h1>${esc(title)}</h1><h2>${esc(failed.title)}</h2><p>${esc(failed.text)}</p><button class="pri">${esc(failed.button)}</button></div>`;
  root.querySelector('button')!.addEventListener('click', () => {
    setAside();
    location.reload();
  });
});
