# 001 — First version

**Date:** 2026-12-29
**Version:** 26.12.0

## What changed

Postcard boxes («Коробки для листівок»): a browser tool, and an MCP server, for planning sets of 3D-printable boxes
for postcards and envelopes that lock together on every side, and for exporting their print files.

- **The engine** (`packages/`), with no DOM in its core:
  - `core`: the system profile and its derived rules, faces and connector sets, and the lock, built in one place
    from faces. Also a plain-data geometry IR, families and the central invariants, variants from symmetry, one
    contact graph, placement on a plan, the print list and the lift advisor.
  - `kinds`: the Creality K1 / 0.4 mm / PETG / firm-flap profile, the part kinds `box` (trays made to measure
    included) and `plate` (wall plate, carry yoke), the separator feature, the presets and the drawer planner.
  - `geometry`: the manifold-3d kernel, in Node and in a browser worker: STL, metrics, print hygiene, and the mesh
    check of a layout.
  - `commands`: the project document (placed boxes, in a drawer or free space), the command and query catalogue with
    its JSON Schemas, and the `Session`: a history that records who made each step, undo and redo, transactions and
    dry runs. Also SVG views, the export (STLs, a README with the print list, `plan.svg`, `bom.csv`,
    `project.json`) and share links (`#p=`, the project compressed in the URL fragment).
  - `mcp`: a stdio MCP server whose tools are generated from the catalogue, with headless export and `project_link`.
- **The app** (`apps/web`) is design v2 ([`docs/spec.md`](../docs/spec.md), [`docs/prototype/`](../docs/prototype/))
  on the engine:
  - **Header:** Undo and Redo, whose tooltips name the step; the ZIP button, with the reason when it is disabled;
    the language; the GitHub link.
  - **Plan:** the drawer or free space to scale, every box drawn as printed, the rows, numbered problem markers,
    zoom and pan.
  - **Placing:** a ghost shows the locks a box would get and the joints it would make, or why it can't go there.
  - **Editing:** move, copy, select, remove. Trays fill the gap they are dropped in, and their edges resize them.
  - **Panel:** Space, Boxes (with the lock cards), Check and Print.
  - **Opening a plan:** a share link opens over the reader's own plan, which stays saved until something changes, and
    Undo brings it back. `project.json` opens from the print list (D55).
  - **When something fails** (a damaged link, a file that doesn't load, no WebGL, no JavaScript) the app says so and
    keeps the plan. A size out of range names its limits.
  - **On a phone** a swipe scrolls the page from anywhere, the plan and the 3D view too. A tap chooses a box and another
    places it; on the plan, only a box chosen first moves under the finger. The hints don't mention keys.
  - **By keyboard** the focus stays where it was, and the popup holds it until it closes.
  - **Also:** the 3D view (three.js, loaded when the tab opens), the print list, «Про систему» and autosave, in
    Ukrainian and English, the ZIP's README included.
- **Tests:**
  - parity with the 57 STLs and the numbers of the oracle, boxkit 0.6.0 ([`tests/fixtures`](../tests/fixtures/README.md));
  - the invariants for every plugin;
  - commands, placement, the copy (every string of the prototype), the page's head and the MCP server;
  - Playwright against the production build under the real CSP, in Chromium, WebKit and Firefox.
- **Tooling:**
  - `scripts/run-local.sh` and `scripts/run-local.ps1`: the dev server on 5173, or the production build on 8789,
    with `--lan` and `--port`. They run `npm ci` only when the lockfile's dependencies change;
  - CI runs the checks and the end-to-end tests, and deploys that same build when a commit on `main` says
    `[deploy]`;
  - `npm run screenshots` takes the README's three pictures (`docs/screenshots`) and the link preview (`og.png`)
    from the production build, so a change the pictures show can refresh them;
  - the build writes `licenses.txt`, the licences of every package the site ships;
  - `wrangler.jsonc` describes the site, `postcard-boxes.haydamaka.com`.
- [`docs/decisions.md`](../docs/decisions.md): the rules, and the reasons behind them.

## Why

- **The boxes:** they lock together on every side, are sized from what they store, and print without supports.
  The tool plans a drawer full of them and prints exactly the parts that set needs: the print list comes from the
  final layout (D36).
- **The agent:** it can do everything the app does, because the app and the MCP server are two clients of one
  command catalogue (D37).
- **The browser:** the geometry runs in the browser, so nothing leaves the computer, as in postcard-fronts. It is
  also the only place the plan is kept, so opening a link, a file or an old plan never overwrites it unasked.

## Details

- **Where the engine departs from the oracle**, each with a test:
  - D16, the lock keep-out, follows the rule the oracle enforced, not its wording;
  - D32 corrects the derivation of the 45.24 mm minimum connector wall;
  - D41 – D46: loose contacts carry no load; misaligned walls, mixed-width columns and flaps at different heights
    are flagged; heights and connector sets that were never printed get a warning;
  - D57: the drawer fill takes a drawer one row deep.
- **Where the app departs from the design prototype:** A1 – A17 in `docs/decisions.md`.
- **The page is patched, not rebuilt** (`apps/web/src/ui/morph.ts`): it is still made from strings, but an element
  that didn't change stays. A number half typed, the focus, an open list and a click in progress survive a redraw.
- **Stored in the browser:** `haydamaka-boxes-v2` (the plan), `haydamaka-boxes-lang`, and
  `haydamaka-boxes-v2-unread` (a saved plan this version couldn't open).
- **A plan holds at most 1000 boxes** (D56).
- **The CSP** is postcard-fronts' policy plus `'wasm-unsafe-eval'`, for the geometry kernel. Nothing sets an inline
  style attribute: sizes go through the CSSOM.
- **Fonts** are self-hosted from Fontsource 5.3.0 (Cormorant Garamond, JetBrains Mono).
- **Test hooks**, harmless in the product:
  - `html[data-engine]` is `ready` once the kernel runs;
  - print-list rows carry `data-file` and `data-volume`;
  - the plan carries `data-y1`.
- **Only one printer profile ships.** Another printer or material is one `SystemProfile` away, but untested.
- **In the engine for agents, not in the app:** the wall plate, carry yoke and lift advisor (D38), custom box types
  and the two-separator box (D49).

## Verification

- `npm run check`: lint, typecheck and 271 tests, the parity of all 57 STLs among them.
- `npm audit`: no known vulnerabilities.
- `npm run e2e`: 36 Playwright tests against the production build under `wrangler dev`, with the real CSP; a console
  error fails a test unless the failure is its subject. Chromium runs them all, WebKit and Firefox the smoke tests:
  - the kernel in the worker: the printed postcard box is within 2 mm³ of its STL, and without `'wasm-unsafe-eval'`
    the kernel is refused;
  - placing, undo and redo, the lock cards, a tray filling a strip, and the 518 × 455 drawer fill: 32 boxes, 56
    joints, 3 loose contacts, no problems;
  - the files: the ZIP (its `bom.csv` equals the oracle's), one STL, `project.json`, and a share link that opens the
    same plan;
  - links and files, good and bad, over a saved plan (`e2e/links.spec.ts`); what the app says when the worker, the
    kernel, the 3D view, WebGL or JavaScript is missing (`e2e/failures.spec.ts`);
  - typing, the keyboard focus, and the steps on an emulated phone.
- The run scripts in both modes, with the browser tests against each.
- By hand on a real phone: the plan and scrolling from it.
- **Not checked:** a screen reader.

## Open

- 3MF export, next to STL.
- The live tab, where a person and an agent work on one plan (D53).
