# Gifscythe

**Version:** 0.2.0 (see `VERSION.md`)

Gifscythe is the *actual working product* — a portable desktop app around the
gifsicle engine with an XnConvert-inspired GUI and gifsicle terminal controls.
GIF is the only input format today. GIF output works without FFmpeg; the desktop
also offers GIF → APNG, animated WebP, MP4 and WebM with a suitable FFmpeg
executable. CLI and web remain GIF-only. Non-GIF input and cross-format
merge/explode remain open; the adopted product scope and current implementation
need the owner reconciliation recorded in `STATUS.md`.

This folder is the **working source code**. Reference material lives in the repo
root `reference_code/` (read-only).

Installation and current-branch Qt build instructions are in the repo root:
[`INSTALL.md`](../../INSTALL.md). The desktop verification checklist is
[`TESTING.md`](../../TESTING.md).

## Status (historical S9 snapshot, 2026-09-10)

The bullets in this section preserve the S9 evidence, not today's UI or format
availability. Current status and open safety findings are in `../../STATUS.md`
and `../../WORKLIST.md`.
- **Status register:** `../../STATUS.md` — the roll-up of everything this repo
  tracks, in four states. This file is the product-level summary; `STATUS.md` is
  the register and `COMPILED_AUDIT.md` is the per-finding detail.
- **0.1.0** — engine + control layer + CLI + full GUI (S4b retrofit + S7 polish).
- `COMPILED_AUDIT.md` §6 was **executed with evidence** (S4) and **rerun green
  on 2026-09-10 (S7)**: §6.A all green, §6.B green via the offscreen GUI
  harness (**324 checks, T1–T20**, measured in the S11 sandbox; 306 in S10),
  §6.E all green; `verify_audit.sh` → **30 PASS / 0 FAIL / 3 SKIP, exit 0**
  after S22 added the missing web regressions (**W4/W5**). E9 skipped in that run
  because the CI workflow change then awaited a `workflows`-scoped token — a
  blocker that is gone: since S24 E9 enforces byte-equality of the two workflow
  copies with no standing exception, and an agent session can push
  `.github/workflows/` (S18; re-verified S34). F1/F2 are the S9
  documentation gate; C9 is the S11 source-tree-purity gate.
- **Windows path proven under Wine + CI**: engine exe (`1.96 (Windows)`), CLI
  E2E with `C:\` paths + spaces, static-linked exes, honest exit codes; main
  green on both jobs (runs #23/#24), binaries banked on Release
  `snapshot-2026-09-07`.
- **S7 (2026-09-10): GUI settings persistence** (SettingsIO-backed
  `gifscythe.conf`, `GS_SETTINGS_PATH` override), **queue reorder** (Move
  Up/Down), **naming templates** (default `{name}_opt.gif` = the historical
  auto-name; collision runs refused), release-procedure doc
  (`docs/release/RELEASE_PROCEDURE.md`), `build_gifsicle.sh` shim removed
  (workflow now calls `build_engine.sh`).
- Remaining before **1.0.0**: clean-Windows windeployqt smoke (C4/D3/D4 —
  `docs/ci/README.md` §2), desktop probes (B5/B6/B14 — §3), owner
  decisions (two-way CLI pane, version). WebP/APNG output was deferred at that
  date; it arrived through FFmpeg in S45.

## Build and test
```bash
# Engine + CLI + unit tests (always works without Qt)
./build.sh

# Also build the Qt6 GUI (fails honestly if Qt6 is missing)
./build.sh --all

# Engine pipeline + CLI integration smoke tests
./scripts/test_engine.sh
./scripts/smoke_cli.sh

# Whole COMPILED_AUDIT §6 regression suite in one command
./scripts/verify_audit.sh

# Packaging NEGATIVE tests — an incomplete package must fail (audit U-02/U-14)
./scripts/test_package.sh

# Offscreen GUI harness (needs Qt6). The check count is printed by the
# harness itself; it is not restated here so it cannot go stale.
cmake -S . -B build-cmake -DCMAKE_BUILD_TYPE=Release
cmake --build build-cmake
QT_QPA_PLATFORM=offscreen ./build-cmake/test_gui_offscreen

# Packaging
./scripts/package_portable.sh                    # GUI required (fails closed)
./scripts/package_portable.sh --engine-cli-only   # headless package, on purpose
./scripts/package_system.sh                      # GUI required; system Qt runtime
./scripts/package_system.sh --engine-cli-only
# Add --windows when packaging .exe artifacts from a non-Windows host.
```

Both packagers clear their destination, stage privately, and publish only after all
required manifest entries are non-empty. `--engine-cli-only` always excludes GUI,
even if one is built. Portable Windows GUI packaging requires `windeployqt` and
key Qt DLL/plugin entries; real clean-Windows testing is still a release gate.
Linux GUI bundles currently require system Qt6, not a self-contained Qt runtime.

CLI `--run` with an explicit ordinary GIF output verifies a new or size/mtime-
changed non-empty regular file with a GIF87a/GIF89a signature; failures return 1
and name the output. This is not full decoding or transactional rollback.
Byte-identical rewrites within timestamp granularity conservatively fail.
Streaming stdout (`output = -`), frame-selector inputs like `#0`, `--info`, and
Explode keep their existing contracts.


