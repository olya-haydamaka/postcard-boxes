import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defaultEnvironment, renderLayoutSvg, renderVariantSvg, Session, variantShapes } from '@boxes/commands';
import { context, resolveFamily } from '@boxes/core';
import { describe, expect, it } from 'vitest';

/** Pictograms and the detailed top view are drawn from the faces (no kernel); they must match the printed parts. */
const REF = JSON.parse(readFileSync(resolve(import.meta.dirname, 'fixtures/oracle/reference_metrics.json'), 'utf8')) as Record<string, { extents: number[] }>;

function family(id: string) {
  const env = defaultEnvironment();
  const profile = [...env.profiles.values()][0]!;
  const ctx = context(profile);
  return { rf: resolveFamily(env.registry, env.presets(profile).find((f) => f.id === id)!, ctx), ctx };
}

describe('variant pictograms', () => {
  it('the printed postcard 09_interior: outline and connectors match the printed STL', () => {
    const { rf, ctx } = family('postcard_a6');
    const s = variantShapes(rf, ['N', 'E', 'S', 'W'], ctx);
    const ext = REF['models/v4_solid_separator/postcard_box_v4_solid_09_interior.stl']!.extents;
    expect(s.max[0] - s.min[0]).toBeCloseTo(ext[0]!, 2);
    expect(s.max[1] - s.min[1]).toBeCloseTo(ext[1]!, 2);
    expect([s.rails.length, s.slots.length, s.separators.length]).toEqual([8, 16, 1]); // stem + head, 2 legs + 2 lips
    const svg = renderVariantSvg(rf, ['N', 'E', 'S', 'W'], ctx, { title: '09_interior' });
    expect(svg).toMatch(/^<svg [^>]*viewBox="0 0 122\.56 61\.56">/);
    for (const cls of ['rail', 'slot', 'wall', 'separator']) expect(svg).toContain(`class="${cls}"`);
  });

  it('compound walls draw one set per unit; plain sides draw none', () => {
    const env = family('envelope_119');
    expect(variantShapes(env.rf, ['N', 'E', 'S', 'W'], env.ctx).rails).toHaveLength(12); // N, S: 1 set; E, W: 2 sets
    const single = variantShapes(env.rf, [], env.ctx);
    expect([single.rails.length, single.slots.length]).toEqual([0, 0]);
    const ext = REF['models/v4_envelope/postcard_box_v4_solid_env_00_single.stl']!.extents;
    expect(single.max[0] - single.min[0]).toBeCloseTo(ext[0]!, 2);
    expect(single.max[1] - single.min[1]).toBeCloseTo(ext[1]!, 2);
  });
});

describe('the detailed top view', () => {
  it('draws all 32 boxes of the 518 × 455 drawer, to scale, nothing sticking out of the outline', () => {
    const s = new Session();
    s.dispatch({ name: 'drawer.fit', args: { width: 518, depth: 455 }, actor: { kind: 'human', name: 't' } });
    const svg = renderLayoutSvg(s.derived, { pad: 8 });
    expect(svg.match(/<g class="cell"/g)).toHaveLength(32);
    expect(svg).toMatch(/viewBox="0 0 529\.48 459\.05"/); // 513.48 × 443.05 + 2 × 8
    expect(svg).not.toContain('class="problem"');
  });
});
