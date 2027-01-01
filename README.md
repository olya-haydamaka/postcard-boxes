# Postcard boxes

**Коробки для листівок** · Postcard modular box system (Модульна система коробок для листівок)

Live at **[postcard-boxes.haydamaka.com](https://postcard-boxes.haydamaka.com/)**.

A browser tool for planning sets of **3D-printed boxes for postcards and envelopes that lock together on every
side**. Each wall that meets a neighbour carries a T-rail, a T-slot and a click flap cut into the wall: two boxes
slide together and snap. Every part prints upright, without supports.

Place boxes on a plan of your drawer, or in free space. The tool chooses each box's locks from its neighbours,
checks the set, shows it in 3D and gives you the print files: one STL per part, a print list and the project. An
agent can do all of it over MCP.

![The plan: a 518 × 455 mm drawer filled with four envelope boxes, 24 postcard boxes and a column of trays, the locks
drawn green and coral where boxes meet. On the right, the drawer's size and the boxes to place.](docs/screenshots/plan.png)

Nothing leaves your computer. There is no backend and no account: the geometry is built in the browser tab. The page
loads no third-party resources and ships with a strict Content-Security-Policy. Your plan is kept in the browser's
storage on this computer.

It runs in the current Chrome, Edge, Firefox and Safari. The 3D view needs WebGL; the rest works without it. A phone
is enough to look at a plan or change it, though a mouse and a large screen are more comfortable.

## The boxes

| Box | Holds | Outer size, mm |
|---|---|---|
| Postcard A6 · two decks | A6 postcards standing on the short side, 45 mm visible; a separator down the middle | 113.52 × 52.52 × 104.2 |
| Postcard A6 · one compartment | the same, without the separator | 113.52 × 52.52 × 104.2 |
| Envelope 119 mm | envelopes up to 119 mm wide; two postcard boxes deep | 128.32 × 108.31 × 104.2 |
| Envelope adapter · one unit | the envelope box's width, one postcard box deep, for an odd number of rows | 128.32 × 52.52 × 104.2 |
| Tray, any size | what else goes in the drawer: a tray fills a gap, at least 15 mm wide inside, up to the print bed | made to measure |

Boxes stand in rows of 52.52 mm with a 3.27 mm gap. A lock that no neighbour uses sticks out 3.02 mm.

![How two boxes join: one box is lowered straight down along its neighbour's rail, and clicks into place. The rails,
slots and click flaps are on the outside of the walls.](docs/screenshots/joining.png)

### What is tested, and how far

| Thing | Evidence |
|---|---|
| The T-lock, the click flap (firm), the postcard box with its solid separator, the envelope box | **printed and tested**: they print clean, connect and hold. The separator keeps two full decks; the envelope box clicks onto postcard boxes on both sides |
| The one-compartment box, the envelope adapter, trays | built and checked in software, **not printed yet** |
| Click hold, 18 – 26 N per joint | a finite-element **estimate**, never measured |

Every part carries its evidence in the code, and every agent result repeats it. The tested printer is a Creality K1
with a 0.4 mm nozzle and PETG; with another nozzle or plastic the locks may not click.

## Using it

1. **Space.** A drawer (its inner width and depth, and optionally the usable height above its floor) or free space.
   **Fill automatically** fills the drawer with the densest set, with as many envelope columns as you ask for, and
   puts a tray in the strip that is left.
2. **Place boxes.** Drag a box from the panel onto the plan, or click it and place it with clicks. Boxes snap to the
   rows and to their neighbours. Before you drop, the plan shows the locks the box would get and the joints it would
   make, or why it can't go there (*Occupied*, *Outside the drawer*, *Not enough room for a tray*).
3. **Edit.** Drag to move; hold Ctrl (⌘ or Alt) to copy. Shift-click or Shift-drag a frame selects several, Ctrl+A
   selects all, Delete removes. Ctrl+Z undoes anything. A tray dropped into a gap fills it; the handles on its edges
   resize it and catch on neighbours, walls and rows.
4. **Locks.** A selected box shows its type and lock layouts. *Auto* takes the locks its neighbours need; another
   layout keeps a lock for a neighbour that comes later.
5. **Check.** The badge counts boxes, joints and loose contacts. Problems are numbered on the plan; only errors stop
   the download.
6. **3D.** The set in the drawer with the real parts, the cards standing in them, and whether the drawer still
   closes.
7. **Print list.** One row per file, with its count and grams. Download one STL, the whole set as
   a 3MF, or the ZIP; copy a share link that carries the whole project, save `project.json`, or open one.

Opening a link never costs you your own plan: Undo brings it back, and nothing is saved until you change something.

![The 3D tab: the set in the drawer at an angle, with the postcards standing in the boxes, and a front view: the
drawer closes with 10.8 mm to spare above the cards.](docs/screenshots/3d.png)

The interface is Ukrainian by default, and English. **Про систему** explains the boxes, the lock and its numbers.

### The print files

**The 3MF** is the quickest way into a slicer: one file with every part, and as many copies of it as the set needs.
Arrange them on the plates and choose your own printer and settings; the file carries none.

**The ZIP** holds one STL per part (`postcard_a6_07_edge_EWN.stl`: the type and its lock layout), and with them:
- `README.txt`: the print list, the settings and the assembly notes, in your language. The list says how many of each
  file to print, and which boxes stand in the set turned 180°;
- `plan.svg`: the plan, with each box's name and the number of its file, to see what goes where;
- `bom.csv`: the print list as a table;
- `project.json`: the project, to open again.

- **Print** upright on the floor, as exported, with no supports: 3 walls of 0.42 mm lines, 0 % infill, 6 bottom
  layers of 0.2 mm.
- **Assemble** by lowering a box straight down along its neighbour's rails; the click comes in the last 2 – 3 mm.
  Build from a corner, so each new box meets at most two neighbours.
- **Carry** loaded sets larger than about 2 × 2 from below: the click is not made to hold them.

## Connect an agent

The MCP server offers every command and query of the app as a tool, with the same schemas the app's forms use:

```bash
claude mcp add postcard-boxes -- node /path/to/postcard-boxes/packages/mcp/src/bin.ts     # Node 22.19+ or 24
```

It runs from the repository's `node_modules`: install them first (`npm ci`, or one run of the script below).

Then ask, for example, *"cover my 518 × 455 mm drawer with one envelope column and export the print files to
~/boxes"*. Every result carries the evidence level; only `printed` parts were tested. The tools include:

| Tool | What it does |
|---|---|
| `catalog_list` | the presets, profiles and part kinds |
| `drawer_fit`, `drawer_set`, `space_set` | fill a drawer (width × depth, optionally its usable height) with the densest set, change the drawer, or plan in free space |
| `box_place`, `box_move`, `box_copy`, `box_remove` | place boxes and trays the way the app does (snapped to rows and neighbours), move, copy, remove them |
| `box_lock`, `box_retype`, `tray_resize` | choose where a box carries locks, change its type, size a tray |
| `family_create` | a custom box from what it stores (not in the app's palette) |
| `layout_get`, `bom_get`, `plan_render` | the layout, the print list and an SVG top view |
| `rules_get` | the rules and derived values |
| `history_undo` | undo the agent's own last step |
| `export_files` | the STLs (all, or some), the same parts as one 3MF, a README with the print list, the plan as a drawing, `bom.csv` and `project.json` |
| `project_link` | a link that opens the project in the app, for the person to check, change and print |

The agent works headless and hands its result over as a link. The project's history records which steps were the
agent's.

## Develop

Requires Node 22.19+ (the MCP server runs its TypeScript sources directly).

The quickest way to run the app is one script, which checks Node, installs the dependencies when they are missing
or out of date, and starts the site:

```bash
bash scripts/run-local.sh              # dev server with hot reload, http://127.0.0.1:5173
bash scripts/run-local.sh prod         # production build with its real headers (CSP), http://127.0.0.1:8789
bash scripts/run-local.sh --lan        # also open it from a phone or another computer on the network
```

On Windows, `.\scripts\run-local.ps1` takes the same options (`prod`, `-Lan`, `-Port 3000`). If scripts are
blocked, run `powershell -ExecutionPolicy Bypass -File scripts\run-local.ps1`. Or use npm directly:

```bash
npm ci
npm run dev              # the app with Vite, http://127.0.0.1:5173
npm run check            # lint + typecheck (each package without DOM/Node types) + all tests
npm run e2e              # production build + Playwright against `wrangler dev` (Chromium; WebKit and Firefox smoke)
npm run screenshots      # this README's pictures and the link preview, from the production build
npm run mcp              # the MCP server on stdio
npm run build            # apps/web/dist
```

- **Unit, contract and parity tests** (Vitest):
  - **Parity:** the engine reproduces the 57 STLs and the numbers of the oracle, boxkit 0.6.0, the Python program
    that generated the printed boxes. The printed boxes match within 2 mm³ ([`tests/fixtures`](tests/fixtures/README.md)).
  - **Contracts:** every registered plugin passes the central invariants (`tests/contracts.test.ts`).
  - **The design:** every UI string matches the design prototype in [`docs/prototype/`](docs/prototype/), apart
    from the amendments listed in the test, and each of its undoable steps is an engine command.
- **End-to-end tests** (Playwright) run against the production build with its real headers, so a CSP violation or
  any console error fails them. `E2E_BASE_URL=http://127.0.0.1:5173 npx playwright test --project=chromium` runs
  them against the dev server. On Linux, Firefox needs a screen for WebGL: without one, use
  `xvfb-run -a npm run e2e`.
- `PARITY_BASELINE=write npx vitest run tests/parity/boxes.test.ts` re-records the parity ratchet, only for a
  deliberate change.
- **Changelog:** every commit adds an entry to [`changelog/`](changelog/README.md), saying what changed and why.

### Layout

```
packages/core/      pure domain model: profile, faces, connector sets, the lock, geometry IR, families, variants,
                    contacts, placement, layouts, BOM, loads (no DOM, no Node, no WASM)
packages/kinds/     built-in plugins: profile k1-0.4-petg-firm, kinds box and plate, feature separators, presets,
                    drawer planner, wall plate and carry yoke families
packages/geometry/  the manifold-3d kernel: evaluates the IR, STL, metrics, print hygiene, mesh check of a layout
packages/commands/  the command and query layer the app and agents share: project document, catalogue (JSON
                    Schemas), Session (history with actors, undo/redo, transactions, dry runs), SVG views, export
packages/mcp/       the stdio MCP server (tools generated from the catalogue), headless export
apps/web/           the browser app (Vite): plan, 3D (three.js, loaded when the tab opens), print list, «Про систему»;
                    geometry in a Web Worker; public/_headers holds the CSP
tests/              parity, oracle, contract, command, placement, copy and MCP tests; fixtures/ the oracle's output
e2e/                Playwright against the production build under wrangler dev; screenshots.ts takes the README's
                    pictures and the link preview's
docs/               decisions.md (why the boxes are the way they are); spec.md and prototype/ (the design);
                    screenshots/ (the README's pictures)
changelog/          one entry per commit
```

## How the system is extended

The lock is never written twice. A part kind declares **faces** (a frame, a length, connector sets); the rail,
slot, click flap, slit and bumps of every set come from `packages/core/src/connectors.ts`, so any new kind mates
with every existing one exactly as the printed boxes do. To add something, write one folder in `packages/kinds`
and one line in its `index.ts`:

| To add | You write | You get for free |
|---|---|---|
| a payload preset (A7 cards, 10 × 15 photos…) | a `Family`: payload size, visible height, free width, depth units, features | dimensions, variants, layouts, BOM |
| a part kind (filler, lid…) | `definePartKind`: params schema, `shape()` → faces, `body()` → geometry IR, `validate()`, allowed turns | connectors, variants, contacts, mesh checks, export gate |
| an interior feature (divider, label tab…) | `defineFeature`: params, `build()`, `occupancy()`, `validate()`, allowed turns | the keep-out check against the lock |
| a planner (wall row, shelf…) | a function from parameters to columns of families, placed as boxes | variants and the print list from the final layout |
| a printer / material profile | a `SystemProfile` with its evidence | every derived rule; one profile per set, never mixed |

Central invariants (no plugin can opt out; `tests/contracts.test.ts` runs them over every registered plugin): the
mating law, one profile per set, the lock keep-out, the minimum connector wall (45.24 mm), print hygiene. The rules
and the reasons behind them are in [`docs/decisions.md`](docs/decisions.md).

## Deploy

The site is a static build: `npm run build` writes it to `apps/web/dist`, and it works at any path. The host must send
the security and cache headers listed in [`apps/web/public/_headers`](apps/web/public/_headers).

[CI](.github/workflows/ci.yml) runs the checks and the end-to-end tests on every push and pull request. It deploys
the tested build only from `main`, when the pushed head commit's message contains `[deploy]`, or from the
"Run workflow" button.

## Credits

- The geometry kernel: [manifold-3d](https://github.com/elalish/manifold) (Apache-2.0).
- The 3D view: [three.js](https://threejs.org) (MIT).
- Schemas: [TypeBox](https://github.com/sinclairzx81/typebox) (MIT). The agent connection:
  [MCP TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk) (MIT).
- Fonts: Cormorant Garamond and JetBrains Mono (SIL Open Font License), via [Fontsource](https://fontsource.org).
- The GitHub mark: [Octicons](https://github.com/primer/octicons) (MIT).
- The design system comes from [postcard-fronts](https://github.com/olya-haydamaka/postcard-fronts).

The site ships the licences of the packages in it as `licenses.txt`.

## License

[MIT](LICENSE). The fonts keep their own licence.
