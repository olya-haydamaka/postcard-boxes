# 002 — Firefox's 3D test runs on Linux

**Date:** 2026-12-29
**Version:** 26.12.0
**Follows:** 001-2026-12-29-first-version.md

## What changed

- On Linux, the Playwright tests open Firefox in a window instead of headless, and CI gives it a virtual screen
  (`xvfb-run`). On Windows and macOS nothing changes.

## Why

- A headless Firefox on Linux has no WebGL, so the 3D view showed its "no WebGL" message and the test for it failed in
  the first CI run. The preference `webgl.force-enabled` doesn't help: there is no driver to use. With a screen, Firefox
  draws in software.
- Skipping the 3D test in Firefox was left out: it is the only check of the 3D view there.

## Verification

- The probe that found the cause, and `xvfb-run -a npm run e2e` with the fix, in Playwright's Linux image: 36 tests
  pass, and Firefox's smoke tests pass three more times each.
- Lint and typecheck; Firefox's smoke tests on Windows.
