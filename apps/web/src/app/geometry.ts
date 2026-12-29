import type { Family } from '@boxes/core';
import type { BuildRequest, BuildResponse, BuildResult } from '../geometry-protocol.ts';

/** What a build is for: measurements only, or also the STL (downloads) or the mesh (the 3D view). */
export interface Want {
  readonly stl?: boolean;
  readonly mesh?: boolean;
}

/**
 * The page's side of the geometry worker: one build per family, parameters and lock sides, kept for the session.
 * `document.documentElement.dataset.engine` says whether the kernel runs ("ready") or was refused ("error"), so the
 * tests can check the CSP without looking at pixels.
 */
export class Geometry {
  #worker: Worker | undefined;
  #next = 1;
  #pending = new Map<number, { resolve: (r: BuildResult) => void; reject: (e: Error) => void }>();
  #cache = new Map<string, Promise<BuildResult>>();

  #ensure(): Worker {
    if (this.#worker) return this.#worker;
    const w = new Worker(new URL('../geometry.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<BuildResponse>) => {
      const p = this.#pending.get(e.data.id);
      if (!p) return;
      this.#pending.delete(e.data.id);
      if (e.data.ok) {
        document.documentElement.dataset['engine'] = 'ready';
        p.resolve(e.data);
      } else {
        document.documentElement.dataset['engine'] = 'error';
        p.reject(new Error(e.data.error));
      }
    };
    // its script did not load, or it crashed: the next build starts a new worker
    w.onerror = (e) => {
      document.documentElement.dataset['engine'] = 'error';
      w.terminate();
      if (this.#worker === w) this.#worker = undefined;
      for (const p of this.#pending.values()) p.reject(new Error(e.message || 'the geometry worker failed'));
      this.#pending.clear();
    };
    this.#worker = w;
    return w;
  }

  static key(profile: string, family: Family, sides: readonly string[], want: Want = {}): string {
    return `${profile}|${family.id}|${JSON.stringify(family.params)}|${[...sides].sort().join('')}|${want.stl ? 's' : ''}${want.mesh ? 'm' : ''}`;
  }

  build(profile: string, family: Family, sides: readonly string[], want: Want = {}): Promise<BuildResult> {
    const key = Geometry.key(profile, family, sides, want);
    let p = this.#cache.get(key);
    if (!p) {
      const id = this.#next++;
      p = new Promise<BuildResult>((resolve, reject) => {
        this.#pending.set(id, { resolve, reject });
        const req: BuildRequest = { id, profile, family, sides, ...want };
        this.#ensure().postMessage(req);
      });
      p.catch(() => this.#cache.delete(key));
      this.#cache.set(key, p);
    }
    return p;
  }

  /** A measured build already finished (no waiting): the print list shows masses as they arrive. */
  peek(profile: string, family: Family, sides: readonly string[]): BuildResult | undefined {
    return this.#done.get(Geometry.key(profile, family, sides));
  }

  #done = new Map<string, BuildResult>();

  /** Measure (volume) and remember the result for `peek`; `then` runs when it arrives. */
  measure(profile: string, family: Family, sides: readonly string[], then: () => void): void {
    const key = Geometry.key(profile, family, sides);
    if (this.#done.has(key)) return;
    void this.build(profile, family, sides).then((r) => {
      if (!this.#done.has(key)) {
        this.#done.set(key, r);
        then();
      }
    }, () => undefined);
  }
}
