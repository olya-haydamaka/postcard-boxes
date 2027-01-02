# 005 — Development packages updated: no open advisories

**Date:** 2027-01-02
**Version:** 27.1.1

## What changed

- `ws`, which wrangler's local server uses, is set to 8.23.4 in `overrides` (it was 8.23.1). `minimatch`, used by the
  linter, goes from 11.0.21 to 11.0.27 in the lockfile, with two packages it needs.
- `npm audit` now finds no vulnerabilities (it found 5 before: 3 high, 2 moderate).
- The browser test that refuses the kernel without `'wasm-unsafe-eval'` stops its request handler before it ends.

## Why

- **ws:** several denials of service (GHSA-rx28-c24h-x234 and three more). No wrangler release has the fixed version
  yet: the newest, 4.177.0, still asks for exactly 8.23.1. Hence the override; wrangler itself stays at 4.176.2.
- **minimatch:** crafted patterns could take too much time or memory (GHSA-p9q2-3w37-w9wr, GHSA-69rp-mmxg-f33g).
- None of it reaches the published site. `npm audit --omit=dev` found nothing before either, and the packages that ship
  keep their versions.
- **The test:** against the live site a font could still be loading when the test ended. Every test passed, but
  Playwright reported "route.fetch: Test ended" and exited with 1.

## Details

- Once wrangler asks for `ws` 8.23.4 or newer, the override can go.
- The built site is the same but for the version number and the file names that follow from it.
- The handler is removed after the test's last check, so the test proves what it did before.

## Verification

- `npm audit` and `npm audit --omit=dev`: 0 vulnerabilities, after a clean `npm ci`.
- `npm run check`: 274 unit tests pass.
- `npm run e2e`: all 36 pass, in Chromium, WebKit and Firefox.
- The same 36 against the live site pass, and Playwright exits with 0.
- The changed test, five times in WebKit against the live site: exit code 0. Before the change, the same run reported the
  error five times and exited with 1.
- Not checked: Node 22 (the checks ran on Node 24).

## Open

- Against the live site, that test is slow in Firefox: in 4 of 10 repeats the page took longer to load than the test's
  60 s. The time goes into loading, before the changed line. Locally it passes.