Cross-compile the Windows engine (needs mingw-w64):
```bash
./scripts/build_engine.sh --windows
```

## Layout
```
working_code/gifscythe/
  src/
    core/   Qt-independent engine control layer (header-only):
              GifsicleSettings.h  Settings model
              GifsicleCommand.h   argv builder + shell-quoted toString()
              SettingsIO.h        load/save key=value + warnings
              EngineLocator.h     find gifsicle regardless of CWD
              ProcessRunner.h     argv exec, no shell (CreateProcessW on Windows)
              Validate.h          out-of-range / conflict warnings
              ExplodeVerify.h     explode frame verification (U-17)
              WinUnicode.h        Windows UTF-8 argv/env/path shims (U-07)
              version.h           from VERSION.md (GS_VERSION); committed
                                  fallback synced by build.sh — CMake
                                  generates its own copy in the build tree
                                  from build_support/version.h.in (U-15)
    cli/    main.cpp → gifscythe-cli
    qtui/   MainWindow (tabs + bottom bar) + SettingsPanel (Actions)
            + PreviewPanel (before/after) + DropListWidget (Qt6 GUI)
  scripts/  build_engine.sh, test_engine.sh, smoke_cli.sh, verify_audit.sh,
            test_unit_32bit_long.sh (unit suite on a 4-byte long, via zig),
            libc_parity/ (N-32: --bar = the wasm proof bar, --check = the probe),
            ci_gate.sh (push-vs-PR dedupe decision), lint_workflow.mjs (actionlint),
            package_*.sh
  release/  portable output per version
  tests/    unit tests + test_gui_offscreen.cpp (Qt6 offscreen harness)
  examples/ animation.conf
  VERSION.md
```

## Engine control layer
- A UI widget sets a field on `gs::Settings`.
- `gs::GifsicleCommand(s)` converts it into argv (for exec) and a shell-quoted
  CLI string (for the live pane). Execution never goes through a shell.
- `gifscythe-cli` loads a settings file, prints the command, and `--run`s it.

```bash
./build/gifscythe-cli examples/animation.conf
./build/gifscythe-cli examples/animation.conf --run
GS_ENGINE=/path/to/gifsicle ./build/gifscythe-cli examples/animation.conf --run
```

**Engine selection (GS-207, S17).** CLI `--engine PATH` has priority over
`GS_ENGINE`; otherwise a non-empty `GS_ENGINE` is an exact path relative to CWD,
not a PATH search. An invalid environment override exits 1 in print and run mode
with a named error, never silently selecting a bundled/PATH engine. Empty/unset
preserves automatic discovery. `--run` logs the selected source to stderr, leaving
binary stdout untouched. Explicit `--engine` in print mode still allows a
prospective path that does not yet exist; `--run` requires an executable file.
Windows file format/architecture is checked by process launch; launch failures
never cause a fallback. The shared GUI locator returns no engine for an invalid
environment override; the GUI itself was not re-tested in the S17 non-Qt sandbox.

Default GUI mode is **Batch** (one optimized file per input). **Merge** is an
explicit choice (concatenates animations).

## What the engine can do that this control layer does not model (U-75)

The layer is a *subset* of gifsicle on purpose: every control has to be
reachable from a conf file, the CLI and the GUI with identical argv. The list
below is what a user has to drop to the engine for, and why.

| Engine option | Modelled? | Why not |
|---|---|---|
| `--name TEXT` | no | It names the frame of the *next* input, so it only does something alongside per-frame positionals. `gifsicle.c:785-804` shows the interaction (`-E` vs `-e` also differs **only** when the input already carries name extensions). A single `name` field would be a footgun, so `-E` is offered and `--name` is not — the web checkbox says so in its tooltip, and the GUI checkbox is the same one control. |
| `--use-colormap`, `--transform-colormap`, `--change-color`, `--logical-screen`, `--background <index>` semantics, `--transparent-tolerant`, `--extension`, `--app-extension`, `--delete-extension` | no | colormap/extension surgery has no conf-file vocabulary yet; needs its own settings block rather than an extra string field. |
| `--crop L,T+WxH` with **negative** W/H (extend past the edge) | half | `0` (extend to edge) is modelled — measured accepted by 1.96 — but `Settings::crop_w/h` are `unsigned`, so `-2x-2` is unreachable. Widening the model to `int` touches every surface plus the Qt panel; tracked separately, and hand-written confs get a `negative value rejected` warning rather than a surprise. |
| `--optimize=…` per-frame (`-x`), `--each-extension` | no | per-frame state needs a frame list in the model, i.e. the same missing vocabulary as `--name`. |
| `--no-loopcount` | yes, as `loopcount = -2` | see `GS_LOOPCOUNT_ONCE`; play-once is the ABSENT extension, so it needed a sentinel, not a count. |

