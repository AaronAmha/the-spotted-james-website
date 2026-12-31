# Merch Launch Implementation Plan

**Goal:** A merch page that shows the shirts well and delivers complete orders to the bar's inbox.

**Architecture:** Static HTML on GitHub Pages, no build step. `merch.html` keeps its page-scoped `<style>` and script; the bag stays in localStorage and posts JSON to Web3Forms. Checks are Playwright scripts in the session scratchpad with the Web3Forms request intercepted, so no test order reaches the bar.

**Spec:** `docs/superpowers/specs/2026-12-31-merch-launch-design.md`

## Global Constraints
- Only facts in the spec's "Facts" section. $35 each.
- Root pages link relatively; `jobs/*` and `404.html` use root-absolute links.
- Web3Forms access key: the one already in `contact.html`.

## Review Focus
- Send fails or the phone is offline: bag and typed details stay, email fallback shown.
- Double tap on "Reserve": exactly one order sent.
- Old or tampered saved bag (unknown shirt, sold-out size, wrong price): cleaned up using the page's own prices.
- Bag open on a small phone with the keyboard up: form and button reachable.
- Header with nine menu items at 881 to 1600px on every page.

### Task 1: Pictures and `merch.html`
- [ ] `assets/merch/<slug>-{back,front}{,-480}.{webp,jpg}` for `big-dill`, `nice-rack`, `been-spotted`, `great-taste`; `assets/merch/share.jpg` 1200x630
- [ ] Check `merch-check.cjs`: four products, back shown first, toggle, size required, order payload, success, failure, double tap, stale bag, no sideways scroll at 320/390/768/1280, no stray toast
- [ ] Build, run, look at screenshots, commit

### Task 2: Menu, home band, privacy, search
- [ ] Check `site-check.cjs`: one Merch menu link per page, header scan at 881 to 1600px, home band, JSON-LD parses, no noindex
- [ ] Build, run, look at screenshots, commit
