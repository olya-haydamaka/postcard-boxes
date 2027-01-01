# Design decisions

Why the boxes and the tool are the way they are. The code, its comments and the tests cite these IDs. Every part
also carries the evidence tags listed at the end, and an agent gets them with every result.

- **Status:**
  - *Frozen*: part of the rules. Changing it means a new rules version.
  - *Current*: the default, which may change after a test.
  - *Rejected*: tried and dropped.
- **Evidence:**
  - **P**: printed and judged;
  - **S**: simulation, calculation or a test in this repository;
  - **O**: a choice about what the boxes are for.
- **The oracle** is boxkit 0.6.0, the Python program that generated the printed boxes. This engine is held to it.
  Its STLs and its numbers are in [`tests/fixtures`](../tests/fixtures/README.md). Where this file departs from the
  oracle, the row says *Deviation*, and each deviation has a test.

## The boxes

| ID | Decision | Status | Evidence | Why |
|---|---|---|---|---|
| D01 | Postcards stand on the **short side** with **45 mm visible**: the wall is 148 − 45 + 1.2 = **104.2 mm** tall | Frozen (A6) | O | The brief for A6 postcards |
| D02 | Inner depth **50 mm** (outer 52.52 mm) | Frozen | O | The smaller of the two depths considered (50 or 70 mm): the least material. With a separator it holds two decks (D11) |
| D03 | Printed upright **without supports**: walls 3 × 0.42 = **1.26 mm**, floor **1.2 mm** (6 × 0.2), corner radius 3 mm, no infill | Frozen | P | Multiples of the line width and the layer height; every overhang ≤ 45° |
| D10 | Inner width **111 mm**: the card's 105 mm plus 6 mm (5.71 %) | Current | P (P4) | A whole deck drops in aligned. Only the north and south walls get longer |
| D11 | A **centre separator** parallel to the long walls at mid-depth: 0.84 mm (2 loops), full height. The sheet ends 2.0 mm short of the end walls. Above z = 34 a tie with a 45° underside bridges that gap and meets the wall at z = 36 | Current | O + S | It never touches the lock (D16). The compartments are 24.58 mm |
| D11a | A perforated diamond-lattice separator | Rejected | P (P5) | The small ribs printed rough |
| D11b | The separator is a **solid** 0.84 mm sheet (≈ 12 g) | Printed, accepted | P (P6, E1) | It prints clean and holds two full decks flat |
| D12 | **Envelope box:** inner width 119 × (1 + 6/105) = **125.8 mm**, height 104.2 mm, no separator | Printed, accepted | P (P6) | The same relative free space as the postcards |
| D13 | The envelope box is **two postcard units** deep: 2 × 52.52 + 3.27 = **108.31 mm**. Its east and west walls carry **two connector sets** (offsets 0 and 55.79 mm, 52.52 mm each); its north and south walls carry one set over 128.32 mm | Current | S + P (E2) | It faces exactly two postcard boxes and mates with itself. Rows tile because 2 × (52.52 + G) = 108.31 + G. The envelopes' own depth was not given |
| D19 | **Separators: 0, 1 or 2**, equally spaced in the inner depth; every compartment at least 10 mm | Current (not printed) | O + S | The same sheet and ties at another y, so D16 still holds. One separator is exactly D11 |
| D20 | The presets `postcard_a6_open` (0 separators), `postcard_a6` (1) and `postcard_a6_triple` (2) | Current | O | One deck, two decks, three thin decks. Only `postcard_a6` is printed |
| D21 | The **envelope adapter** `envelope_119_1u`: the envelope box's width, one unit deep (128.32 × 52.52 mm) | Current (not printed) | O + S | An odd number of postcard rows beside an envelope column; a shallow box for leaflets |

## The lock

