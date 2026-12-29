import { loadProject, ProjectError, type Environment, type Project } from './project.ts';

// Web platform APIs, present in browsers and in Node 22+. Declared here, in module scope, because the engine
// packages compile without DOM or Node types.
declare const CompressionStream: new (format: 'deflate-raw') => object;
declare const DecompressionStream: new (format: 'deflate-raw') => object;
declare const Blob: new (parts: readonly (string | Uint8Array)[]) => { stream(): { pipeThrough(t: object): unknown } };
declare const Response: new (body: unknown) => { arrayBuffer(): Promise<ArrayBuffer>; text(): Promise<string> };
declare function btoa(s: string): string;
declare function atob(s: string): string;

/** The public app (D48). */
export const APP_URL = 'https://postcard-boxes.haydamaka.com/';

/**
 * A link that opens the project in the app: `#p=` and the document as raw-deflated, base64url JSON. Everything is
 * in the fragment, so it never reaches a server. This is how an agent hands its result to the person in v1 (D53),
 * and what the app's «Скопіювати посилання» copies.
 */
export async function projectLink(doc: Project, base = APP_URL): Promise<string> {
  const packed = new Uint8Array(await new Response(new Blob([JSON.stringify(doc)]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
  let bin = '';
  for (const b of packed) bin += String.fromCharCode(b);
  return `${base}#p=${btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
}

/** The document in a link, as it was packed: `loadProject` (or the `project.load` command) still has to check it. */
export async function readLink(link: string): Promise<unknown> {
  const m = /#p=([A-Za-z0-9_-]+)/.exec(link);
  if (!m) throw new ProjectError('the link holds no project');
  try {
    const b64 = m[1]!.replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(b64 + '==='.slice((b64.length + 3) % 4)), (c) => c.charCodeAt(0));
    return JSON.parse(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text()) as unknown;
  } catch {
    throw new ProjectError('the link is damaged');
  }
}

/** The project in a link made by `projectLink` (older document versions are converted). */
export async function projectFromLink(link: string, env: Environment): Promise<Project> {
  return loadProject(await readLink(link), env);
}
