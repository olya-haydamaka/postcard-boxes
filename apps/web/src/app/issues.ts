import type { DerivedProject } from '@boxes/commands';
import type { Issue } from '@boxes/core';
import type { Fmt, IssueVars } from '../i18n/dict.ts';
import type { Dict } from '../i18n/index.ts';

const EMPTY: IssueVars = {
  ai: 0,
  bi: 0,
  wa: 0,
  wb: 0,
  i: 0,
  want: '',
  got: '',
  lw: 0,
  ld: 0,
  dw: 0,
  dd: 0,
  bh: 0,
  dh: 0,
  fam: '',
  ph: 0,
  above: 0,
  min: 0,
  n: 0,
  max: 0,
  len: 0,
  sides: [],
  w: 0,
  d: 0,
  h: 0,
  field: '',
  face: '',
};

/** A variant as the issue texts name it: its number (05), or the whole stem when it has none (box_W). */
const variantNo = (stem: string) => /^\d\d/.exec(stem)?.[0] ?? stem.replace(/@\d+$/, '');

/**
 * The engine's issue data as the design's issue texts read it (A9): the texts are copied verbatim, so the app maps
 * the engine's fields (0-based cells, wall ids, mm) to the stand-in's names (1-based boxes, wall lengths).
 */
export function issueVars(i: Issue, d: DerivedProject): IssueVars {
  const data = i.data ?? {};
  const num = (k: string) => Number(data[k] ?? 0);
  const str = (k: string) => String(data[k] ?? '');
  const cells = d.layout.cells;
  const wall = (index: number, face: string) => cells[index]?.rf.shape.faces.find((f) => f.id === face)?.length ?? 0;
  switch (i.code) {
    case 'contact.misaligned':
      return { ...EMPTY, ai: num('a') + 1, bi: num('b') + 1, wa: wall(num('a'), str('faceA')), wb: wall(num('b'), str('faceB')) };
    case 'layout.overlap':
      return { ...EMPTY, ai: num('a') + 1, bi: num('b') + 1 };
    case 'box.variant.fallback':
      return { ...EMPTY, i: num('i') + 1, want: variantNo(str('want')), got: variantNo(str('got')) };
    case 'drawer.overflow':
      return { ...EMPTY, lw: num('w'), ld: num('d'), dw: num('width'), dd: num('depth') };
    case 'drawer.tooLow':
      return { ...EMPTY, bh: num('tallest'), dh: num('height') };
    case 'drawer.payloadTooTall': {
      const rf = d.families.get(str('family'));
      return { ...EMPTY, fam: str('family'), ph: num('top'), above: num('top') - (rf?.shape.size[2] ?? 0), dh: num('height') };
    }
    case 'drawer.tooShallow':
      return { ...EMPTY, dd: num('depth'), min: num('min') };
    case 'drawer.tooManyEnvelopeColumns':
      return { ...EMPTY, n: num('envelopeColumns'), max: num('max') };
    case 'face.set.untested':
      return { ...EMPTY, len: num('length'), sides: str('faces').split(',').filter(Boolean) };
    case 'box.bed.tooLarge':
      return { ...EMPTY, w: num('w'), d: num('d'), h: num('h') };
    case 'box.height.belowMin':
      return { ...EMPTY, h: num('height'), min: num('min') };
    case 'box.height.untested':
      return { ...EMPTY, h: num('height') };
    case 'box.sets.invalid':
      return { ...EMPTY, face: str('face') };
    case 'project.tooManyBoxes':
      return { ...EMPTY, max: num('max') };
    case 'params.invalid':
      return { ...EMPTY, field: str('path') };
    default:
      return EMPTY;
  }
}

/** An issue in the reader's language; the engine's English message where the design has no text for it. */
export function issueText(i: Issue, d: DerivedProject, T: Dict, F: Fmt): string {
  const fn = T.issue[i.code];
  return fn ? fn(issueVars(i, d), F) : i.message;
}