| ID | Decision | Status | Evidence | Why |
|---|---|---|---|---|
| D04 | A **hermaphroditic T-lock** on every connecting wall: a T-rail at u = L/4 and a T-slot at u = 3L/4 (u as in D31). Rail head 8.0 mm, slot 8.5 mm (0.25 mm clearance a side), **G = 3.27 mm** between the skins. Boxes join by sliding down | Frozen | P (P1) + S | Any box joins any box, either way round, on a long or a short side, as long as the walls are the same length |
| D05 | A **snap detent**, not a rigid stop, holds joined boxes: two bump pairs, 0.8 mm overlap, 45° flanks, a 0.4 mm flat tip, 0.3 mm vertical play | Frozen | P (P1) + S | With the T-lock alone, nothing held joined boxes together. With the detent, lifting one box lifts its neighbours |
| D06 | Separate, loose click leaves | Rejected | P (P2) | They worked, but needed a 6.1 mm gap and extra loose parts. D07 replaced them |
| D07 | The **click flap is cut into the wall**: a triangular flap behind a 0.8 mm "<" slit with 45° chamfers, its root on the right, its lowest point at z = 3.2 | Frozen | P (P3) + S | The gap stays 3.27 mm, so these boxes still mate with T-lock boxes of the same wall length |
| D08 | The **firm flap, LW = 10.0 mm**, of the three tried (10, 11.5, 13.5) | Frozen | P (P3) | The firmest coupon was preferred. Series stiffness ≈ 32 N/mm, hold ≈ 18 – 26 N per joint (an FE estimate, never measured). All boxes in one set share one lock profile |
| D16 | **Lock keep-out:** nothing inside a part may come within **2.0 mm** of a **lockable** wall below **flap top + 1 mm** (30.0 mm with the firm flap), along the whole wall | Frozen | S | When two boxes snap, the soft side of the pair flexes 0.8 × 650.8 / 684.5 ≈ 0.76 mm in series; the flap's free end moves about 1.1 mm (a cantilever estimate). Both are well inside 2.0 mm. "Lockable", not "connected", because one family is printed in every variant. An earlier wording, "below z = 36", was stricter than the printed separator, whose tie reaches z = 34 at 2.0 mm from the wall (D11); the oracle always enforced flap top + 1. Tests: `tests/oracle/rules.test.ts`, and real meshes of every feature in `tests/contracts.test.ts` |
| D17 | **Mesh hygiene:** polygons are simplified (0.01 mm) before they are extruded. Every exported mesh is watertight and has no face steeper than 45° over the bed | Frozen | S | A zero-length edge once made a separator leak |
| D18 | **The oracle** (boxkit) reproduces its STLs exactly with the library versions it was run with | Frozen | S | This engine is held to its STLs and numbers (`tests/parity`, `tests/oracle`) |
| D31 | u runs **clockwise in the top view**: left to right as seen from **inside** the part | Frozen | S | Checked on the north wall: the rail head is at x = L/4 = 28.4 mm, the west end |
| D32 | **Minimum connector wall: 45.24 mm** = 4 × (slot/2 + T + flap/2 + slit) = 4 × (4.25 + 1.26 + 5.0 + 0.8). A shorter wall, or wall segment, gets no connector set, and a contact there is loose | Frozen | S | The value errs on the safe side, but it is not where parts touch. The slit ends at the flap root (L/2 + 5.0 mm). At 45.24 mm, one slit width (0.8 mm) of wall is left between the flap root and the slot leg; they would touch at 42.04 mm. The rail side never limits. `tests/oracle/rules.test.ts` measures the real outlines. The shortest printed wall is 52.52 mm, so 45.24 – 52.52 mm is untested (D46) |

## Variants and layouts

