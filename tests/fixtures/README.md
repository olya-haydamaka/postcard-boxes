# Test fixtures

What the engine is compared with. Everything here comes from the oracle: boxkit 0.6.0, the Python program that
generated the printed boxes (D18 in [`docs/decisions.md`](../../docs/decisions.md)). The files are its output,
verbatim. A path mentioned inside them points into boxkit's own documents, which are not part of this repository.

They are frozen: never edit them by hand, and never re-record them to make a test pass. A deliberate change of
geometry gets a decision in `docs/decisions.md`, a changelog entry and a test, and leaves these files alone.

## `oracle/`

The oracle's numbers, in full precision.

| File | Holds | Read by |
|---|---|---|
| `derived.json` | the derived rules (wall, G, flap top, minimum connector wall…), the presets and the inputs it rejects | `tests/oracle/rules.test.ts`, `tests/commands.test.ts` |
| `polygons.json` | the 2D outlines it builds: rounded rectangles, rail, slot, click flap, slit, separator | `tests/oracle/rules.test.ts` |
| `variants.json` | the variant for each set of sides that needs connectors | `tests/oracle/layouts.test.ts` |
| `layouts.json` | reference layouts with their print lists and mesh checks, and layouts it rejects | `tests/oracle/layouts.test.ts`, `tests/parity/layout-check.test.ts` |
| `drawer.json` | drawer fits (518 × 455 with one, three and four envelope columns; 518 × 400) and their options | `tests/oracle/drawer.test.ts`, `tests/parity/layout-check.test.ts` |
| `loads.json` | the lift advisor's cases | `tests/oracle/loads.test.ts` |
| `parameters.json` | its rules, derived values, presets, accessories and drawer parameters | `tests/parity/accessories.test.ts` |
| `reference_metrics.json` | volume, mass and extents of each STL in `stl/` | `tests/pictogram.test.ts`, `e2e/kernel.spec.ts` |
| `drawer_518x455-bom.csv` | its print list for the 518 × 455 drawer | `tests/commands.test.ts`, `e2e/app.spec.ts` |

## `stl/`

The 57 STLs it generated. The engine must reproduce every one (`tests/parity`): the printed boxes within 2 mm³ of
symmetric difference; the others within 0.1 % of symmetric difference, 0.05 % of volume and 0.01 mm of bounds.
`tests/parity/baseline.json` records each box's difference, and no case may get worse.

| Folder | Parts | Evidence |
|---|---|---|
| `v4_solid_separator/` | the postcard box with the solid separator, 10 variants | printed (P6) |
| `v4_envelope/` | the envelope box, 10 variants | printed (P6) |
| `v4_additions/postcard_open_no_separator/` | the postcard box without a separator, 10 variants | software only |
| `v4_additions/postcard_triple_2_separators/` | the postcard box with two separators, 10 variants | software only |
| `v4_additions/envelope_adapter_1u/` | the one-unit envelope adapter, 10 variants | software only |
| `v4_additions/utility_tray_29_2u/` | the 29 mm tray of the 518 × 455 drawer, 3 variants | software only |
| `v4_additions/accessories/` | the wall plates and carry yokes | software only |
