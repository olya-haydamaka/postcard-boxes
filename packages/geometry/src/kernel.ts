import Module, { type ManifoldToplevel } from 'manifold-3d';

export type Kernel = ManifoldToplevel;
export type Manifold = InstanceType<Kernel['Manifold']>;
export type CrossSection = InstanceType<Kernel['CrossSection']>;

let ready: Promise<Kernel> | undefined;

/**
 * Loads the manifold WASM kernel once. In Node it finds manifold.wasm next to manifold.js; in the browser pass
 * `locateFile` with the bundler's URL of the .wasm (the CSP needs 'wasm-unsafe-eval', nothing else).
 */
export function loadKernel(locateFile?: () => string): Promise<Kernel> {
  ready ??= Module(locateFile ? { locateFile } : undefined).then(
    (m) => {
      m.setup();
      return m;
    },
    (e: unknown) => {
      ready = undefined; // a download that failed may work the next time
      throw e;
    },
  );
  return ready;
}
