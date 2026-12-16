# tear up

A fortune cookie passed between strangers. Tap the bowl, tear the wrapper, snap the cookie, pull out a fortune someone else wrote. Then bake one for the next person.

Static site, no build step. Hand-drawn look is generated in code (wobbly "boiling" marker lines, crayon grain, hatching).

## Run locally

```bash
python3 -m http.server 8080
```

Open http://localhost:8080. Any static file server works.

## How it works

| File | What it does |
|---|---|
| `src/app.js` | Stages: home, bag flight, bag tear, cookie snap, slip pull, reveal, write, bake |
| `src/cloth.js` | Verlet sheet with breakable links, used for the bag tear (adapted from tear-reality-demo, MIT) |
| `src/sheetRenderer.js` | WebGL renderer that draws the torn plastic bag and skips broken triangles |
| `src/ink.js` | Marker strokes, boiling wobble, crayon grain, hatching, paper texture |
| `src/doodles.js` | All drawings: the cookie character and its poses, the plastic bag, bowl, icons |
| `src/audio.js` | Synthesized music box loop and sound effects (Web Audio, no files), with a mute toggle |
| `src/api.js` | Supabase RPC calls, with a small offline fallback |
| `src/hands.js` | Optional pinch-to-grab with MediaPipe (loaded from a CDN only when the hand button is pressed) |

Microphone input in the write step uses the browser's Web Speech API where available.

Writers can sign with a nickname. Readers can leave a heart on a fortune, and writers see their reads and hearts on the home screen. Every drag step also works with taps (three taps open the bag, snap the cookie, pull the slip), and reduced motion settings tone down the shaking. After a reveal you can open another right away, write one of your own, or share: the share button sends a link (`?f=<id>`) that opens that exact fortune, plus a picture card where the browser supports sharing files.

## Backend (Supabase project `tearup`)

Schema: `supabase/migrations/`, starter fortunes: `supabase/seed.sql`.

Tables are not readable from the browser. The page calls four functions:

- `draw_fortune(p_reader)` picks a fortune and rolls the tier (fresh 4%, golden 12%, otherwise common). Never returns your own fortune.
- `bake_fortune(p_author, p_body, p_doodle)` saves a fortune (1 to 100 chars, no links, simple word filter, at most 6 per 10 minutes).
- `report_fortune(p_fortune, p_reader)` hides a fortune after 3 reports.
- `jar_stats(p_client)` returns totals for the home screen.

Players are anonymous: a random id is kept in localStorage. The "write one before opening another" rule is kept in localStorage too.

Link previews in chat apps use `assets/og.png` (drawn by `dev/og.html`).

## Deploying an update

Run `python3 scripts/stamp.py` before committing. It puts a fresh version on every script and stylesheet URL in `index.html` (through an import map), so browsers load the new code right after GitHub Pages redeploys instead of serving cached files.
