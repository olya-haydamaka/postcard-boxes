# Changelog

One entry per commit. Every commit that changes the project (code, rules, tests, fixtures, docs, the build or the
deploy) carries an entry in this folder, written in the same commit. The entry says **what** changed and **why**, so
the history reads without the diffs. (Same rules as postcard-fronts.)

## File name

`NNN-YYYY-MM-DD-slug.md`, for example `001-2026-12-29-first-version.md`.

- `NNN`: the next number, three digits, counting up from `001`. Never reused, never renumbered.
- `YYYY-MM-DD`: the day of the commit. Several commits on one day keep counting.
- `slug`: a few English words, lowercase, joined with hyphens: what the change is, not how it was done.

## Version

Each entry states the version in `package.json`. The scheme is `YY.M.PATCH`: two-digit year, month without
zero-padding, and a patch number that restarts at `0` each month.

The first version is `26.12.0`. Entries keep it until it is released; from then on, each entry bumps it in the same
commit.

## What an entry holds

```markdown
# NNN — Title

**Date:** YYYY-MM-DD
**Version:** YY.M.PATCH
**Follows:** NNN-YYYY-MM-DD-slug.md (only when it continues or corrects an earlier entry)

## What changed

- What a user, or a reviewer, notices: behaviour, output files, rules, tooling. One bullet per change.

## Why

- The reason for each change: the request, the problem it fixes, or the decision taken and the alternative left out.

## Details

Optional. What a later change must know: deviations from the oracle (`tests/fixtures`), stored data, limits and traps.

## Verification

- How it was checked: unit, parity and end-to-end tests (name the new ones), manual checks, prints.
- What was not checked, and why.

## Open

Optional. Follow-ups this change leaves.
```

## Rules

- **Plain and short.** Readable in half a minute; details go under *Details*.
- **Never rewrite a past entry**, except typos and broken links. A later change gets its own entry naming the earlier
  one under *Follows*.
- **Deviations from the oracle** (boxkit, `tests/fixtures`) are recorded in the entry that makes them and in
  `docs/decisions.md`, each with a test.
- **Print evidence** (a part printed and judged) is recorded in the entry that changes its evidence level, and in
  `docs/decisions.md` under *Evidence*.
- **Nothing private.** No personal email addresses, local paths, keys or tokens.
- **The commit message** is one line, `[Area] Description`.
