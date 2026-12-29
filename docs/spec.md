# Design: Postcard boxes v2 («Коробки для листівок»)

> **In this repository.** Below this note is the design's own `README.md`, unchanged. The prototype is
> [`prototype/Postcard Boxes v2.html`](prototype/), with its sources in [`prototype/src/`](prototype/src/). The
> design's `data/` folder and the v1 spec it mentions are not included.
>
> Where [`decisions.md`](decisions.md) amends this design (D49 – D57 and A1 – A17), the decision log wins. The
> prototype's stand-in engine has bugs that the real engine must not copy.

## Overview
A browser-only tool for planning sets of 3D-printable boxes for postcards and envelopes. The boxes lock together on every side. You place boxes on a plan the way you place buildings in a strategy game: a box goes only on free space and snaps to its neighbours. The tool picks each box's lock layout from its neighbours, checks the set, shows it in 3D inside the drawer, and lists the STL files to print.

v2 replaces v1 (`boxes/spec.md`, which had more features than needed). Keep v1 only as a reference for the engine data and the Ukrainian wording.

Title: «Коробки для листівок» · *Postcard boxes*. Subtitle: «Модульна система коробок для листівок» · *Postcard modular box system*.

## About the design files
`Postcard Boxes v2.html` is a **working single-file HTML prototype**, not production code. Rebuild it on the real engine (Vite + vanilla TypeScript, same stack as postcards.haydamaka.com). Copy the look, the copy and the behaviour exactly.

Source (unbundled) in `src/`:
- `pb-data.js`: sample data and pictograms generated from the real engine (`sample-data.json`, `pictograms.json`).
- `pb-engine.js`: v1 stand-in engine. v2 reuses only its presets, side combinations and variant table.
- `pb-draw.js`: plan pictograms, lock cross-section and click-tab diagrams.
- `pb-i18n.js`: v1 strings (uk/en); v2 reuses many of them.
- `pb2-i18n.js`: v2 strings (uk/en). **Copy verbatim.**
- `pb2-engine.js`: **stand-in** placement engine (snap, contacts, variants, trays, normalize). Port the *rules*, replace the code.
- `pb2-3d.js`: SVG 3D view. It is a placeholder for three.js, but its look and its states are final.
- `pb2-about.js`: the «Про систему» popup (story, 3D figures, numbers).
- `pb2-app.js`: state, commands, undo, plan, panel, pointer interactions.
- `pb2.css`: v2 styles on top of `pb.css` (the postcard-fronts tokens).

## Fidelity
High. Colours, type, layout, copy (uk/en) and interactions are final. The 3D view is SVG painter's-algorithm drawing; the real app should use three.js with the engine's meshes and keep the same camera presets, colours and states.

## Design system
Inherited unchanged from postcard-fronts:
- **Colours:** `--bg #efeae2`, `--panel #f8f5f0`, `--line #ddd3c5`, `--ink #2b241d`, `--dark #5b4e3e`, `--taupe #8a7862`, `--terra #b5533a`.
- **Fonts:** Cormorant Garamond for titles and big values; JetBrains Mono 10–12 px for the UI.
- **Shapes:** square corners everywhere and no gradients.

Domain colours, used in drawings only:
- **Walls:** `#B4B2A9` / `#5F5E5A`.
- **Lock parts:** T-rail `#5DCAA5` / `#0F6E56`, T-slot `#F0997B` / `#993C1D`.
- **Interiors:** postcard `#B9D9C8`, envelope `#F3D9A4`, tray `#C9D6EE`.
- Terracotta never appears inside a drawing. Problems are a dashed ink outline plus an ink square marker with a white number.

## Screen
The header sits above two columns:
- **Stage:** fills the width; its tabs are Plan, 3D and Print list.
- **Panel:** 300 px, on the right.
- **Below 980 px:** the panel goes under the stage.
- **Above 980 px:** the body is 100vh and the stage never changes size when panel sections open or close; the panel scrolls on its own.

**Header**, left to right:
1. Title (Cormorant 24) with the italic subtitle (Cormorant 15, taupe) under it.
2. «Про систему / Learn more» (small button).
3. Undo / Redo.
4. «Завантажити ZIP (N)»: disabled when the plan has errors or is empty, with the reason shown as a tooltip.
5. Language select (uk default) and the GitHub mark.

**Panel sections:**
1. **Простір:** Drawer / Free.
   - Drawer has width, depth and usable height, plus «Заповнити»: it auto-fills the drawer, with an envelope-column stepper, and puts trays in the strip left over.
   - Free means unlimited space; the field grows with the set.
2. **Коробки:**
   - **Palette:** postcard A6 (two decks), postcard A6 (one compartment), envelopes 119, envelope adapter 1 unit, and «Лоток довільного розміру» (a dashed square icon). Each tile shows how many of that box are placed.
   - **Selected box:** its lock options, as large previews showing where the locks are. One card is «Авто», then every lock layout that fits the box's needs. Cards for walls too short to lock are greyed out with a dashed border, marked «стінка закоротка». No grams here.
   - **Box type:** a select to change the box's type; for a tray, width and depth fields instead.
   - **Several selected:** counts per type, lock «Авто» / «усі чотири боки» for all of them, and remove all.
