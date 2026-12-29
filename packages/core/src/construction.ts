/**
 * Meshing constants: how geometry is built, not what the rules are. The values are the oracle's literals, which lived
 * inline in box.py / accessories.py rather than in rules.py; they are kept unchanged for parity with the reference
 * STLs.
 */
export const CONSTRUCTION = {
  /** Segments per quarter circle of a rounded corner (shapely buffer(r, 8)). */
  arcQuadSegs: 8,
  /** The slit cuts this much past both faces of the skin (box.py:82). */
  slitOvercut: 0.05,
  /** A bump starts this deep inside the skin so it fuses with it (box.py:87). */
  bumpEmbed: 0.3,
  /** Separator tie blocks reach this far into the end wall for a clean union (box.py:136). */
  sepTieEmbed: 0.3,
  /** Width of the separator tie's flat top over the sheet (box.py:136). */
  sepTieFlat: 0.5,
  /** Separator outline simplification before extruding (D17). */
  sepSimplify: 0.01,
  /** Plate sections are simplified with this tolerance (accessories.py:75). */
  plateSimplify: 1e-4,
  /** Screw keep-out extends this much past the slit (accessories.py:107). */
  screwSlitMargin: 0.1,
  /** Points on a teardrop hole's arc (accessories.py:176). */
  teardropPoints: 49,
  /** Sections of a countersink cone (accessories.py:180). */
  countersinkSections: 32,
  /** Countersink cone oversize and offset (accessories.py:179-183). */
  countersinkExtra: 0.3,
} as const;
