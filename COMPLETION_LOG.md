# Completion Log — Bradel
Append entries here after every prompt ships. See CLAUDE.md for format.
---

## PROMPT #1 — Safe local links and unsaved-changes prompts
**Status:** ✅ Shipped
**Date:** 2026-12-16
**Commit:** 40c06ab
**Files changed:** electron/main.ts, electron/pathUtils.ts, electron/preload.ts, src/App.tsx, src/shared/types.ts, src/lib/unsaved.ts (new), tests/safety.test.ts (new)
**Notes:** Links to local files now open only pictures, PDFs and text files directly; other types show a warning with Show in Folder. Closing a tab with unsaved edits asks Save / Don't Save / Cancel; closing the window with unsaved edits warns. Also fixed a bug already on main: files passed at launch (double-click) opened as an inactive tab behind the welcome screen. Checked with 12 unit tests and a 16-step Playwright run against the built Electron app (native dialogs stubbed). Not tested on macOS or in a packaged installer.

## PROMPT #2 — Shrink the packaged app
**Status:** ✅ Shipped
**Date:** 2026-12-16
**Commit:** bf51035
**Files changed:** package.json, package-lock.json
**Notes:** app.asar held a second copy of libraries Vite already bundles (162 MB of node_modules). Moving them to devDependencies: app.asar 180 MB → 7.1 MB, Windows installer 130 MB → 95 MB (the remainder is the Electron runtime). Checked by packaging the Windows installer and launching the packaged app: callouts, Mermaid, code highlighting, KaTeX, tables, icons and the Inter font all render. Also checked live reload's single-file watcher on Windows: it survives atomic saves, so no change there; not tested on macOS. Not changed: the asset protocol still serves any path (offered as a follow-up).

## PROMPT #3 — Limit the asset server to images
**Status:** ✅ Shipped
**Date:** 2026-12-16
**Commit:** 6e6f3fb
**Files changed:** electron/main.ts, electron/pathUtils.ts, tests/safety.test.ts
**Notes:** bradel-asset:// now serves only existing image files (extension checked on the requested path and its real path); HTML export inlining uses the same rule. Checked with 4 new unit tests and in the built app: embedded images and screenshot chips load; .env, .md and the system hosts file return 404. Images with no file extension will no longer load.

## PROMPT #4 — Stop CI failing when no macOS runner is free
**Status:** ✅ Shipped
**Date:** 2026-12-16
**Commit:** 2831d9b
**Files changed:** .github/workflows/ci.yml
**Notes:** Red CI runs on main were all the macOS job never getting a hosted runner (cancelled after 15 minutes in the queue); Ubuntu and Windows passed each time. Removed macOS from the CI matrix since CI only runs OS-independent unit tests and a build. Release workflow unchanged; it still builds on macOS and can hit the same queue delay.

## PROMPT #5 — Release v1.0.1 (and stuck drop overlay)
**Status:** ✅ Shipped
**Date:** 2026-12-21
**Commit:** c167f31 (overlay fix), 1db3da5 (version bump)
**Files changed:** src/App.tsx, package.json, package-lock.json
**Notes:** The user's installed v1.0.0 predates the double-click fix, so files opened behind the welcome screen; publishing v1.0.1 ships it. While preparing the release the user hit a second bug: the drop overlay stuck on screen after a drag left the window or was cancelled, and it also showed for text drags. Fixed and included. Checked with a simulated-drag test in the built Electron app: the old code failed 3 of 7 checks (leave window, text drag, cancelled drag), the fix passes all 7. 16 unit tests pass.

## PROMPT #6 — Missing images: not-found boxes and Find images folder
**Status:** ✅ Shipped
**Date:** 2026-12-21
**Commit:** cc997a4
**Files changed:** electron/main.ts, electron/pathUtils.ts, electron/preload.ts, src/App.tsx, src/components/MarkdownView.tsx, src/lib/markdown.ts, src/shared/types.ts, src/styles/app.css, tests/missing-images.test.ts
**Notes:** Missing local images now show a "Screenshot not found" box and a banner with a count; "Find images folder…" lets the reader pick the folder (the image folder itself or its parent both work) and remembers it per document in prefs (imageFolders). Tested in the built app with a copy of the Exotherm critique that had no images beside it: 40 of 40 reported missing; after picking the folder all 25 embedded images loaded and the banner cleared; reopening the copy loaded them without asking. 26 unit tests pass. During testing the original critique folder moved from D:\exotherm-critique-2026-12-21-opus to D:\bondcraft-web-proof\exotherm-critique\2026-12-21_opus-5-6 (not by this session). Not released yet: needs a v1.0.2 tag to reach installers.

## PROMPT #7 — Release v1.0.2
**Status:** ✅ Shipped
**Date:** 2026-12-21
**Commit:** see the "Release 1.0.2" commit and tag v1.0.2
**Files changed:** package.json, package-lock.json
**Notes:** Publishes the missing-images feature (not-found boxes, banner, Find images folder…) in new installers via the v1.0.2 tag.