3. **Перевірка:** «N коробок · N з’єднань · N дотиків без замка», then the numbered problem list.
4. **Друк:** mass, totals, ZIP and «Відкрити список друку».

**Plan tab:**
- **Drawing:** to scale with north (front) up and a 52.52 + 3.27 mm row grid. Labels «▲ ПЕРЕД (Пн)» and «ЗАД (Пд)», dimensions and a scale bar.
- **Controls:** a legend (Т-рейка, Т-паз, з’єднання, дотик без замка, проблема) and «Очистити».
- **Zoom:** wheel zooms at the cursor, drag on empty space pans, and − / % / + / «Вмістити» sit bottom right.

**3D tab:**
- **Default view:** an orbitable drawer view, angled by default (az −28°, el 32°). Presets: Спереду / Під кутом / Згори; the active one is highlighted.
- **What's drawn:** a floor grid, low see-through back walls only, and the usable height as a dashed lid; its far edges are hidden behind the boxes. Boxes are open, showing the rim, cavity, inner walls and separators. «Показати вміст» shows standing card stacks above the rims; anything above the usable height is hatched.
- **Under the 3D:** a front/side elevation with height tags (boxes 104,2 · contents 149,2 · usable height), and one verdict line:
  - ok: «Шухляда закриється: над найвищим лишається 10,8 мм.»
  - warning: contents stick out above the usable height.
  - error: the boxes themselves are taller than the usable height.

**Print list:** pictogram, file, qty, g each, total g and STL button; totals underneath, then print settings and assembly.

**«Про систему» popup** (Esc or × closes), in this order:
1. Lead paragraph and why the system exists.
2. «Коробка»: an orbitable 3D box.
3. «Як вони з’єднуються»: a box lifted above its neighbour with dashed landing guides, and the joined pair.
4. «Замок зблизька»: the cross-section and click-tab diagrams.
5. «Числа»: the numbers table, the hold strength and the limits.

The 3D figures show the real rail, slot and click-tab profiles; each orbits and zooms and has a ↺ reset. The hold strength reads: «17,6–25,6 Н · Оцінка. Замок не розрахований на те, щоб переносити з’єднані коробки, коли вони повні: піднімайте набір знизу.»

## Placement rules (port these)
- **Placing a box:** arm a tile with a click, or drag from the palette. The ghost box snaps to the unit rows (pitch 55.79 mm) and to neighbours' edges at the gap G = 3.27 mm.
  - On used space or outside the drawer, the ghost turns hatched, the drop is refused, and the label gives the reason.
  - Otherwise the label shows how many joints the box will make.
- **Moving and selecting:** drag a box to move it. Shift-click adds or removes boxes from the selection; Shift-drag selects with a frame; Ctrl/⌘ + A selects all.
  - Dragging a selection moves it as a group.
  - Ctrl, ⌘ or Alt while dragging makes a copy; the copy keeps its lock choices.
  - Delete removes the selection. Esc cancels a drag or clears the selection.
- **Lock layout:** each box's lock layout (00–09, rotated 180° where that fits) is derived from the neighbours it touches. The user can override it per box, for example «all four sides».
  - Unused locks on a box against the drawer wall push the whole plan off that wall by 3.02 mm.
  - A stored choice the box can no longer use is dropped.
- **Changing type:** changing a box's type in place shifts the boxes east and north of it by the size change.
- **Trays:** any size; inner width at least 12 mm.
  - **Dropping:** a tray dropped into a gap fills it, at the side (between columns or to the wall) or at the front (taking the width of the column under it).
  - **Resizing:** a selected tray has four edge handles. They snap to the edges of the boxes in the rows in front of and behind it («по краю коробки»), to obstacles and walls («впритул») and to rows («по ряду»).
    - The tray you resize keeps its size. Other trays against the east wall re-fit to the wall.
  - **Locking:** trays are made to measure. On every face that meets another box, the tray gets a lock set exactly opposite that box's set. A tray can span two boxes and lock to both.
    - Walls shorter than 45.24 mm have no lock.
    - Partial contact is «loose», not an error.
- **Errors:** overlap, misaligned locks between standard boxes, and out of the drawer. They block ZIP export only; editing always works.
- **Storage:** everything is undoable, and the project autosaves to localStorage `haydamaka-boxes-v2`; the language is stored in `haydamaka-boxes-lang`.

## Not in the agent tool list yet
These need engine or tool support:
- free placement with x/y
- per-box lock override
- tray width × depth and per-neighbour lock sets
- per-file STL export
- copy and group move (these can be `layout.set`)

## Open questions
- Tray STL naming when two same-size trays have different lock sets (proposal: suffix with a short hash of the set positions).
- A `layout.columns.ragged` warning is no longer needed in v2 (free placement). Confirm.
- 3D tab: show lock detail when zoomed in (currently only in the popup)?
