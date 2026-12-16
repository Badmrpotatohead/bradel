# Completion Log — Bradel
Append entries here after every prompt ships. See CLAUDE.md for format.
---

## PROMPT #1 — Safe local links and unsaved-changes prompts
**Status:** ✅ Shipped
**Date:** 2026-12-16
**Commit:** 40c06ab
**Files changed:** electron/main.ts, electron/pathUtils.ts, electron/preload.ts, src/App.tsx, src/shared/types.ts, src/lib/unsaved.ts (new), tests/safety.test.ts (new)
**Notes:** Links to local files now open only pictures, PDFs and text files directly; other types show a warning with Show in Folder. Closing a tab with unsaved edits asks Save / Don't Save / Cancel; closing the window with unsaved edits warns. Also fixed a bug already on main: files passed at launch (double-click) opened as an inactive tab behind the welcome screen. Checked with 12 unit tests and a 16-step Playwright run against the built Electron app (native dialogs stubbed). Not tested on macOS or in a packaged installer.
