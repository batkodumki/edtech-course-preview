# Course preview performance

## Summary

| Metric (Slow 4G, approximate)                                   | Before | After |
| --------------------------------------------------------------- | ------ | ----- |
| All lessons on screen                                           | ~63 s  | ~5 s  |
| Lesson requests                                                 | 80     | 1     |
| `lessons` response size (single-request version vs. compressed) | 695 kB | 28 kB |

## Measurements and verification

Measured on production builds (`pnpm build`, `vite preview`, `node dist/main.js`) in Chrome DevTools:

- Network: Slow 4G, cache disabled.
- Rendering: Performance panel, CPU 4x, no network throttling.
- Single run per step; chart timings are approximate.

I discarded an initial dev-server run (~23 MB transferred) because dev bundles and HMR distort baseline numbers.

### Data parity check

- Captured a snapshot of the course, modules, and all 80 lessons before edits.
- After the endpoint and compression changes, verified `deep equal: true` on the lessons response; course and modules endpoints were not changed.
- Spot-checked `Catalog / "Building Web APIs with TypeScript" / Preview`: header (`10 modules`, `80 lessons`, `28 h 38 min`), lessons through the final quiz, first-paragraph previews, and the `Read the full lesson` / `Show less` toggle.

## Changes and results

### 1. Eliminated sequential lesson waterfall

Replaced the 80-request `nextLessonId` chain (~0.6 s per hop, ~63 s to finish) with `GET /courses/:id/preview/lessons` (single query, same visibility checks). All lessons appeared on screen in ~11 s instead of ~63 s.

### 2. Enabled response compression

Added `compression` middleware after the single-endpoint change exposed the payload bottleneck.

|                         | Before | After |
| ----------------------- | ------ | ----- |
| `lessons` response size | 695 kB | 28 kB |
| `lessons` response time | 4.4 s  | 0.7 s |
| All lessons on screen   | ~11 s  | ~5 s  |

Repeated seed text inflates the compression ratio compared with real courses.

### 3. Deferred full Markdown rendering until expand

Moved full Markdown rendering and syntax highlighting from initial load to lesson expansion:

| CPU 4x               | Before  | After   |
| -------------------- | ------- | ------- |
| Long task on arrival | ~270 ms | ~100 ms |
| Scripting            | 569 ms  | 393 ms  |
| Total                | 942 ms  | 725 ms  |
| LCP                  | 0.58 s  | 0.69 s  |

## Hypotheses, findings, and trade-offs

- Confirmed and addressed: sequential fetching, uncompressed payload, eager Markdown/highlight work on collapsed lessons.
- Did not improve LCP: the rendering change reduced long-task and scripting cost, but LCP did not improve in a single-run check (no conclusion drawn).
- Not tested: additional DB indexes (no query plan taken; unique constraints already cover the ordering columns `(course_id, position)` and `(module_id, position)`).
- Rejected: `@CacheFor` HTTP caching for this ticket, since it does not shorten a first visit and introduces staleness trade-offs (worth revisiting for repeat visits, also with `ETag`).
- Deferred for scope control: sending only first-paragraph excerpts on initial load, trimming `highlight.js` language registrations, and consolidating per-module stats queries.

## Ordering rationale

Request waterfall first, wire size second, client rendering third: each was the largest remaining cost at that step.

## AI assistance

Claude: read the code, identified the likely causes, proposed the measurement setup and the order of changes, wrote the three changes and implemented the snapshot and comparison scripts.

Me: decided to discard the noisy dev-server baseline, initiated the snapshot/comparison check, reviewed and applied the scripts, ran the project, did the builds and the before/after measurements, ran the data comparison, spot-checked the page, and set the scope constraint to keep the change small.

## Follow-ups

- Return the excerpt first and load the full body on expand.
- Restrict `highlight.js` to the languages present in lessons.
- Batch per-module stats into a single query.
- Add tests for `GET /courses/:id/preview/lessons` (ordering, `nextLessonId`, authorization).
- Verify whether the single-lesson endpoint is still used before removing it.