| ID | Decision | Status | Evidence | Why |
|---|---|---|---|---|
| D09 | **10 connector variants.** Only the sides that touch a neighbour get rail, slot and flap; outer walls stay plain | Frozen | O | The 16 side combinations give 10 printed variants, plus 180° turns |
| D14 | Variants are named in the **true top view**: x right, y up, N = the front wall (y max), E = the right wall (x max). The corner variants NE and NW are mirror images, not the same part | Frozen | S | No handedness ambiguity. Turned 180°, a corner variant serves the opposite corner |
| D15 | Assemble a set from a **corner**, each new box meeting at most two neighbours | Guideline | S + P | Fewer clicks at once. A box with neighbours on all four sides is hard to take out |
| D22 | A layout is built from **stacks**: a column is a list of boxes of any depth, and columns end at the same depth | Frozen (API) | S | Needed for D21. The project stores placed boxes (D50); the drawer planner still builds stacks |
| D33 | **Drawer layout:** the postcard box's depth unit (52.52 mm, pitch 55.79 mm) runs along the drawer's depth, k = ⌊(depth − slack + G) / (52.52 + G)⌋ units. Across the width: envelope columns (128.32 mm), postcard columns (113.52 mm), then a tray. Slack: 3.0 mm in depth, 4.5 mm in width | Current | S | A 455 mm drawer takes k = 8 units, 443.05 mm: 4 envelope boxes or 8 postcard boxes exactly. Turned the other way, the boxes cover at most 83 % of a 518 × 455 drawer; this way 90 %, and 96 % with the tray |
| D34 | **One envelope row is one envelope column, front to back** (4 boxes in a 455 mm drawer), with postcard columns beside it. Two or three envelope columns can be asked for | Current | O + S | An envelope-width wall (128.32 mm) locks only to another one. A postcard box cannot stand in front of or behind an envelope box |
| D35 | **A narrow tray fills the leftover strip:** inner width ⌊(spare − G − slack − 2T) × 2⌋ / 2 (518 × 455 gives 29.0 mm), two units deep, plus a one-unit tray when k is odd. At least 15 mm inside; locks on the east and west walls only (D32) | Current (not printed) | O + S | The strip is otherwise wasted. D51 generalises it |
| D36 | **Print lists come from the final layout** | Frozen | S | A new neighbour changes the variants of the boxes it touches: adding the tray column turns the east postcard column's 06 / 08↻ / 05↻ into 07 / 09 / 07↻ |
| D41 | **Loose contacts carry no load** in the lift advisor; only locked joints do | Current | S | *Deviation:* the oracle counted touching trays as load paths. The lift tests use layouts where every contact locks, so they still match |
| D42 | **Facing walls whose connector sets do not line up are an error** (`contact.misaligned`), found before any mesh check | Current | S | *Deviation:* the oracle gave both walls connectors that then collided |
| D43 | **A column that mixes wall widths is an error** (`layout.column.mixedWidth`) | Current | S | *Deviation:* the oracle moved to the next column by the first box's width |
| D44 | **A joint whose flaps sit at different heights is flagged** (`contact.datumMismatch`) | Current | S | A column on a carry yoke's 2.4 mm ledge, beside boxes standing on the table, is inside the 0.5 – 2.5 mm click window (E6) |
| D45 | **Height:** an error below flap top + 6 = 35.0 mm; a warning, "untested", below 60 mm (`box.height.untested`) | Current | S | Every printed box is 104.2 mm tall. 35 mm is only the geometric minimum, so a lower box needs a test print first |
| D46 | **Connector sets 45.24 – 52.52 mm long get a warning** (`face.set.untested`), for every part kind | Current | S | They lock (D32), but the slot leg sits closer to the flap root than on any printed wall, so the click may differ |
| D47 | **The drawer is part of the project:** its inner width and depth and, optionally, its usable height (from the drawer's floor to whatever is above it when it is closed). A footprint larger than the drawer is an error (`drawer.overflow`), and so is a box taller than the usable height (`drawer.tooLow`). Cards that stand taller are a warning (`drawer.payloadTooTall`) | Current | S | Postcards stand 149.2 mm tall, 45 mm above the 104.2 mm rim. The envelopes' height is not known, so they are not checked |
| D50 | **The project holds placed boxes:** a type (or a tray size), x, y and an optional lock choice (D52), in a drawer (D47) or in free space. Boxes snap to the unit rows (pitch 55.79 mm) and to their neighbours' edges at G. The snap lives in the engine, so the app and an agent place boxes the same way. Overlapping boxes are an error (`layout.overlap`) | Current | O + S | Columns could not express a tray in front of a column, a box beside a shorter column, or a copied group. Projects saved as columns migrate through `placeStacks`. Tests: `tests/placement.test.ts`, `tests/commands.test.ts` |
| D51 | **Trays of any size, made to measure:** at least 15 mm inside, and the outer size must fit the bed (220 × 220 mm, `box.bed.tooLarge`). On every face that meets a box, a tray gets the connector sets exactly opposite that box's, where they lie fully within the shared stretch, and the contact is a joint. Otherwise it is loose, never misaligned. Faces shorter than 45.24 mm get no sets. Trays whose sets differ are different parts: their file name adds a short code of the set positions | Current (not printed) | O + S | A tray that spans two boxes locks to both. The drawer fill sizes the tray to the leftover strip (D35) |
| D52 | **Each box has a lock choice:** Auto, or any layout that covers its neighbours, turned 180° where that fits. A choice that no longer covers them falls back to Auto (`box.variant.fallback`, a warning). Unused locks stick out 3.02 mm and count in the footprint. When boxes at the west or south drawer wall have unused locks facing it, the whole plan moves 3.02 mm off that wall, and the row grid moves with it | Current | O + S | Lets a box keep a lock for a neighbour that comes later, or for a set that is rearranged |
| D56 | **A plan holds at most 1000 boxes** (`project.tooManyBoxes`). A command that would go past it is refused, and so is a document that holds more | Current | S | Whatever can be planned can also be saved and opened again. The largest drawer, 2 × 2 m, takes 595 boxes. Tests: `tests/commands.test.ts`, `e2e/links.spec.ts` |
| D57 | **The drawer fill takes a drawer one row deep** (60 – 111 mm) | Current | S | One row is a plan like any other, and the fill's own list of options offers it. *Deviation:* the oracle asks for two rows. Test: `tests/commands.test.ts` |

## Accessories

Built in the engine, with parity tests, and available to agents. Not offered in the app (D38).

| ID | Decision | Status | Evidence | Why |
|---|---|---|---|---|
| D23 | **A wall plate is a box wall without the box:** its front skin carries exactly the connector sets of the wall it mates with, and a box hangs on it by sliding down. One plate per box | Current (not printed) | O + S | No new mechanism and no new box variants |
| D24 | The plate is **hollow**: skin 1.26, cavity 2.0, skin 1.26 mm, with webs behind the rail stem and the slot legs, and none where the flap is | Current | S | The plate's own flap must flex, and the cavity is its room. It also halves the mass |
| D25 | A **2.4 mm ledge** reaches 10 mm under the box, which stands on it. The plate's flap and bumps are raised 2.4 mm to match | Current | S | The ledge carries the weight; the click only stops the box lifting off |
| D26 | Plate height **72.4 mm**: the 2.4 mm ledge and 70 mm of rail | Current | S | The hooks and the click need the lower ≈ 35 mm; 70 mm guides the box and gives a lever against tipping |
| D27 | **Six countersunk screws** (four along the top, two low): teardrop holes Ø 4.4 mm with a 45° roof, 90° countersinks Ø 8.4 mm, bosses between the skins, at least 1 mm from rail, slot, flap and ends. Walls shorter than ≈ 80 mm get no holes | Current | S | Every overhang stays ≤ 45°. The heads sit flush, so the box wall stands G in front |
| D28 | **The carry aid is a yoke**, a plate with a handle, on an edge column | Current (not printed) | S | It lifts a whole column on its ledge. A loaded 3 × 3 set (33.4 N) puts 16.7 N on the worst joint; with two yokes, 4.2 N |
| D29 | **Yoke:** rails 70 mm above the ledge; the cavity closed by a 45° roof; a **grip lip** 16 × 100 mm with a 45° underside, its top at z = 100.4, below the rim of a box on the ledge (106.6). 2 units = 108.3 mm, 3 units = 164.1 mm; 4 units do not fit the bed | Current | S | It prints upright without supports |
| D30 | **Lift advisor:** an equal-split model of the joint loads, a hold estimate of 17.6 – 25.6 N, and the verdicts ok, marginal and too high | Current (estimate) | S | Shown as an estimate until E3, E4 and E6 measure it |
| D38 | The wall plate, carry yoke and lift advisor are **not offered in the app** | Current | O | None of them is printed (E5, E6). See also D44 |

## The tool

| ID | Decision | Status | Evidence | Why |
|---|---|---|---|---|
| D37 | **Agents connect over MCP.** A stdio server's tools are generated from the command catalogue, so an agent can do everything the app does | Current | O | The site needs no change for it. A live session (the app on 127.0.0.1, one journal for the person and the agent) is built but not offered (D53) |
| D39 | **The design system is postcard-fronts'**: its tokens, Cormorant Garamond and JetBrains Mono, square corners, light only | Current | O | The two tools look like siblings |
| D40 | **Ukrainian by default, English second.** Texts an agent reads (tool descriptions, summaries, issue messages) stay English. The app renders issues from their `code` and `data`, in the reader's language | Current | O | As in postcard-fronts |
| D48 | **The name:** «Коробки для листівок» / Postcard boxes, subtitle «Модульна система коробок для листівок» / Postcard modular box system; `postcard-boxes.haydamaka.com`; the MCP server `postcard-boxes` | Current | O | «Коробки» alone reads as boxes for packing goods. It pairs with postcard-fronts at `postcards.haydamaka.com` |
| D49 | **The app is design v2** ([`spec.md`](spec.md), [`prototype/`](prototype/)): a plan built by placing boxes, the tabs Plan, 3D and Print list, a panel with Space, Boxes, Check and Print, and the «Про систему» popup. Its palette: the postcard box for two decks and for one, the envelope box, the envelope adapter, and a tray of any size. Custom box types (`family.create`), `postcard_a6_triple` and the accessories (D38) stay in the engine, for agents | Current | O | A focused app; an agent can do more |
| D53 | **No live tab.** An agent works headless and hands over its result as a share link or a `project.json` | Current | O | The live-session server (`packages/mcp/src/live.ts`) is kept, with its tests, for later |
| D55 | **Opening a plan never costs the reader's own.** A share link opens over the saved plan: Undo brings that plan back, nothing is saved before the first change, and until then the link stays in the address. `project.json` opens from the print list the same way, but it is saved at once, since it has no address to come back to. A document is checked in full before it opens: its shape, its ids, every box type and the layout they make. If anything fails, nothing changes and the app says so. A saved plan that this version can't read is kept under `haydamaka-boxes-v2-unread` | Current | S | A link is for looking first, and one that is damaged, or made by a newer version, must not cost a plan. Tests: `e2e/links.spec.ts`, `tests/commands.test.ts` |
| D58 | **The set also downloads as one 3MF**: each part once, under its STL's name, with as many copies as the print list says. Core specification only, no slicer settings, no 180° turns (they matter only in assembly). The copies stand clear of each other in rows as wide as the bed, and the slicer arranges them on its plates. The ZIP stays | Current | O + S | Some slicers don't open a ZIP of STLs, and an STL can't say how many to print. Tests: `tests/threemf.test.ts`, `e2e/app.spec.ts` |

## Where the app differs from the design prototype

The design ([`spec.md`](spec.md), [`prototype/`](prototype/)) asks for its look, copy and behaviour to be copied, and
for the rules of its stand-in engine (`pb2-engine.js`) to be ported, not its code. Every number it takes from the
engine is right. Where the prototype is wrong, these win:

| # | Prototype | App | Where |
|---|---|---|---|
| A1 | After unused locks push the plan off a wall, new boxes still snap to the old row grid: 3.02 mm off their neighbours' rows, a misaligned joint | The row grid moves with the plan (D52) | `pb2-engine.js:84-85, 161-165` |
| A2 | Trays up to 600 mm, with no bed check | The outer size must fit the bed (D51) | `pb2-engine.js:8` |
| A3 | Trays from 12 mm inside. With two envelope columns in 518 × 455, the fill puts trays in a 14 mm strip | At least 15 mm (D51): the strip stays empty | `pb2-engine.js:3, 8` |
| A4 | No trays in a drawer with an odd number of rows: 518 × 400 gives 25 boxes | The tray column ends with a one-unit tray: 29 boxes | `pb2-engine.js:112` |
| A5 | Trays of one size with different lock sets share one file and one print-list row | They are different files (D51) | `pb2-engine.js:65` |
| A6 | Lock cards name the sides of the unturned layout: the tray at the east end reads «Авто Сх», but its lock faces west | They name the sides as the box will stand, like the pictures | `pb2-app.js:166-169` |
| A7 | «Про систему» says «зелена Т-рейка з одного боку, коралевий Т-паз з другого», which reads as a rail on one wall and a slot on the opposite one | «На кожній стінці із замком — зелена Т-рейка ближче до одного краю й коралевий Т-паз ближче до другого: дві коробки сходяться рейкою до паза.» / *"Each wall with a lock carries a green T-rail near one end and a coral T-slot near the other, so two boxes meet rail to slot."* | `pb2-about.js:7, 15` |
| A8 | The hold: «Оцінка. Замок не розрахований…» | «Оцінка, не виміряно. Замок не розрахований…» / *"Estimate, unverified. The lock is not made…"* | `pb2-about.js:11, 19` |
| A9 | The issue strings read data fields the stand-in engine invents (`ai`, `bi`, `wa`, `lw`…) | The strings are kept verbatim, and the app maps the engine's issue data to their parameters | `pb-i18n.js`, `pb2-i18n.js` |
| A10 | After every edit, boxes closer than G, or whose unused locks face each other, are pushed apart east and north: in a drawer, and in free space only after a change of type | Kept, as its copy promises («набір посунеться, щоб їм вистачило місця»), in free space too. Every command result lists the boxes that moved (`moves`). Boxes that really overlap stay where they are and are reported (`layout.overlap`) | `pb2-engine.js:131-138, 161` |
| A11 | On an empty plan, the disabled ZIP button says «Розкладка порожня: додайте колонку або заповніть шухляду.» / *"…add a column or fit a drawer."* Nothing in design v2 adds a column | «Розкладка порожня: додайте коробку або заповніть шухляду.» / *"The layout is empty: add a box or fill the drawer."* | `pb-i18n.js:7, 109` |
| A12 | A link and `project.json` can be made, but nothing opens them | «Відкрити проєкт…» beside «Зберегти проєкт», in the words of the first design (`pb-i18n.js:44, 62`); a step «Відкрито проєкт» in Undo; and messages for what opened and what could not (D55) | `pb2-app.js:152, 217` |
| A13 | The ZIP holds the STLs, `README.txt`, `bom.csv` and `project.json` | It also holds `plan.svg`, which shows where every box stands. Its README is in the reader's language; an agent's export stays in English (D40) | `pb-i18n.js:62, 164` |
| A14 | «1 колонка конвертів не вміщаються» | «1 колонка конвертів не вміщається» | `pb-i18n.js:98` |
| A15 | Any drawer size above zero is taken, and a tray size out of range moves to the nearest limit without a word | A drawer is 60 – 2000 mm wide and deep and 20 – 1000 mm high, and a tray fits the bed (D51). A size out of range changes nothing, and the app names the limits: «Ширина всередині: від 60 до 2000 мм.» | `pb2-app.js:277, 279` |
| A16 | Everything always loads | The app says what did not load, start or build, and what to do: the print files, the 3D view, the saved plan, a browser without WebGL or JavaScript | — |
| A17 | A finger drags whatever it lands on (a tile, the plan, the 3D view), so it can't scroll the page from there; the hints name keys and the wheel | On a touch screen a swipe scrolls. A tap on a tile chooses it, the plan scrolls into view, and each tap on it places one more. A tap on a box chooses it, and only then does the finger move it. The 3D view turns with a sideways swipe. The hints name only what a finger can do | `pb2.css:6, 13, 72`, `pb2-i18n.js:13, 30` |
| A18 | The set downloads only as a ZIP of STLs | «Завантажити 3MF» / *"Download 3MF"* beside the ZIP in the print list and the panel, with the same reasons for being off, the same progress and the same message when it fails (D58) | `pb2-app.js` |

A1 – A5 and A10 are tested in `tests/placement.test.ts`, on the real engine; A12 – A18 in the browser, in `e2e/`. The
words of A7, A8 and A11 – A18 are held by `tests/i18n.test.ts`, with the two engine messages the prototype never had:
`box.sets.invalid`, «Замки на стінці Пн накладаються або виходять за її межі.» / *"The locks on wall N overlap or run
past it."*, and `project.tooManyBoxes`, «План вміщує щонайбільше 1000 коробок.» / *"A plan holds at most 1000 boxes."*

## Evidence

Every profile, part kind, preset and feature carries an evidence level (`printed`, `simulated` or `derived`) and
the tags below. A layout takes the lowest level of its parts.

**Prints**, judged by hand, with no forces measured (Creality K1, 0.4 mm nozzle, PETG):

| Tag | Printed | Result |
|---|---|---|
| P1 | The T-lock box and a T-slot coupon | The lock holds and slides well, but nothing holds joined boxes together: D05 |
| P2 | Three click-leaf coupons | All three work: D06 |
| P3 | Three click-flap coupons (LW 13.5, 11.5, 10) | The firmest is preferred: D07, D08 |
| P4 | A box with flaps, before the separator | A whole deck needs 3 – 4 mm more width (D10), and the inside wants a separator (D11) |
| P5 | A box with a lattice separator | The small ribs print rough: D11a |
| P6 | The postcard box with the solid separator, and the envelope box | Both accepted: they print clean, connect and hold (D11b, D12) |

**Experiments:**

| Tag | Experiment | Status |
|---|---|---|
| E1 | The solid separator, both compartments filled | Done: it stays flat; two loops are enough |
| E2 | The envelope box joined to postcard boxes on both sides | Done: both of its connector sets click |
| E3 | A spring-scale pull of one loaded joint | Open: the real hold against the 18 – 26 N estimate |
| E4 | Loaded 2 × 2 and 2 × 3 sets lifted by one corner box | Open: the lift advisor's table |
| E5 | A wall plate with a loaded box hanging on it for a week | Open |
| E6 | A carry yoke lifting a loaded 3 × 3 set | Open |
| E7 | The two-separator box with three thin decks | Open |
| E8 | The envelope adapter in a layout with an odd number of rows | Open |
| E9 | A narrow tray clicked onto a postcard box, loaded and lifted | Open |
| E10 | A full 518 × 455 drawer set | Open |

## Open questions

- The envelopes' height. The envelope box assumes they stand like postcards, and the drawer check (D47) skips them.
- What goes in the trays, and which payloads, printers and materials come next.
