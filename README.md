# ProjectDocs

A modern, unified, distraction-free Markdown documentation studio built with pure static HTML, CSS, and vanilla JavaScript. Zero frameworks, zero external CDNs, and 100% offline-ready.

## Features

- **Unified Split-Pane Studio**: Sleek Linear / Notion / Obsidian-inspired layout with **Write**, **Split**, and **Preview** modes.
- **Dark & Light Themes**: Dark mode by default with a persistent Light mode toggle.
- **Responsive Mobile-First Design**: Collapsible desktop sidebar, smooth mobile drawer navigation, dedicated mobile `+ New Doc` & `+ Folder` actions, and full `100dvh` scrollable panes.
- **Global Instant Search**: Filter folders and documents in real time (`Ctrl+K` / `/`).
- **Smart Organization**: Color-coded folders (6 curated accent swatches), document accent dots, Pin/Star favorites, **All Docs** & **Pinned** views, word counts, and relative timestamps.
- **Built-in Markdown Toolbar & Safe Renderer**: Formatting toolbar (`H1`, `H2`, `Bold`, `Italic`, `Inline Code`, `Quote`, `Bullet List`, `Task Checkbox`, `Link`, `Horizontal Rule`), interactive `- [ ]` / `- [x]` checkboxes, fenced code blocks, and XSS-safe HTML rendering.
- **Live Editor Stats**: Real-time word count, character count, estimated reading time, and `Auto-saved` status indicator.
- **Backups & Exports**:
  - Export any document as `.md` or standalone `.html`
  - Export full workspace backups as `.json`
  - Import `.json` backups (Merge or Replace) or `.md` / `.txt` files directly as documents
- **Zero Native Browser Popups**: Clean inline modals and toast notifications (no `prompt()`, `alert()`, or `confirm()`).
- **Automatic `v4` Migration**: Existing `projectdocs_v4` data in `localStorage` is automatically migrated to `projectdocs_v5` (converting legacy rich text HTML to Markdown), while new visitors start with a ready-to-explore `"Getting Started"` workspace.

## Usage

1. Open `index.html` in any modern browser (or host statically on GitHub Pages).
2. Create folders and documents from the sidebar or mobile header.
3. Write in Markdown with live split preview, or switch to **Write** / **Preview** mode.
4. All changes auto-save locally in your browser's `localStorage`. Export `.json` backups anytime.

## Tech Stack

- Pure **HTML5**, **CSS3**, and **Vanilla JavaScript**
- Zero build step, zero external dependencies, works offline

---

MIT License
