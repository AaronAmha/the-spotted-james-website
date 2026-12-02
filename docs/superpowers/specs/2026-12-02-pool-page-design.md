# Pool page — design

## Why
Get the pool crowd in the door. Today the site only mentions pool in passing
("bar, pool hall and dance floor"); nothing speaks to people who come to play.
The selling points: free tables, an APA host for 8-ball and 9-ball leagues, and
regular-run tournaments on Thursday and Sunday.

## Goals
- A pool player landing on the site sees, fast: pool is free, there are
  leagues, and there's a tournament this week.
- People searching "free pool Boulder", "pool hall Boulder", "APA league
  Boulder", "pool tournament Boulder" find a page about exactly that.

## Non-goals
- No league standings, brackets, or signup forms run by us (APA runs leagues).
- No change to the nightlife look of the rest of the site.

## Anti-goals
- Pool shouldn't crowd out the nightlife pitch on the home page: it's one
  section, not a takeover.
- No made-up facts (table counts, fees, times) — only what the bar confirms.

## Approaches (picked: 1)
1. **Pool page + pointers (picked).** New `pool.html`; a short pool band on the
   home page linking to it; a tournament line on the Thursday and Sunday event
   cards; "Pool" in the top menu. A page of its own is what ranks for pool
   searches and gives leagues one place to send people.
2. Home-page section only — quickest, but no page to rank and the home page is
   already long.
3. Tournaments as event cards + a free-tables mention — fits the site's
   night-by-night model, but leagues and free tables don't fit a card and the
   story splits across pages.

## Design
**`pool.html`** (same header, footer, glass cards and fonts as the other pages):
1. Hero — "FREE POOL. EVERY NIGHT." over `assets/real/pool-action`, buttons
   "Get Directions" and "Tournament Nights".
2. Three quick facts — Free tables · APA 8-ball & 9-ball leagues · Thursday &
   Sunday tournaments.
3. Tournaments — Thursday and Sunday cards (facts below). "Run by our
   regulars — just show up."
4. APA leagues — 9-ball Mondays, 8-ball Tuesdays; how to join (Kevin).
4b. When to play — the week guide (below).
5. Photo — `assets/real/pool-crowd`.
6. FAQ — "Is pool really free?", "Can I just walk in and play?", "How do I join
   a league?", "When are tournaments?" — also as FAQ structured data, plus
   `BarOrPub`/event-series data for the weekly tournaments, for search.

**Elsewhere**
- Home page: one pool band (photo + "Free pool, every night" + league/tournament
  line + "See Pool" button), placed after the "Tonight" cards.
- Events page: a "Pool tournament · <time>" line on the Thursday and Sunday
  cards, linking to `pool.html#tournaments`.
- Top menu on every page (incl. jobs and 404): "Pool" after "Drinks". Re-check
  the header fits at 881–1600px, since the menu is already tight.
- Footer "Explore" list, `sitemap.xml`, and the home/about structured data
  (already lists pool tables).

## Builder's calls
Copy wording, section order details, and exact styling within the site's
existing look.

## Facts (from the bar, 2026-12-02)
- **Tables:** 4, free all night every night, first come first served.
- **Busy times:** Mon–Tue 6–10PM (APA leagues), Thu 6–10PM (tournament),
  Sun 7–10PM (tournament uses 2 of the 4 tables), and 10PM–2AM Thu–Sat (the
  bar's busiest hours).
- **Tournaments:** Sunday 7PM, $15 entry, free practice from 4PM. Thursday
  6PM, format rotates, entry set by the host (not on the page until
  confirmed). Payouts split among the top 3, top lady, and similar.
- **APA:** 9-ball league Mondays, 8-ball league Tuesdays (6–10PM). Contact:
  Kevin — contact details to come; until then "ask for Kevin at the bar, or
  message us and we'll connect you" (links to contact page).
- Bar hours for context: Mon–Thu 6PM–2AM, Fri–Sun 4PM–2AM.

## Added after the facts (my call)
- **"When to play" week guide** on the pool page, Mon–Sun: when tables are
  usually open vs. taken (leagues, tournaments, late-night crowd). Wednesday
  is the open night. Helps people pick a time to come in.
