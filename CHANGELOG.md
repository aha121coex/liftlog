# Changelog

All notable releases of LiftLog are documented here.

## [4.4.2] - 2026-12-20

### Fixed
- **Cardio skipped-set exclusion (`cardio.js`):** Excluded skipped cardio sets (`s.skipped === true`) from `cardioRows()`, preventing skipped or auto-skipped cardio blocks from inflating Cardio history, 7-day KPIs, 6-week volume bars, and matched benchmark trends.
- **Historical timestamp preservation & unified sorting (`app.js`):** Preserved original `endedAt` (recording optional `updatedAt`) when editing a saved workout, sorted `sessionsSorted()` and `pointsForExercise()` chronologically by workout `date` then start/end time and insertion order, and computed 7d/30d `metrics()` from workout `date` rather than `endedAt`. Editing an older workout no longer hijacks recall, History order, Progress charts, or KPIs.
- **Loaded timed exercises (`farmer-carry`, `pallof-hold`):** Validated weights in `saveEditSet()` (closing a path where negative weights could lock startup into recovery), preserved weights in `importSuggestedPlan()`, and charted top load alongside duration at top load on Progress (excluding warm-ups when working sets exist).
- **Workout date validation (`app.js`):** Validated workout detail dates with `validActivityDate()` to reject impossible calendar dates.
- **Cross-platform build & LF hashes:** Added `.gitattributes` enforcing LF line endings so Windows and Linux compute identical SHA-256 service-worker hashes, switched `scripts/build-site.py` to `sys.executable`, added `scripts/run-python.cjs` for cross-platform `npm` scripts, fixed a UTC-vs-local-date flake in `tests/cardio.test.cjs`, and allowed Windows path separators in `drawdown/tests/snapshot.test.mjs`.

### Security & PWA Reliability
- **Service-worker cache-miss recovery (`sw.js`):** Added a SHA-256 hash-verified network fallback on cache miss so iOS Cache Storage eviction self-heals online while still failing closed against mixed-version assets.
- **Safe idle-only update activation (`sw.js`, `app.js`):** Added `visibilitychange` update checks and a manual "Reload to update" banner shown on Today and More only when no workout is active (`!state.active`). Active workouts are never interrupted.
- **Shared-origin hardening:** Added a strict Content Security Policy and `no-referrer` meta policy to `drawdown/index.html`, and removed the hardcoded personal Sheet ID from dormant `sync.js`.

## [4.4.1] - 2026-11-04
- Substituted leg-press calf raises (3×12–15) for standing calf raises in Week 1 Lower Push while preserving historical standing-calf records.
- Co-hosted Drawdown Monitor under `/liftlog/drawdown/` with isolated manifest, worker scope, and navigation routing (#7–#10).

## [4.4.0] - 2026-11-03
- Added the full 12-session two-week home-gym program (`H1D1`–`H2D6`), warm-up vs working roles, explicit skipped sets, machine-specific history/progress, loaded timed carries/holds, and Week 2 prescribed side-plank alternative (#5).

## [4.3.1] - 2026-11-02
- Cleared actual cardio readings (distance, heart rate, effort, floors) when saving or starting reusable cardio routines (#4).

## [4.3.0] - 2026-11-02
- Added integrated local Cardio logging, lifting finishers, separate completed cardio sessions, matched benchmark trends, and manual Apple Fitness daily step totals (#3).

## [4.2.0] - 2026-11-01
- Enabled starting anywhere in the rotation and suggesting the next session from recorded history date/start time (#2).

## [4.1.0] - 2026-11-01
- Established local-only architecture, Web Locks single-writer protection, SHA-256 verified offline shell, deep backup validation/recovery, ChatGPT file sharing, and quarantined dormant Google sync (#1).
