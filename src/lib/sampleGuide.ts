export const SAMPLE_GUIDE_MARKDOWN = `# Bradel — Feature Guide

Bradel opens any local Markdown document with the visual parity of modern AI desktop apps: full local image loading, click-to-lightbox screenshots, callouts, diagrams, math, tables, and live file reload.

> [!IMPORTANT]
> Every embedded screenshot, linked image path, and even bare screenshot filenames cited in older critique notes can be clicked to open inside Bradel's built-in lightbox with zoom and keyboard stepping.

## Scorecard & Table Parity

| Dimension | Score | Verdict | Key Detail |
| :--- | :---: | :--- | :--- |
| Local Image Resolution | \`10.0 / 10\` | Unrestricted | Relative paths, Windows drive paths, and file URIs all load cleanly |
| Clickable Evidence | \`10.0 / 10\` | Instant lightbox | Click any image, link, or sidebar thumbnail; step with Left / Right arrows |
| Live Reload | \`9.8 / 10\` | Zero friction | Automatically refreshes when an AI agent updates the file on disk |
| Split & Source Editing | \`9.6 / 10\` | Fast edits | Press \`Ctrl+E\` to switch between Read, Split, and Source modes |

## Callouts

> [!NOTE]
> Use \`Ctrl+F\` to search inside the current document and jump between highlighted matches.

> [!TIP]
> Switch between standard (\`72ch\`) and wide reading layouts using the width toggle in the toolbar when inspecting dense tables.

> [!WARNING]
> If you have unsaved edits when an external agent updates the file on disk, Bradel pauses auto-reload and asks whether to keep your edits or load the newer file.

## Mermaid Diagrams

\`\`\`mermaid
flowchart LR
  A["Open .md File"] --> B["Resolve Local Assets"]
  B --> C["Render Full Markdown"]
  C --> D["Click Any Image or Link"]
  D --> E["Inspect in Lightbox"]
\`\`\`

## Code Blocks & Math

\`\`\`ts
export function greet(name: string): string {
  return \`Hello from \${name}\`;
}
\`\`\`

Inline math like $E = mc^2$ and display equations render crisply without breaking currency values like \\$5,000 or \$14.99:

$$
\\text{Score} = \\frac{1}{n} \\sum_{i=1}^{n} s_i
$$

## Keyboard Shortcuts

- **Open File:** \`Ctrl+O\`
- **New Document:** \`Ctrl+N\`
- **Save:** \`Ctrl+S\`
- **Find in Document:** \`Ctrl+F\`
- **Cycle Read / Split / Source:** \`Ctrl+E\`
- **Toggle Sidebar:** \`Ctrl+\\\`
- **Toggle Light / Dark:** \`Ctrl+Shift+D\`
- **Close Tab:** \`Ctrl+W\`
`;