Rules of thumb this table follows: the layer never re-interprets what the engine
means (see `examples/animation.conf` for the mapping), and where a value would
be silently dropped it is refused with a warning instead — see `Validate.h`.

## Conf-file details worth knowing (S23)

- **Values are trimmed, so padding is quoted for you.** A `comment` or GUI state
  value with leading/trailing whitespace is written as a quoted string
  (`comment = "  (draft)  "`) and read back exactly; plain values are still
  written plain, so existing confs are untouched (audit DS-12). One documented
  consequence: a hand-written `comment = "hi"` now reads as `hi`.
- **Integers are parsed at their destination width.** A value too large for `int`
  (or for the `unsigned` geometry fields) warns and is left alone instead of
  wrapping — `loopcount = 4294967296` used to become `0` = "forever" (GS-206).
- **Sentinels, not guesses:** `threads = -1` means *say nothing to the engine*
  (single-threaded default) and `threads = 0` means *bare `-j`* (auto, 8);
  `loopcount = -2` is play once (`--no-loopcount`), `-1` unchanged, `0` forever,
  `1..65535` a count. `loopcount = 65536` warns: the engine wraps it to "forever"
  and exits 0.
- **Paths resolve against the conf's directory.** A relative path that only exists
  in the CWD still resolves — but it is named on stderr, and `--strict` refuses it,
  because the same conf must not mean two things depending on where you ran it
  (U-73).
- **`mode = explode` with no `output`** writes `<stem>_frame.NNN` in the CWD and
  says so (U-76). The desktop and web write beside the input; that difference is
  owner decision `OD-18`.
- **Engine discovery** asks the OS where the running binary lives, so a symlinked
  install still finds `gifsicle` next to the real executable (U-65), and prefers
  `release/current` over `release/<version>` in lockstep with the web server (U-66).

## GUI layout
- **Input** — add files or folders, drag and drop GIFs, reorder and sort the
  actual processing queue. `Filter` hides nonmatches without changing the job;
  the blue funnel menu removes matching or nonmatching entries **from the queue
  only**, never from disk. Its actions are disabled when the filter is empty.
  One thumbnail-size menu offers small, medium and large cells.
- **Actions** — collapsible action cards and one large Preview frame with
  **Before** / **After** tabs. The full GIF is fitted without cropping or
  stretching. **Apply setting preview** explicitly starts an asynchronous
  single-file GIF encode; selecting files and changing settings do not start
  one. The previous After is marked stale after a change until Apply is pressed.
  Play, Stop and Auto-play affect playback only. A successful conversion shows
  the verified output in After. Explode and non-GIF outputs are explicitly
  reported as unavailable for an in-app settings preview.
- **Output** — source or chosen folder, filename template and token picker,
  format and encoder settings, collision policy, folder-structure and
  same-format size safeguards, and verified files-on-disk. No Start index
  control is shown: new templates use a 1-based `{File Index}`. A legacy
  session or preset containing `start_index` keeps its saved numbering.
- **Status** — per-file results, honest progress, activity log and the
  read-only command preview. **Settings** and **About** hold configuration
  paths and the in-app guide. Convert and Stop are in the footer.
- The Windows desktop target uses the GUI subsystem, so double-clicking
  `gifscythe.exe` does not create a console window. Engine and preview
  subprocesses are also started with `CREATE_NO_WINDOW`/hidden startup flags,
  so gifsicle never opens a second console window beside the app. The same
  headless flag is used by the CLI process runner.
