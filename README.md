# Bradel

Fast, native desktop Markdown reader and light editor for **Windows** and **macOS**, built for reviewing AI-generated critiques, architecture plans, specs, and illustrated documentation without losing graphics or setting up a vault.

Named after the 18th-century flat-opening *Bradel* bookbinding style.

## Why Bradel

Code editors like VS Code open Markdown as raw text by default and block local images located outside an open workspace folder. Note apps like Obsidian expect files to live inside a dedicated vault. Bradel opens any `.md` file anywhere on disk with a double-click and renders it with full visual parity:

- **Unrestricted local images** — Relative paths, absolute Windows/macOS paths, and `file:///` links all load cleanly.
- **Click-to-lightbox evidence viewer** — Click any embedded image, linked screenshot, or thumbnail in the sidebar to inspect it full-screen with zoom, pan, keyboard stepping (`Left`/`Right`), path copy, and reveal in Explorer/Finder.
- **Smart companion screenshot auto-linking** — Even when older critiques cite a bare screenshot filename in inline code (like `` `08_loading.png` ``), Bradel checks sibling `evidence/`, `screenshots/`, `images/`, and `assets/` folders and turns matching citations into clickable screenshot chips automatically.
- **Full AI-artifact Markdown parity** — Styled GFM tables, GitHub alert callouts (`NOTE`, `TIP`, `IMPORTANT`, `WARNING`, `CAUTION`), syntax-highlighted code blocks with copy buttons, live Mermaid diagrams, KaTeX math (without mangling dollar prices), and slide carousels.
- **Live reload** — Watches open files on disk and refreshes cleanly whenever an AI agent updates them, pausing safely if you have unsaved local edits.
- **Read, Split, and Source editing** — Opens directly in Read mode, with one-click switching (`Ctrl+E` / `Cmd+E`) to live Split editing or raw Source editing and `Ctrl+S` / `Cmd+S` saving.
- **Export & navigation** — Multi-tab workspace, collapsible Outline + Images sidebar with heading scroll-spy, in-document Find (`Ctrl+F` / `Cmd+F`), light and dark themes, PDF export, and self-contained HTML export with all local images embedded.

## Install

Download the latest release for your platform from [GitHub Releases](https://github.com/Badmrpotatohead/bradel/releases):

- **Windows:** `Bradel-Setup-<version>-x64.exe` (installer with `.md` file associations) or `Bradel-Portable-<version>-x64.exe`
- **macOS (Apple Silicon):** `Bradel-<version>-arm64.dmg`
- **macOS (Intel):** `Bradel-<version>-x64.dmg`

## Keyboard Shortcuts

| Action | Windows | macOS |
| :--- | :--- | :--- |
| Open Markdown file | `Ctrl+O` | `Cmd+O` |
| New document | `Ctrl+N` | `Cmd+N` |
| Save changes | `Ctrl+S` | `Cmd+S` |
| Close tab | `Ctrl+W` | `Cmd+W` |
| Find in document | `Ctrl+F` | `Cmd+F` |
| Cycle Read / Split / Source | `Ctrl+E` | `Cmd+E` |
| Toggle sidebar | `Ctrl+\` | `Cmd+\` |
| Toggle light / dark theme | `Ctrl+Shift+D` | `Cmd+Shift+D` |
| Lightbox navigation / close | `Left` / `Right` / `Esc` | `Left` / `Right` / `Esc` |

## Development

```bash
npm install
npm test
npm run start
```

Package locally:

```bash
# Windows installer + portable
npm run package:win

# macOS DMG + ZIP (run on macOS)
npm run package:mac
```

## Signed Releases (GitHub Actions)

Pushing a version tag (for example `v1.0.0`) or running the **Release** workflow manually builds both Windows and macOS installers and publishes them to GitHub Releases.

To enable code signing and notarization, configure these repository secrets:

- **Windows (Azure Trusted Signing):**
  - `AZURE_TENANT_ID`
  - `AZURE_CLIENT_ID`
  - `AZURE_CLIENT_SECRET`
  - `AZURE_SIGNING_ENDPOINT` (e.g. `https://eus.codesigning.azure.net`)
  - `AZURE_SIGNING_ACCOUNT_NAME`
  - `AZURE_SIGNING_CERT_PROFILE_NAME`
- **macOS (Apple Developer ID + Notarization):**
  - `APPLE_CERT_P12_BASE64` (base64-encoded Developer ID Application `.p12`)
  - `APPLE_CERT_PASSWORD`
  - `APPLE_API_KEY_P8_BASE64` (base64-encoded App Store Connect API `.p8` key)
  - `APPLE_API_KEY_ID`
  - `APPLE_API_ISSUER` *(optional — omit for Apple Individual API Keys)*

If signing secrets are not configured (such as on forks), the workflow still builds and publishes unsigned artifacts cleanly.

## Companion Skills

Bradel pairs cleanly with [blind-critique](https://github.com/Badmrpotatohead/blind-critique) for reviewing AI-generated visual critiques of games, apps, and websites.

## License

MIT — © Sivants LLC