- **Session persistence (S7)** — Actions state + batch folder + name
  template are saved on close to `gifscythe.conf` in the standard app-config
  location (`%APPDATA%\Gifscythe\` on Windows); override the path with
  `GS_SETTINGS_PATH`. The queue and Save-as field are deliberately *not*
  restored. Corrupt files apply their valid keys and warn in the status bar.
- **Actions card stack (slice D, S43)** — the reference's Actions tab: one
  collapsible card per gifsicle operation group (`actionCard_0..7`) with fold,
  `-` (remove from the stack), `↺` (reset) and `Enabled`, over the same
  controls (same objectNames) as before; `Add action >`, `Actions [on/total]`
  and `Clear all` in the toolbar, and the counter in the tab title. A card that
  is removed or switched off contributes **nothing** to the generated command,
  and removing it never destroys its values — `Add action >` puts the same
  widgets back. The stack (with each disabled card's values) is saved to the
  session file and to every preset.
- **Output form & naming/collision/size-guard/encoder controls (slice E + N-61/N-63/N-64/N-65, S46)** —
  XnConvert-parity Output tab: `Source folder` vs designated `Folder` radios
  (`outputEdit` Save-as field removed per `OD-25 = a`), `Filename` template
  (`{Filename}_result` default, `{name}` alias preserved, Format owns extension
  per `OD-24 = a`) with a `{`-triggered scrolling token-completion popup and
  `▶` token-insert menu (`src/core/NameTemplate.h`), 1-based file numbering
  (legacy saved indices are retained), duplicate disambiguation (`_1`, `_2`,
  `OD-23`), `If an output file already exists` as a compact clickable button
  (`Ask each time ▼` when closed and `▲` when open, no Qt dropdown tail,
  modal Rename / Overwrite / Skip + `… all`), `Keep folder structure` checkbox
  (default ON, recreating nested subfolders under designated `Folder` while
  standalone files stay flat), `Discard result if larger than original (same
  format only)` checkbox (default OFF, enabled only when target format matches
  source format), and `Format ▸ Settings…` quality / frame-rate + FFmpeg
  location dialog (`N-65`). Quality is saved per codec; fps and loop currently
  share one setting across formats. Skipped existing files appear as rows in
  Status. Source-folder persistence and the promised per-format fps persistence
  have open S48 follow-ups; see `../../STATUS.md` rather than assuming every
  Output field round-trips correctly.
- Regression net: `tests/test_gui_offscreen.cpp` — T1–T38 plus `T30b` and the S23 desktop
  round-trip block. The runtime count is printed by the harness itself; it is
  greater than the source-site count because several groups loop. T21 (S31, finding N-10)
  asserts that a cancelled guarded Explode run preserves the previous frame set; T22–T24 (S36) are the behavioural cases for the three S35 patch
  rows — the U-72 cancel latch (idle cancel arms nothing, a cancelled run's
  completion consumes the latch, the NEXT genuine failure still surfaces), the
  U-70 non-ASCII `GS_ENGINE` path (preview must reach the engine), and the U-58
  mid-batch settings mutation (job 2 runs the batch-start snapshot, proven from
  the fixture's argv log), T26 (S37) the event-loop heartbeat: a 10 ms timer
  watches for UI-thread stalls across the five blocking waits U-12 names, using
  `tests/fake_engine_orphan_pipe.cpp` — a fixture whose forked child keeps the
  inherited pipes open after the parent is killed, i.e. the worst case a
  kill-first wait can face. In the S37 measurement the gaps were 0-11 ms against
  1000-5000 ms deadlines (with the target provably alive), so the row's
  freeze is not reachable through these sites; the leg bounds are half a
  deadline, so any future change that starts consuming them fails the harness.
  T31–T34 (S46) cover the Output tab end to end (`N-61` template + `{` popup +
  disambiguation + presets, `N-63` compact collision button + Ask/Skip/Rename/Overwrite
  + Keep folder structure nesting + Status tally rows, `N-64` same-format size
  guard, and `N-65` `Format ▸ Settings…` quality/fps + persistence).
  Last measured at **813 runtime checks, 0 failures** in S47 on locally built
  Qt 6.8.3 (697 in S46; 436 in S37). The figure rises with every added case,
  so read it as a measurement, not a target;
  324 in the S11 sandbox (Qt 6.4.2) before T21 existed, 306 in S10. Runs in CI
  and in any Qt6-equipped sandbox — and `scripts/build_qt6_local.sh` lets a
  sandbox with no Qt6 and no apt/root build one from source and run the
  harness there too (that is how the S36 figures above were measured).
- Cross-platform engine-probe fixtures: `tests/fake_engine_exit0.cpp` (CMake
  target `fake_engine_exit0`) — exits 0 without writing for T7;
  `tests/fake_engine_partial_failure.cpp` (CMake target
  `fake_engine_partial_failure`) — writes corrupt `-o` bytes then exits 7 for
  the U-59 failure-preservation regression; and
  `tests/fake_engine_argv_sleep.cpp` (CMake target `fake_engine_argv_sleep`) —
  slow and argv-logging for T22/T24: `GS_FAKE_ARGV_LOG` appends one TAB-joined
  argv line per run, `GS_FAKE_SLEEP_MS` (default 800) is the window in which
  Cancel can race a really-running process or a control can be mutated, and it
  copies its input to `-o` so the U-59 verification accepts it like real output.

## Versioning
0.1.0 remains the current version. The original roadmap put WebP/APNG after
the finished GIF product; output support arrived earlier, while non-GIF input
and broader conversion remain incomplete. **Do not call it 1.0.0 until the
UI/UX task and release criteria are done.**
