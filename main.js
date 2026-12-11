// ProjectDocs Studio - main.js
// Pure static client-side Markdown workspace with localStorage persistence.

(() => {
  'use strict';

  const STORAGE_KEY = 'projectdocs_v5';
  const LEGACY_STORAGE_KEY = 'projectdocs_v4';
  const SWATCH_COLORS = [
    '#6366f1', // Indigo
    '#0ea5e9', // Sky
    '#10b981', // Emerald
    '#f59e0b', // Amber
    '#ec4899', // Rose
    '#8b5cf6'  // Violet
  ];

  const DEFAULT_STATE = {
    version: 5,
    theme: 'dark',
    viewMode: 'split',
    navView: 'folder',
    selectedFolder: null,
    selectedDoc: null,
    sidebarCollapsed: false,
    folders: {},
    docs: {}
  };

  let state = structuredCloneSafe(DEFAULT_STATE);
  let searchQuery = '';
  let saveTimer = null;
  let modalResolver = null;
  let modalSelectedColor = null;

  // DOM references
  const dom = {};

  function cacheDom() {
    const ids = [
      'app-shell',
      'sidebar-backdrop',
      'sidebar',
      'theme-toggle',
      'sidebar-close-btn',
      'search-input',
      'search-clear-btn',
      'search-kbd-hint',
      'view-all-btn',
      'count-all',
      'view-pinned-btn',
      'count-pinned',
      'add-folder-btn',
      'folders-list',
      'docs-section-title',
      'add-doc-btn',
      'docs-list',
      'sidebar-docs-empty',
      'export-workspace-btn',
      'import-btn',
      'import-file-input',
      'workspace',
      'sidebar-toggle-btn',
      'mobile-add-doc-btn',
      'mobile-add-folder-btn',
      'workspace-folder-badge',
      'workspace-folder-dot',
      'workspace-folder-name',
      'doc-header-controls',
      'mode-write-btn',
      'mode-split-btn',
      'mode-preview-btn',
      'doc-pin-btn',
      'doc-color-btn',
      'doc-color-preview',
      'download-md-btn',
      'download-html-btn',
      'doc-delete-btn',
      'workspace-empty',
      'empty-new-doc-btn',
      'empty-new-folder-btn',
      'doc-workspace',
      'doc-accent-dot',
      'doc-title-input',
      'md-toolbar',
      'editor-panes',
      'pane-write',
      'doc-editor',
      'pane-preview',
      'doc-preview',
      'workspace-footer',
      'stat-words',
      'stat-chars',
      'stat-readtime',
      'save-status',
      'save-status-text',
      'modal-overlay',
      'modal-dialog',
      'modal-title',
      'modal-message',
      'modal-form',
      'modal-input-wrap',
      'modal-input',
      'modal-color-wrap',
      'modal-swatches',
      'modal-color-reset',
      'modal-actions',
      'modal-cancel-btn',
      'modal-alt-btn',
      'modal-confirm-btn',
      'toast-container'
    ];
    for (const id of ids) {
      dom[toCamel(id)] = document.getElementById(id);
    }
  }

  function toCamel(str) {
    return str.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
  }

  function structuredCloneSafe(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function generateId(prefix = 'id') {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
    }
    return `${prefix}_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function sanitizeUrl(url) {
    const trimmed = String(url || '').trim();
    if (!trimmed) return '#';
    if (/^(https?:|mailto:|#|\/|\.\.?\/)/i.test(trimmed)) {
      return trimmed;
    }
    // Disallow javascript:, data:, vbscript:, etc.
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
      return '#';
    }
    return trimmed;
  }

  function isValidHexColor(color) {
    return typeof color === 'string' && /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(color.trim());
  }

  function slugifyFilename(name, fallback = 'document') {
    const cleaned = String(name || '')
      .trim()
      .replace(/[\\/:*?"<>|]+/g, '-')
      .replace(/\s+/g, ' ');
    return cleaned || fallback;
  }

  function countWords(text) {
    const trimmed = String(text || '').trim();
    if (!trimmed) return 0;
    return trimmed.split(/\s+/).length;
  }

  function formatReadTime(words) {
    if (words === 0) return '< 1 min read';
    const minutes = Math.ceil(words / 200);
    return minutes <= 1 ? '< 1 min read' : `${minutes} min read`;
  }

  function formatDateShort(ts) {
    if (!ts) return 'Just now';
    const diff = Date.now() - ts;
    if (diff < 60 * 1000) return 'Just now';
    if (diff < 60 * 60 * 1000) return `${Math.floor(diff / 60000)}m ago`;
    if (diff < 24 * 60 * 60 * 1000) return `${Math.floor(diff / 3600000)}h ago`;
    const d = new Date(ts);
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  }

  // Convert legacy Quill HTML from v4 into clean Markdown
  function htmlToMarkdown(html) {
    if (!html || typeof html !== 'string') return '';
    if (!/<[a-z][\s\S]*>/i.test(html)) return html;

    try {
      const parser = new DOMParser();
      const parsed = parser.parseFromString(html, 'text/html');

      function walkChildren(node) {
        let out = '';
        for (const child of node.childNodes) {
          out += walkNode(child);
        }
        return out;
      }

      function walkNode(node) {
        if (node.nodeType === Node.TEXT_NODE) {
          return node.textContent || '';
        }
        if (node.nodeType !== Node.ELEMENT_NODE) {
          return '';
        }

        const tag = node.tagName.toLowerCase();
        if (tag === 'br') return '\n';
        if (tag === 'hr') return '\n---\n\n';

        if (tag === 'pre') {
          const code = node.textContent || '';
          return `\n\`\`\`\n${code.replace(/\n$/, '')}\n\`\`\`\n\n`;
        }

        if (tag === 'code') {
          return `\`${node.textContent || ''}\``;
        }

        const inner = walkChildren(node);

        if (/^h[1-6]$/.test(tag)) {
          const level = Number(tag[1]);
          return `${'#'.repeat(level)} ${inner.trim()}\n\n`;
        }
        if (tag === 'p' || tag === 'div') {
          const trimmed = inner.replace(/\n+$/, '');
          return trimmed ? `${trimmed}\n\n` : '\n';
        }
        if (tag === 'strong' || tag === 'b') {
          return inner.trim() ? `**${inner}**` : '';
        }
        if (tag === 'em' || tag === 'i') {
          return inner.trim() ? `*${inner}*` : '';
        }
        if (tag === 's' || tag === 'del' || tag === 'strike') {
          return inner.trim() ? `~~${inner}~~` : '';
        }
        if (tag === 'a') {
          const href = node.getAttribute('href') || '';
          return href ? `[${inner || href}](${href})` : inner;
        }
        if (tag === 'blockquote') {
          const lines = inner.trim().split('\n').map(line => `> ${line}`);
          return `${lines.join('\n')}\n\n`;
        }
        if (tag === 'ul') {
          let listOut = '';
          for (const li of node.children) {
            if (li.tagName.toLowerCase() === 'li') {
              listOut += `- ${walkChildren(li).trim()}\n`;
            }
          }
          return `${listOut}\n`;
        }
        if (tag === 'ol') {
          let listOut = '';
          let idx = 1;
          for (const li of node.children) {
            if (li.tagName.toLowerCase() === 'li') {
              listOut += `${idx++}. ${walkChildren(li).trim()}\n`;
            }
          }
          return `${listOut}\n`;
        }
        return inner;
      }

      return walkChildren(parsed.body)
        .replace(/\n{3,}/g, '\n\n')
        .trim();
    } catch {
      return html;
    }
  }

  // Self-contained XSS-safe Markdown-to-HTML Renderer
  function renderInlineMarkdown(raw) {
    // Split out inline code spans so formatting never triggers inside `code`
    const parts = String(raw).split(/(`[^`\n]+`)/g);
    return parts
      .map((part, idx) => {
        if (idx % 2 === 1) {
          const codeText = part.slice(1, -1);
          return `<code>${escapeHtml(codeText)}</code>`;
        }
        let safe = escapeHtml(part);

        // Links: [label](url)
        safe = safe.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, url) => {
          const cleanUrl = sanitizeUrl(url.replace(/&amp;/g, '&'));
          return `<a href="${escapeHtml(cleanUrl)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
        });

        // Bold + Italic: ***text***
        safe = safe.replace(/\*\*\*([^*]+)\*\*\*/g, '<strong><em>$1</em></strong>');
        // Bold: **text** or __text__
        safe = safe.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
        safe = safe.replace(/(^|[^\w])__([^_]+)__(?=[^\w]|$)/g, '$1<strong>$2</strong>');
        // Italic: *text* or _text_
        safe = safe.replace(/\*([^*\n]+)\*/g, '<em>$1</em>');
        safe = safe.replace(/(^|[^\w])_([^_\n]+)_(?=[^\w]|$)/g, '$1<em>$2</em>');
        // Strikethrough: ~~text~~
        safe = safe.replace(/~~([^~]+)~~/g, '<del>$1</del>');

        return safe;
      })
      .join('');
  }

  function renderMarkdownBlocks(lines, baseLineOffset = 0, depth = 0) {
    const html = [];
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];

      // Blank line
      if (/^\s*$/.test(line)) {
        i++;
        continue;
      }

      // Fenced code block
      const fenceMatch = line.match(/^```([\w-]*)\s*$/);
      if (fenceMatch) {
        const lang = fenceMatch[1] || '';
        const codeLines = [];
        i++;
        while (i < lines.length && !/^```\s*$/.test(lines[i])) {
          codeLines.push(lines[i]);
          i++;
        }
        if (i < lines.length) i++; // consume closing fence
        const langHeader = lang ? `<div class="md-code-lang">${escapeHtml(lang)}</div>` : '';
        html.push(`<div class="md-codeblock">${langHeader}<pre><code>${escapeHtml(codeLines.join('\n'))}</code></pre></div>`);
        continue;
      }

      // Horizontal rule
      if (/^\s*(?:---+|\*\*\*+|___+)\s*$/.test(line)) {
        html.push('<hr>');
        i++;
        continue;
      }

      // Heading
      const headingMatch = line.match(/^(#{1,6})\s+(.+)$/);
      if (headingMatch) {
        const level = headingMatch[1].length;
        const text = headingMatch[2].replace(/\s+#+\s*$/, '');
        html.push(`<h${level}>${renderInlineMarkdown(text)}</h${level}>`);
        i++;
        continue;
      }

      // Blockquote
      if (/^\s*>\s?/.test(line)) {
        const quoteLines = [];
        const quoteStart = i;
        while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
          quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
          i++;
        }
        if (depth < 4) {
          html.push(`<blockquote>${renderMarkdownBlocks(quoteLines, baseLineOffset + quoteStart, depth + 1)}</blockquote>`);
        } else {
          html.push(`<blockquote><p>${quoteLines.map(renderInlineMarkdown).join('<br>')}</p></blockquote>`);
        }
        continue;
      }

      // Lists (unordered, ordered, or task checkboxes)
      const listInfo = parseListLine(line);
      if (listInfo) {
        const isOrdered = listInfo.type === 'ol';
        const isTaskList = listInfo.type === 'task';
        const tag = isOrdered ? 'ol' : 'ul';
        const listClass = isTaskList ? ' class="md-task-list"' : '';
        const itemsHtml = [];

        while (i < lines.length) {
          const item = parseListLine(lines[i]);
          if (!item) break;
          // Break if switching between ordered and unordered at top level
          if ((item.type === 'ol') !== isOrdered) break;

          const absoluteLine = baseLineOffset + i;
          if (item.type === 'task') {
            const checkedAttr = item.checked ? ' checked' : '';
            const checkedClass = item.checked ? ' is-checked' : '';
            itemsHtml.push(
              `<li class="md-task-item${checkedClass}">` +
              `<label class="md-task-label">` +
              `<input type="checkbox" class="md-task-checkbox" data-line="${absoluteLine}"${checkedAttr}>` +
              `<span>${renderInlineMarkdown(item.text)}</span>` +
              `</label></li>`
            );
          } else {
            itemsHtml.push(`<li>${renderInlineMarkdown(item.text)}</li>`);
          }
          i++;
        }

        html.push(`<${tag}${listClass}>${itemsHtml.join('')}</${tag}>`);
        continue;
      }

      // Paragraph
      const paraLines = [];
      while (
        i < lines.length &&
        !/^\s*$/.test(lines[i]) &&
        !/^```/.test(lines[i]) &&
        !/^\s*(?:---+|\*\*\*+|___+)\s*$/.test(lines[i]) &&
        !/^(#{1,6})\s+/.test(lines[i]) &&
        !/^\s*>\s?/.test(lines[i]) &&
        !parseListLine(lines[i])
      ) {
        paraLines.push(lines[i]);
        i++;
      }
      if (paraLines.length) {
        html.push(`<p>${paraLines.map(renderInlineMarkdown).join('<br>')}</p>`);
      }
    }

    return html.join('\n');
  }

  function parseListLine(line) {
    const taskMatch = line.match(/^\s*[-*+]\s+\[([ xX])\]\s+(.*)$/);
    if (taskMatch) {
      return {
        type: 'task',
        checked: taskMatch[1].toLowerCase() === 'x',
        text: taskMatch[2]
      };
    }
    const ulMatch = line.match(/^\s*[-*+]\s+(.*)$/);
    if (ulMatch) {
      return { type: 'ul', text: ulMatch[1] };
    }
    const olMatch = line.match(/^\s*\d+\.\s+(.*)$/);
    if (olMatch) {
      return { type: 'ol', text: olMatch[1] };
    }
    return null;
  }

  function renderMarkdown(markdownText) {
    const text = String(markdownText || '');
    if (!text.trim()) {
      return '<p class="markdown-empty-hint">Nothing to preview yet. Switch to Write or Split mode to start typing.</p>';
    }
    const lines = text.replace(/\r\n?/g, '\n').split('\n');
    return renderMarkdownBlocks(lines, 0, 0);
  }

  // Persistence, Migration & Seeding
  function saveStateNow() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      setSaveStatus(false);
    } catch {
      showToast('Could not save to localStorage (storage limit reached).', true);
    }
  }

  function scheduleSave() {
    setSaveStatus(true);
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveStateNow, 220);
  }

  function setSaveStatus(saving) {
    if (!dom.saveStatus || !dom.saveStatusText) return;
    dom.saveStatus.classList.toggle('is-saving', saving);
    dom.saveStatusText.textContent = saving ? 'Saving...' : 'Auto-saved';
  }

  function loadOrInitializeState() {
    const rawV5 = localStorage.getItem(STORAGE_KEY);
    if (rawV5) {
      try {
        const parsed = JSON.parse(rawV5);
        if (parsed && typeof parsed === 'object' && parsed.folders && parsed.docs) {
          state = normalizeState(parsed);
          applyQueryParams();
          return;
        }
      } catch {
        // Fall through to migration / seeding
      }
    }

    // Attempt migration from projectdocs_v4
    const rawV4 = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (rawV4) {
      try {
        const v4 = JSON.parse(rawV4);
        if (v4 && (Object.keys(v4.folders || {}).length > 0 || Object.keys(v4.docs || {}).length > 0)) {
          state = migrateFromV4(v4);
          saveStateNow();
          applyQueryParams();
          return;
        }
      } catch {
        // Fall through to starter seed
      }
    }

    // Fresh workspace seed
    seedStarterWorkspace();
    saveStateNow();
    applyQueryParams();
  }

  function normalizeState(raw) {
    const next = structuredCloneSafe(DEFAULT_STATE);
    next.theme = raw.theme === 'light' ? 'light' : 'dark';
    next.viewMode = ['write', 'split', 'preview'].includes(raw.viewMode) ? raw.viewMode : 'split';
    next.navView = ['folder', 'all', 'pinned'].includes(raw.navView) ? raw.navView : 'folder';
    next.sidebarCollapsed = Boolean(raw.sidebarCollapsed);

    const folders = {};
    const docs = {};

    for (const [fid, f] of Object.entries(raw.folders || {})) {
      if (!f || typeof f !== 'object') continue;
      folders[fid] = {
        id: fid,
        name: String(f.name || 'Untitled Folder'),
        color: isValidHexColor(f.color) ? f.color : null,
        docs: Array.isArray(f.docs) ? f.docs.filter(Boolean) : []
      };
    }

    const now = Date.now();
    for (const [did, d] of Object.entries(raw.docs || {})) {
      if (!d || typeof d !== 'object') continue;
      const folderId = d.folderId && folders[d.folderId] ? d.folderId : Object.keys(folders)[0] || null;
      if (!folderId) continue;
      docs[did] = {
        id: did,
        folderId,
        name: String(d.name || 'Untitled'),
        content: String(d.content || ''),
        color: isValidHexColor(d.color) ? d.color : null,
        pinned: Boolean(d.pinned),
        createdAt: Number(d.createdAt) || now,
        updatedAt: Number(d.updatedAt) || now
      };
      if (!folders[folderId].docs.includes(did)) {
        folders[folderId].docs.push(did);
      }
    }

    // Clean orphaned doc references in folder.docs
    for (const f of Object.values(folders)) {
      f.docs = f.docs.filter(did => Boolean(docs[did]));
    }

    next.folders = folders;
    next.docs = docs;

    next.selectedFolder = raw.selectedFolder && folders[raw.selectedFolder]
      ? raw.selectedFolder
      : Object.keys(folders)[0] || null;

    if (raw.selectedDoc && docs[raw.selectedDoc]) {
      next.selectedDoc = raw.selectedDoc;
    } else if (next.selectedFolder && folders[next.selectedFolder].docs.length) {
      next.selectedDoc = folders[next.selectedFolder].docs[0];
    } else {
      next.selectedDoc = Object.keys(docs)[0] || null;
    }

    return next;
  }

  function migrateFromV4(v4) {
    const migrated = structuredCloneSafe(DEFAULT_STATE);
    migrated.theme = v4.theme === 'light' ? 'light' : 'dark';
    const now = Date.now();

    for (const [fid, f] of Object.entries(v4.folders || {})) {
      if (!f) continue;
      migrated.folders[fid] = {
        id: fid,
        name: String(f.name || 'Untitled Folder'),
        color: isValidHexColor(f.color) ? f.color : null,
        docs: Array.isArray(f.docs) ? [...f.docs] : []
      };
    }

    for (const [did, d] of Object.entries(v4.docs || {})) {
      if (!d) continue;
      let folderId = d.folderId;
      if (!folderId || !migrated.folders[folderId]) {
        const firstFid = Object.keys(migrated.folders)[0];
        if (firstFid) {
          folderId = firstFid;
        } else {
          folderId = generateId('fld');
          migrated.folders[folderId] = { id: folderId, name: 'Imported', color: '#6366f1', docs: [] };
        }
      }
      migrated.docs[did] = {
        id: did,
        folderId,
        name: String(d.name || 'Untitled'),
        content: htmlToMarkdown(String(d.content || '')),
        color: isValidHexColor(d.color) ? d.color : null,
        pinned: false,
        createdAt: now,
        updatedAt: now
      };
      if (!migrated.folders[folderId].docs.includes(did)) {
        migrated.folders[folderId].docs.push(did);
      }
    }

    for (const f of Object.values(migrated.folders)) {
      f.docs = f.docs.filter(did => Boolean(migrated.docs[did]));
    }

    migrated.selectedFolder = v4.selectedFolder && migrated.folders[v4.selectedFolder]
      ? v4.selectedFolder
      : Object.keys(migrated.folders)[0] || null;

    if (migrated.selectedFolder && migrated.folders[migrated.selectedFolder].docs.length) {
      migrated.selectedDoc = migrated.folders[migrated.selectedFolder].docs[0];
    } else {
      migrated.selectedDoc = Object.keys(migrated.docs)[0] || null;
    }

    return migrated;
  }

  function seedStarterWorkspace() {
    const now = Date.now();
    const fid = generateId('fld');
    const welcomeId = generateId('doc');
    const quickId = generateId('doc');

    const welcomeContent = [
      '# Welcome to ProjectDocs',
      '',
      'A fast, distraction-free Markdown studio stored right in your browser. Zero accounts, zero trackers, and **100% offline-ready**.',
      '',
      '## Key Highlights',
      '',
      '- **Split, Write & Preview modes** — switch anytime from the top bar',
      '- **Instant global search** — press `Ctrl+K` or `/` to jump anywhere',
      '- **Interactive checklists** — click checkboxes right inside the preview pane',
      '- **Backups & exports** — export `.json` workspace backups or `.md` / `.html` files',
      '',
      '### Interactive Checklist',
      '',
      '- [x] Open ProjectDocs Studio',
      '- [ ] Try checking off this task in Preview or Split view',
      '- [ ] Create a folder with a custom accent color',
      '- [ ] Press `Ctrl+K` to search across all notes',
      '',
      '> Tip: Everything auto-saves locally as you type. Use **Export JSON** in the sidebar to back up your workspace anytime.',
      '',
      '### Code Block Example',
      '',
      '```js',
      'function greet(workspace) {',
      '  return `Hello from ${workspace}!`;',
      '}',
      '```',
      '',
      '---',
      '',
      'Made for clean thinking — edit or delete these starter notes whenever you are ready.'
    ].join('\n');

    const quickNotesContent = [
      '# Quick Notes',
      '',
      'Use this space as a fast scratchpad for ideas, snippets, or meeting notes.',
      '',
      '## Today',
      '',
      '- [ ] Draft project outline',
      '- [ ] Review architecture notes',
      '- [x] Switch between **Dark** and **Light** theme using the sidebar toggle',
      '',
      '## Useful Shortcuts',
      '',
      '1. `Ctrl + K` or `/` — Focus search',
      '2. `Ctrl + B` — Bold selected text',
      '3. `Ctrl + I` — Italicize selected text',
      '4. `Tab` — Indent two spaces in the editor'
    ].join('\n');

    state = structuredCloneSafe(DEFAULT_STATE);
    state.folders[fid] = {
      id: fid,
      name: 'Getting Started',
      color: '#6366f1',
      docs: [welcomeId, quickId]
    };
    state.docs[welcomeId] = {
      id: welcomeId,
      folderId: fid,
      name: 'Welcome to ProjectDocs',
      content: welcomeContent,
      color: '#6366f1',
      pinned: true,
      createdAt: now - 60000,
      updatedAt: now
    };
    state.docs[quickId] = {
      id: quickId,
      folderId: fid,
      name: 'Quick Notes',
      content: quickNotesContent,
      color: '#10b981',
      pinned: false,
      createdAt: now - 120000,
      updatedAt: now - 30000
    };
    state.selectedFolder = fid;
    state.selectedDoc = welcomeId;
  }

  function applyQueryParams() {
    const params = new URLSearchParams(window.location.search);
    const docParam = params.get('doc');
    const folderParam = params.get('folder');

    if (docParam && state.docs[docParam]) {
      state.selectedDoc = docParam;
      state.selectedFolder = state.docs[docParam].folderId;
      state.navView = 'folder';
    } else if (folderParam && state.folders[folderParam]) {
      state.selectedFolder = folderParam;
      state.navView = 'folder';
      const firstDoc = state.folders[folderParam].docs[0] || null;
      if (firstDoc) state.selectedDoc = firstDoc;
    }
  }

  // Theme & Sidebar Helpers
  function applyTheme() {
    document.documentElement.setAttribute('data-theme', state.theme);
  }

  function toggleTheme() {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    applyTheme();
    saveStateNow();
  }

  function isMobileViewport() {
    return window.matchMedia('(max-width: 860px)').matches;
  }

  function openMobileDrawer() {
    dom.sidebar.classList.add('mobile-open');
    dom.sidebarBackdrop.classList.add('visible');
  }

  function closeMobileDrawer() {
    dom.sidebar.classList.remove('mobile-open');
    dom.sidebarBackdrop.classList.remove('visible');
  }

  function toggleSidebar() {
    if (isMobileViewport()) {
      if (dom.sidebar.classList.contains('mobile-open')) {
        closeMobileDrawer();
      } else {
        openMobileDrawer();
      }
    } else {
      state.sidebarCollapsed = !state.sidebarCollapsed;
      dom.appShell.classList.toggle('sidebar-collapsed', state.sidebarCollapsed);
      saveStateNow();
    }
  }

  // Modal & Toast System (Zero prompt / confirm / alert)
  function openModal(options) {
    const {
      title = 'Action',
      message = '',
      showInput = false,
      inputValue = '',
      inputPlaceholder = '',
      showColors = false,
      selectedColor = null,
      confirmLabel = 'Confirm',
      confirmDanger = false,
      altLabel = ''
    } = options;

    dom.modalTitle.textContent = title;

    if (message) {
      dom.modalMessage.textContent = message;
      dom.modalMessage.hidden = false;
    } else {
      dom.modalMessage.hidden = true;
    }

    if (showInput) {
      dom.modalInputWrap.hidden = false;
      dom.modalInput.value = inputValue;
      dom.modalInput.placeholder = inputPlaceholder;
    } else {
      dom.modalInputWrap.hidden = true;
      dom.modalInput.value = '';
    }

    modalSelectedColor = isValidHexColor(selectedColor) ? selectedColor : null;
    if (showColors) {
      dom.modalColorWrap.hidden = false;
      renderModalSwatches();
    } else {
      dom.modalColorWrap.hidden = true;
    }

    dom.modalConfirmBtn.textContent = confirmLabel;
    dom.modalConfirmBtn.className = `btn ${confirmDanger ? 'btn-danger' : 'btn-primary'}`;

    if (altLabel) {
      dom.modalAltBtn.textContent = altLabel;
      dom.modalAltBtn.hidden = false;
    } else {
      dom.modalAltBtn.hidden = true;
    }

    dom.modalOverlay.hidden = false;

    setTimeout(() => {
      if (showInput) {
        dom.modalInput.focus();
        dom.modalInput.select();
      } else {
        dom.modalConfirmBtn.focus();
      }
    }, 10);

    return new Promise(resolve => {
      modalResolver = resolve;
    });
  }

  function renderModalSwatches() {
    dom.modalSwatches.innerHTML = '';
    for (const color of SWATCH_COLORS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `swatch-btn${modalSelectedColor === color ? ' selected' : ''}`;
      btn.style.background = color;
      btn.title = color;
      btn.setAttribute('aria-label', `Select color ${color}`);
      btn.addEventListener('click', () => {
        modalSelectedColor = color;
        renderModalSwatches();
      });
      dom.modalSwatches.appendChild(btn);
    }
  }

  function closeModal(action = 'cancel') {
    if (dom.modalOverlay.hidden) return;
    dom.modalOverlay.hidden = true;
    const resolve = modalResolver;
    modalResolver = null;
    if (resolve) {
      resolve({
        action,
        value: dom.modalInput.value,
        color: modalSelectedColor
      });
    }
  }

  function showToast(message, isError = false) {
    const toast = document.createElement('div');
    toast.className = `toast${isError ? ' toast-error' : ''}`;
    toast.textContent = message;
    dom.toastContainer.appendChild(toast);
    requestAnimationFrame(() => toast.classList.add('visible'));
    setTimeout(() => {
      toast.classList.remove('visible');
      setTimeout(() => toast.remove(), 220);
    }, 2600);
  }

  // CRUD Operations
  async function promptCreateFolder() {
    const res = await openModal({
      title: 'New Folder',
      showInput: true,
      inputPlaceholder: 'Folder name (e.g. Architecture, Sprint Notes)',
      showColors: true,
      selectedColor: SWATCH_COLORS[0],
      confirmLabel: 'Create Folder'
    });
    if (res.action !== 'confirm') return;
    const name = res.value.trim();
    if (!name) {
      showToast('Folder name cannot be empty.', true);
      return;
    }
    const fid = generateId('fld');
    state.folders[fid] = {
      id: fid,
      name,
      color: res.color,
      docs: []
    };
    state.navView = 'folder';
    state.selectedFolder = fid;
    saveStateNow();
    renderAll();
    showToast(`Created folder "${name}"`);
  }

  async function promptEditFolder(fid) {
    const folder = state.folders[fid];
    if (!folder) return;
    const res = await openModal({
      title: 'Edit Folder',
      showInput: true,
      inputValue: folder.name,
      inputPlaceholder: 'Folder name',
      showColors: true,
      selectedColor: folder.color,
      confirmLabel: 'Save Changes'
    });
    if (res.action !== 'confirm') return;
    const name = res.value.trim();
    if (!name) {
      showToast('Folder name cannot be empty.', true);
      return;
    }
    folder.name = name;
    folder.color = res.color;
    saveStateNow();
    renderAll();
    showToast('Folder updated');
  }

  async function promptDeleteFolder(fid) {
    const folder = state.folders[fid];
    if (!folder) return;
    const docCount = folder.docs.length;
    const res = await openModal({
      title: 'Delete Folder',
      message: docCount
        ? `Delete "${folder.name}" and its ${docCount} ${docCount === 1 ? 'document' : 'documents'}? This cannot be undone.`
        : `Delete empty folder "${folder.name}"?`,
      confirmLabel: 'Delete Folder',
      confirmDanger: true
    });
    if (res.action !== 'confirm') return;

    for (const did of folder.docs) {
      delete state.docs[did];
      if (state.selectedDoc === did) state.selectedDoc = null;
    }
    delete state.folders[fid];

    if (state.selectedFolder === fid) {
      state.selectedFolder = Object.keys(state.folders)[0] || null;
    }
    if (!state.selectedDoc) {
      const fallbackFolder = state.selectedFolder && state.folders[state.selectedFolder];
      state.selectedDoc = fallbackFolder && fallbackFolder.docs[0]
        ? fallbackFolder.docs[0]
        : Object.keys(state.docs)[0] || null;
    }

    saveStateNow();
    renderAll();
    showToast(`Deleted "${folder.name}"`);
  }

  function ensureTargetFolder() {
    if (state.selectedFolder && state.folders[state.selectedFolder]) {
      return state.selectedFolder;
    }
    const firstFid = Object.keys(state.folders)[0];
    if (firstFid) return firstFid;

    const fid = generateId('fld');
    state.folders[fid] = {
      id: fid,
      name: 'General',
      color: SWATCH_COLORS[0],
      docs: []
    };
    state.selectedFolder = fid;
    return fid;
  }

  async function promptCreateDoc() {
    const targetFolderId = ensureTargetFolder();
    const targetFolder = state.folders[targetFolderId];
    const res = await openModal({
      title: 'New Document',
      message: `Creating in "${targetFolder.name}"`,
      showInput: true,
      inputPlaceholder: 'Document title',
      showColors: true,
      selectedColor: targetFolder.color || null,
      confirmLabel: 'Create Document'
    });
    if (res.action !== 'confirm') return;
    const name = res.value.trim() || 'Untitled Document';
    const did = generateId('doc');
    const now = Date.now();

    state.docs[did] = {
      id: did,
      folderId: targetFolderId,
      name,
      content: `# ${name}\n\n`,
      color: res.color,
      pinned: state.navView === 'pinned',
      createdAt: now,
      updatedAt: now
    };
    targetFolder.docs.unshift(did);
    state.selectedFolder = targetFolderId;
    if (state.navView !== 'all' && state.navView !== 'pinned') {
      state.navView = 'folder';
    }
    state.selectedDoc = did;
    saveStateNow();
    renderAll();

    if (isMobileViewport()) closeMobileDrawer();
    if (state.viewMode === 'preview') setViewMode('split');
    setTimeout(() => {
      if (dom.docEditor && !dom.docWorkspace.hidden) {
        dom.docEditor.focus();
        dom.docEditor.setSelectionRange(dom.docEditor.value.length, dom.docEditor.value.length);
      }
    }, 30);
    showToast(`Created "${name}"`);
  }

  async function promptRenameDoc(did) {
    const doc = state.docs[did];
    if (!doc) return;
    const res = await openModal({
      title: 'Rename Document',
      showInput: true,
      inputValue: doc.name,
      inputPlaceholder: 'Document title',
      confirmLabel: 'Rename'
    });
    if (res.action !== 'confirm') return;
    const name = res.value.trim();
    if (!name) {
      showToast('Document title cannot be empty.', true);
      return;
    }
    doc.name = name;
    doc.updatedAt = Date.now();
    saveStateNow();
    renderAll();
  }

  async function promptDocColor(did) {
    const doc = state.docs[did];
    if (!doc) return;
    const res = await openModal({
      title: 'Document Accent Color',
      message: `Choose an accent dot for "${doc.name}".`,
      showColors: true,
      selectedColor: doc.color,
      confirmLabel: 'Apply Color'
    });
    if (res.action !== 'confirm') return;
    doc.color = res.color;
    saveStateNow();
    renderAll();
  }

  async function promptDeleteDoc(did) {
    const doc = state.docs[did];
    if (!doc) return;
    const res = await openModal({
      title: 'Delete Document',
      message: `Delete "${doc.name}"? This action cannot be undone.`,
      confirmLabel: 'Delete',
      confirmDanger: true
    });
    if (res.action !== 'confirm') return;

    const folder = state.folders[doc.folderId];
    if (folder) {
      folder.docs = folder.docs.filter(id => id !== did);
    }
    delete state.docs[did];

    if (state.selectedDoc === did) {
      const visible = getVisibleDocs();
      state.selectedDoc = visible[0] ? visible[0].id : null;
    }

    saveStateNow();
    renderAll();
    showToast(`Deleted "${doc.name}"`);
  }

  function togglePinDoc(did) {
    const doc = state.docs[did];
    if (!doc) return;
    doc.pinned = !doc.pinned;
    saveStateNow();
    renderAll();
    showToast(doc.pinned ? 'Pinned document' : 'Unpinned document');
  }

  function selectDoc(did) {
    const doc = state.docs[did];
    if (!doc) return;
    state.selectedDoc = did;
    if (state.navView === 'folder') {
      state.selectedFolder = doc.folderId;
    }
    saveStateNow();
    renderAll();
    if (isMobileViewport()) {
      closeMobileDrawer();
    }
  }

  function selectFolder(fid) {
    if (!state.folders[fid]) return;
    state.navView = 'folder';
    state.selectedFolder = fid;
    const folderDocs = state.folders[fid].docs;
    if (!state.selectedDoc || !folderDocs.includes(state.selectedDoc)) {
      state.selectedDoc = folderDocs[0] || null;
    }
    saveStateNow();
    renderAll();
  }

  function setNavView(view) {
    state.navView = view;
    saveStateNow();
    renderAll();
  }

  function setViewMode(mode) {
    if (!['write', 'split', 'preview'].includes(mode)) return;
    state.viewMode = mode;
    saveStateNow();
    renderWorkspaceMode();
  }

  // Querying & Filtering
  function getVisibleDocs() {
    const q = searchQuery.trim().toLowerCase();
    let docs = Object.values(state.docs);

    if (q) {
      docs = docs.filter(doc => {
        const folderName = (state.folders[doc.folderId]?.name || '').toLowerCase();
        return (
          doc.name.toLowerCase().includes(q) ||
          doc.content.toLowerCase().includes(q) ||
          folderName.includes(q)
        );
      });
      return docs.sort((a, b) => (Number(b.pinned) - Number(a.pinned)) || (b.updatedAt - a.updatedAt));
    }

    if (state.navView === 'pinned') {
      return docs
        .filter(d => d.pinned)
        .sort((a, b) => b.updatedAt - a.updatedAt);
    }

    if (state.navView === 'all') {
      return docs.sort((a, b) => (Number(b.pinned) - Number(a.pinned)) || (b.updatedAt - a.updatedAt));
    }

    const folder = state.selectedFolder && state.folders[state.selectedFolder];
    if (!folder) return [];
    const folderDocs = folder.docs.map(did => state.docs[did]).filter(Boolean);
    return folderDocs.sort((a, b) => Number(b.pinned) - Number(a.pinned));
  }

  // Rendering
  function renderAll() {
    applyTheme();
    dom.appShell.classList.toggle('sidebar-collapsed', Boolean(state.sidebarCollapsed));
    renderSmartViews();
    renderFolders();
    renderDocsList();
    renderWorkspace();
  }

  function renderSmartViews() {
    const allDocs = Object.values(state.docs);
    const pinnedCount = allDocs.filter(d => d.pinned).length;
    dom.countAll.textContent = String(allDocs.length);
    dom.countPinned.textContent = String(pinnedCount);

    const isSearching = searchQuery.trim().length > 0;
    dom.viewAllBtn.classList.toggle('active', !isSearching && state.navView === 'all');
    dom.viewPinnedBtn.classList.toggle('active', !isSearching && state.navView === 'pinned');
  }

  function renderFolders() {
    dom.foldersList.innerHTML = '';
    const q = searchQuery.trim().toLowerCase();
    const folders = Object.values(state.folders).filter(f =>
      !q || f.name.toLowerCase().includes(q)
    );

    if (folders.length === 0) {
      const li = document.createElement('li');
      li.className = 'sidebar-docs-empty';
      li.textContent = q ? 'No matching folders' : 'No folders yet';
      dom.foldersList.appendChild(li);
      return;
    }

    for (const folder of folders) {
      const li = document.createElement('li');
      li.className = 'folder-item';
      const isSelected = !q && state.navView === 'folder' && state.selectedFolder === folder.id;
      if (isSelected) li.classList.add('active');
      li.tabIndex = 0;

      li.addEventListener('click', () => selectFolder(folder.id));
      li.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          selectFolder(folder.id);
        }
      });

      const dot = document.createElement('span');
      dot.className = 'folder-color-dot';
      if (folder.color) dot.style.background = folder.color;

      const name = document.createElement('span');
      name.className = 'folder-name';
      name.textContent = folder.name;

      const count = document.createElement('span');
      count.className = 'count-pill';
      count.textContent = String(folder.docs.length);

      const actions = document.createElement('span');
      actions.className = 'folder-item-actions';

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'mini-action-btn';
      editBtn.title = 'Rename or change color';
      editBtn.setAttribute('aria-label', `Edit folder ${folder.name}`);
      editBtn.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>';
      editBtn.addEventListener('click', e => {
        e.stopPropagation();
        promptEditFolder(folder.id);
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'mini-action-btn danger';
      delBtn.title = 'Delete folder';
      delBtn.setAttribute('aria-label', `Delete folder ${folder.name}`);
      delBtn.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>';
      delBtn.addEventListener('click', e => {
        e.stopPropagation();
        promptDeleteFolder(folder.id);
      });

      actions.append(editBtn, delBtn);
      li.append(dot, name, actions, count);
      dom.foldersList.appendChild(li);
    }
  }

  function renderDocsList() {
    dom.docsList.innerHTML = '';
    const q = searchQuery.trim();
    const docs = getVisibleDocs();

    if (q) {
      dom.docsSectionTitle.textContent = `Search Results (${docs.length})`;
    } else if (state.navView === 'all') {
      dom.docsSectionTitle.textContent = 'All Documents';
    } else if (state.navView === 'pinned') {
      dom.docsSectionTitle.textContent = 'Pinned';
    } else {
      const folder = state.selectedFolder && state.folders[state.selectedFolder];
      dom.docsSectionTitle.textContent = folder ? folder.name : 'Documents';
    }

    if (docs.length === 0) {
      dom.sidebarDocsEmpty.hidden = false;
      dom.sidebarDocsEmpty.textContent = q
        ? 'No documents match your search.'
        : state.navView === 'pinned'
          ? 'No pinned documents yet.'
          : 'No documents here yet. Click + New Doc to create one.';
      return;
    }

    dom.sidebarDocsEmpty.hidden = true;
    const showFolderTag = Boolean(q) || state.navView !== 'folder';

    for (const doc of docs) {
      const li = document.createElement('li');
      li.className = `doc-item${state.selectedDoc === doc.id ? ' active' : ''}`;
      li.tabIndex = 0;

      li.addEventListener('click', () => selectDoc(doc.id));
      li.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          selectDoc(doc.id);
        }
      });

      const top = document.createElement('div');
      top.className = 'doc-item-top';

      if (doc.color) {
        const dot = document.createElement('span');
        dot.className = 'doc-item-dot';
        dot.style.background = doc.color;
        top.appendChild(dot);
      }

      const title = document.createElement('span');
      title.className = 'doc-item-title';
      title.textContent = doc.name || 'Untitled';
      top.appendChild(title);

      const actions = document.createElement('div');
      actions.className = 'doc-item-actions';

      const hoverActions = document.createElement('div');
      hoverActions.className = 'doc-item-hover-actions';

      const colorBtn = document.createElement('button');
      colorBtn.type = 'button';
      colorBtn.className = 'mini-action-btn';
      colorBtn.title = 'Accent color';
      colorBtn.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="7"/></svg>';
      colorBtn.addEventListener('click', e => {
        e.stopPropagation();
        promptDocColor(doc.id);
      });

      const renameBtn = document.createElement('button');
      renameBtn.type = 'button';
      renameBtn.className = 'mini-action-btn';
      renameBtn.title = 'Rename';
      renameBtn.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>';
      renameBtn.addEventListener('click', e => {
        e.stopPropagation();
        promptRenameDoc(doc.id);
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'mini-action-btn danger';
      delBtn.title = 'Delete';
      delBtn.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>';
      delBtn.addEventListener('click', e => {
        e.stopPropagation();
        promptDeleteDoc(doc.id);
      });

      hoverActions.append(colorBtn, renameBtn, delBtn);

      const pinBtn = document.createElement('button');
      pinBtn.type = 'button';
      pinBtn.className = `mini-action-btn${doc.pinned ? ' pinned' : ''}`;
      pinBtn.title = doc.pinned ? 'Unpin' : 'Pin';
      pinBtn.innerHTML = `<svg width="12" height="12" viewBox="0 0 24 24" fill="${doc.pinned ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`;
      pinBtn.addEventListener('click', e => {
        e.stopPropagation();
        togglePinDoc(doc.id);
      });

      actions.append(hoverActions, pinBtn);
      top.appendChild(actions);

      const meta = document.createElement('div');
      meta.className = 'doc-item-meta';

      const words = countWords(doc.content);
      const wordSpan = document.createElement('span');
      wordSpan.textContent = `${words} ${words === 1 ? 'word' : 'words'}`;

      const dateSpan = document.createElement('span');
      dateSpan.textContent = formatDateShort(doc.updatedAt);

      meta.append(wordSpan, document.createTextNode('·'), dateSpan);

      if (showFolderTag && state.folders[doc.folderId]) {
        const fTag = document.createElement('span');
        fTag.className = 'doc-item-folder-tag';
        fTag.textContent = state.folders[doc.folderId].name;
        meta.appendChild(fTag);
      }

      li.append(top, meta);
      dom.docsList.appendChild(li);
    }
  }

  function renderWorkspace() {
    const doc = state.selectedDoc && state.docs[state.selectedDoc];
    if (!doc) {
      dom.workspaceEmpty.hidden = false;
      dom.docWorkspace.hidden = true;
      dom.docHeaderControls.hidden = true;
      dom.workspaceFolderBadge.hidden = true;
      document.title = 'ProjectDocs • Studio';
      return;
    }

    dom.workspaceEmpty.hidden = true;
    dom.docWorkspace.hidden = false;
    dom.docHeaderControls.hidden = false;

    const folder = state.folders[doc.folderId];
    if (folder) {
      dom.workspaceFolderBadge.hidden = false;
      dom.workspaceFolderName.textContent = folder.name;
      dom.workspaceFolderDot.style.background = folder.color || 'var(--accent)';
    } else {
      dom.workspaceFolderBadge.hidden = true;
    }

    document.title = `${doc.name || 'Untitled'} • ProjectDocs`;

    if (dom.docTitleInput.value !== doc.name) {
      dom.docTitleInput.value = doc.name;
    }
    if (dom.docEditor.value !== doc.content) {
      dom.docEditor.value = doc.content;
    }

    if (doc.color) {
      dom.docAccentDot.hidden = false;
      dom.docAccentDot.style.background = doc.color;
      dom.docColorPreview.style.background = doc.color;
    } else {
      dom.docAccentDot.hidden = true;
      dom.docColorPreview.style.background = 'var(--text-muted)';
    }

    dom.docPinBtn.classList.toggle('active', Boolean(doc.pinned));
    const pinSvg = dom.docPinBtn.querySelector('svg');
    if (pinSvg) pinSvg.setAttribute('fill', doc.pinned ? 'currentColor' : 'none');
    dom.docPinBtn.title = doc.pinned ? 'Unpin document' : 'Pin document';

    renderWorkspaceMode();
    renderPreviewAndStats(doc.content);
  }

  function renderWorkspaceMode() {
    const mode = state.viewMode || 'split';
    dom.editorPanes.setAttribute('data-mode', mode);
    dom.modeWriteBtn.classList.toggle('active', mode === 'write');
    dom.modeSplitBtn.classList.toggle('active', mode === 'split');
    dom.modePreviewBtn.classList.toggle('active', mode === 'preview');
    dom.mdToolbar.hidden = mode === 'preview';
  }

  function renderPreviewAndStats(content) {
    dom.docPreview.innerHTML = renderMarkdown(content);
    const words = countWords(content);
    const chars = String(content || '').length;
    dom.statWords.textContent = `${words.toLocaleString()} ${words === 1 ? 'word' : 'words'}`;
    dom.statChars.textContent = `${chars.toLocaleString()} ${chars === 1 ? 'char' : 'chars'}`;
    dom.statReadtime.textContent = formatReadTime(words);
  }

  // Editor & Markdown Toolbar
  function applyToolbarAction(action) {
    const doc = state.selectedDoc && state.docs[state.selectedDoc];
    if (!doc) return;

    if (state.viewMode === 'preview') {
      setViewMode('split');
    }

    const el = dom.docEditor;
    const text = el.value;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const selected = text.slice(start, end);

    const wrapSelection = (prefix, suffix, placeholder) => {
      const inner = selected || placeholder;
      const replacement = `${prefix}${inner}${suffix}`;
      el.setRangeText(replacement, start, end, 'select');
      if (!selected) {
        el.setSelectionRange(start + prefix.length, start + prefix.length + placeholder.length);
      } else {
        el.setSelectionRange(start + replacement.length, start + replacement.length);
      }
    };

    const prefixLines = prefix => {
      const lineStart = text.lastIndexOf('\n', start - 1) + 1;
      const rawLineEnd = text.indexOf('\n', end);
      const lineEnd = rawLineEnd === -1 ? text.length : rawLineEnd;
      const block = text.slice(lineStart, lineEnd);
      const lines = block.split('\n');
      const allPrefixed = lines.every(l => l.startsWith(prefix));
      const updated = lines
        .map(l => (allPrefixed ? l.slice(prefix.length) : `${prefix}${l}`))
        .join('\n');
      el.setRangeText(updated, lineStart, lineEnd, 'end');
    };

    switch (action) {
      case 'h1':
        prefixLines('# ');
        break;
      case 'h2':
        prefixLines('## ');
        break;
      case 'bold':
        wrapSelection('**', '**', 'bold text');
        break;
      case 'italic':
        wrapSelection('*', '*', 'italic text');
        break;
      case 'code':
        wrapSelection('`', '`', 'code');
        break;
      case 'quote':
        prefixLines('> ');
        break;
      case 'ul':
        prefixLines('- ');
        break;
      case 'task':
        prefixLines('- [ ] ');
        break;
      case 'link': {
        if (selected) {
          const replacement = `[${selected}](https://)`;
          el.setRangeText(replacement, start, end, 'select');
          const urlStart = start + selected.length + 3;
          el.setSelectionRange(urlStart, urlStart + 8);
        } else {
          const replacement = '[link text](https://)';
          el.setRangeText(replacement, start, end, 'select');
          el.setSelectionRange(start + 1, start + 10);
        }
        break;
      }
      case 'hr': {
        const needsLeadingNewline = start > 0 && text[start - 1] !== '\n';
        const snippet = `${needsLeadingNewline ? '\n' : ''}\n---\n\n`;
        el.setRangeText(snippet, start, end, 'end');
        break;
      }
      default:
        break;
    }

    el.focus();
    handleEditorInput();
  }

  function handleEditorInput() {
    const doc = state.selectedDoc && state.docs[state.selectedDoc];
    if (!doc) return;
    doc.content = dom.docEditor.value;
    doc.updatedAt = Date.now();
    renderPreviewAndStats(doc.content);
    renderDocsList();
    scheduleSave();
  }

  function handleTitleInput() {
    const doc = state.selectedDoc && state.docs[state.selectedDoc];
    if (!doc) return;
    doc.name = dom.docTitleInput.value;
    doc.updatedAt = Date.now();
    document.title = `${doc.name || 'Untitled'} • ProjectDocs`;
    renderDocsList();
    scheduleSave();
  }

  function handleCheckboxToggle(lineIndex, checked) {
    const doc = state.selectedDoc && state.docs[state.selectedDoc];
    if (!doc || Number.isNaN(lineIndex)) return;
    const lines = doc.content.replace(/\r\n?/g, '\n').split('\n');
    const target = lines[lineIndex];
    if (typeof target !== 'string') return;

    const updated = target.replace(/^(\s*[-*+]\s+\[)[ xX](\])/, `$1${checked ? 'x' : ' '}$2`);
    if (updated === target) return;

    lines[lineIndex] = updated;
    doc.content = lines.join('\n');
    doc.updatedAt = Date.now();
    dom.docEditor.value = doc.content;
    renderPreviewAndStats(doc.content);
    renderDocsList();
    scheduleSave();
  }

  // Exports & Imports
  function triggerDownload(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    setTimeout(() => {
      link.remove();
      URL.revokeObjectURL(url);
    }, 150);
  }

  function downloadActiveMarkdown() {
    const doc = state.selectedDoc && state.docs[state.selectedDoc];
    if (!doc) return;
    const filename = `${slugifyFilename(doc.name)}.md`;
    triggerDownload(filename, doc.content || '', 'text/markdown;charset=utf-8');
    showToast(`Downloaded ${filename}`);
  }

  function downloadActiveHtml() {
    const doc = state.selectedDoc && state.docs[state.selectedDoc];
    if (!doc) return;
    const safeTitle = escapeHtml(doc.name || 'Document');
    const rendered = renderMarkdown(doc.content || '');
    const htmlDocument = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${safeTitle}</title>
  <style>
    body { max-width: 760px; margin: 40px auto; padding: 0 20px; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; line-height: 1.7; color: #0f172a; background: #ffffff; }
    h1, h2 { border-bottom: 1px solid #e2e8f0; padding-bottom: 0.25em; }
    code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; background: #f1f5f9; padding: 2px 5px; border-radius: 4px; font-size: 0.9em; }
    .md-codeblock { background: #f1f5f9; border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden; margin: 1em 0; }
    .md-code-lang { padding: 4px 12px; font-size: 11px; text-transform: uppercase; color: #64748b; border-bottom: 1px solid #e2e8f0; }
    pre { margin: 0; padding: 12px 14px; overflow-x: auto; }
    pre code { background: transparent; padding: 0; }
    blockquote { margin: 1em 0; padding: 8px 14px; border-left: 3px solid #4f46e5; background: #eef2ff; color: #334155; }
    a { color: #4f46e5; }
    hr { border: none; height: 1px; background: #e2e8f0; margin: 1.5em 0; }
    ul.md-task-list { list-style: none; padding-left: 0.25em; }
    .md-task-item.is-checked span { text-decoration: line-through; color: #64748b; }
  </style>
</head>
<body>
${rendered}
</body>
</html>`;
    const filename = `${slugifyFilename(doc.name)}.html`;
    triggerDownload(filename, htmlDocument, 'text/html;charset=utf-8');
    showToast(`Downloaded ${filename}`);
  }

  function exportWorkspaceJson() {
    const payload = {
      app: 'ProjectDocs',
      version: 5,
      exportedAt: new Date().toISOString(),
      theme: state.theme,
      folders: state.folders,
      docs: state.docs
    };
    const dateStamp = new Date().toISOString().slice(0, 10);
    const filename = `projectdocs-backup-${dateStamp}.json`;
    triggerDownload(filename, JSON.stringify(payload, null, 2), 'application/json;charset=utf-8');
    showToast('Workspace backup exported');
  }

  async function handleImportFile(file) {
    if (!file) return;
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    const text = await file.text();

    if (ext === 'json') {
      let parsed;
      try {
        parsed = JSON.parse(text);
      } catch {
        showToast('Invalid JSON backup file.', true);
        return;
      }
      if (!parsed || typeof parsed !== 'object' || !parsed.folders || !parsed.docs) {
        showToast('Unrecognized ProjectDocs backup format.', true);
        return;
      }

      const folderCount = Object.keys(parsed.folders).length;
      const docCount = Object.keys(parsed.docs).length;

      const res = await openModal({
        title: 'Import JSON Backup',
        message: `Found ${folderCount} ${folderCount === 1 ? 'folder' : 'folders'} and ${docCount} ${docCount === 1 ? 'document' : 'documents'}. Merge into your current workspace or replace it?`,
        confirmLabel: 'Replace Workspace',
        confirmDanger: true,
        altLabel: 'Merge'
      });

      if (res.action === 'cancel') return;

      if (res.action === 'confirm') {
        state = normalizeState(parsed);
        saveStateNow();
        renderAll();
        showToast('Workspace replaced from backup');
      } else if (res.action === 'alt') {
        mergeImportedWorkspace(parsed);
        saveStateNow();
        renderAll();
        showToast(`Merged ${docCount} ${docCount === 1 ? 'document' : 'documents'}`);
      }
      return;
    }

    // Import .md / .markdown / .txt directly as a document
    const baseName = file.name.replace(/\.(md|markdown|txt)$/i, '').trim() || 'Imported Note';
    const targetFolderId = ensureTargetFolder();
    const did = generateId('doc');
    const now = Date.now();

    state.docs[did] = {
      id: did,
      folderId: targetFolderId,
      name: baseName,
      content: text,
      color: null,
      pinned: false,
      createdAt: now,
      updatedAt: now
    };
    state.folders[targetFolderId].docs.unshift(did);
    state.navView = 'folder';
    state.selectedFolder = targetFolderId;
    state.selectedDoc = did;
    saveStateNow();
    renderAll();
    if (isMobileViewport()) closeMobileDrawer();
    showToast(`Imported "${baseName}"`);
  }

  function mergeImportedWorkspace(parsed) {
    const normalized = normalizeState(parsed);
    const folderIdMap = {};

    for (const [oldFid, f] of Object.entries(normalized.folders)) {
      const existing = Object.values(state.folders).find(
        cur => cur.name.toLowerCase() === f.name.toLowerCase()
      );
      if (existing) {
        folderIdMap[oldFid] = existing.id;
      } else {
        const newFid = state.folders[oldFid] ? generateId('fld') : oldFid;
        state.folders[newFid] = {
          id: newFid,
          name: f.name,
          color: f.color,
          docs: []
        };
        folderIdMap[oldFid] = newFid;
      }
    }

    for (const [oldDid, d] of Object.entries(normalized.docs)) {
      const newDid = state.docs[oldDid] ? generateId('doc') : oldDid;
      const mappedFolderId = folderIdMap[d.folderId] || ensureTargetFolder();
      state.docs[newDid] = {
        ...d,
        id: newDid,
        folderId: mappedFolderId
      };
      if (!state.folders[mappedFolderId].docs.includes(newDid)) {
        state.folders[mappedFolderId].docs.push(newDid);
      }
    }
  }

  // Event Wiring
  function bindEvents() {
    dom.themeToggle.addEventListener('click', toggleTheme);
    dom.sidebarToggleBtn.addEventListener('click', toggleSidebar);
    dom.sidebarCloseBtn.addEventListener('click', closeMobileDrawer);
    dom.sidebarBackdrop.addEventListener('click', closeMobileDrawer);

    // Search
    dom.searchInput.addEventListener('input', () => {
      searchQuery = dom.searchInput.value;
      dom.searchClearBtn.hidden = !searchQuery;
      dom.searchKbdHint.hidden = Boolean(searchQuery);
      renderSmartViews();
      renderFolders();
      renderDocsList();
    });

    dom.searchClearBtn.addEventListener('click', () => {
      searchQuery = '';
      dom.searchInput.value = '';
      dom.searchClearBtn.hidden = true;
      dom.searchKbdHint.hidden = false;
      renderSmartViews();
      renderFolders();
      renderDocsList();
      dom.searchInput.focus();
    });

    // Views
    dom.viewAllBtn.addEventListener('click', () => setNavView('all'));
    dom.viewPinnedBtn.addEventListener('click', () => setNavView('pinned'));

    // Folder & Doc creation
    dom.addFolderBtn.addEventListener('click', promptCreateFolder);
    dom.mobileAddFolderBtn.addEventListener('click', promptCreateFolder);
    dom.emptyNewFolderBtn.addEventListener('click', promptCreateFolder);

    dom.addDocBtn.addEventListener('click', promptCreateDoc);
    dom.mobileAddDocBtn.addEventListener('click', promptCreateDoc);
    dom.emptyNewDocBtn.addEventListener('click', promptCreateDoc);

    // Folder badge click focuses folder in sidebar
    dom.workspaceFolderBadge.addEventListener('click', () => {
      const doc = state.selectedDoc && state.docs[state.selectedDoc];
      if (doc && state.folders[doc.folderId]) {
        selectFolder(doc.folderId);
        if (isMobileViewport()) openMobileDrawer();
      }
    });

    // Workspace mode switcher
    dom.modeWriteBtn.addEventListener('click', () => setViewMode('write'));
    dom.modeSplitBtn.addEventListener('click', () => setViewMode('split'));
    dom.modePreviewBtn.addEventListener('click', () => setViewMode('preview'));

    // Header doc actions
    dom.docPinBtn.addEventListener('click', () => {
      if (state.selectedDoc) togglePinDoc(state.selectedDoc);
    });
    dom.docColorBtn.addEventListener('click', () => {
      if (state.selectedDoc) promptDocColor(state.selectedDoc);
    });
    dom.downloadMdBtn.addEventListener('click', downloadActiveMarkdown);
    dom.downloadHtmlBtn.addEventListener('click', downloadActiveHtml);
    dom.docDeleteBtn.addEventListener('click', () => {
      if (state.selectedDoc) promptDeleteDoc(state.selectedDoc);
    });

    // Title & Editor live input
    dom.docTitleInput.addEventListener('input', handleTitleInput);
    dom.docEditor.addEventListener('input', handleEditorInput);

    // Editor keyboard helpers (Tab indent, Ctrl+B, Ctrl+I)
    dom.docEditor.addEventListener('keydown', e => {
      if (e.key === 'Tab') {
        e.preventDefault();
        const start = dom.docEditor.selectionStart;
        const end = dom.docEditor.selectionEnd;
        dom.docEditor.setRangeText('  ', start, end, 'end');
        handleEditorInput();
        return;
      }
      if (e.ctrlKey || e.metaKey) {
        const key = e.key.toLowerCase();
        if (key === 'b') {
          e.preventDefault();
          applyToolbarAction('bold');
        } else if (key === 'i') {
          e.preventDefault();
          applyToolbarAction('italic');
        }
      }
    });

    // Markdown Toolbar
    dom.mdToolbar.addEventListener('click', e => {
      const btn = e.target.closest('button[data-action]');
      if (!btn) return;
      applyToolbarAction(btn.dataset.action);
    });

    // Interactive Preview Task Checkboxes
    dom.docPreview.addEventListener('change', e => {
      const checkbox = e.target;
      if (!checkbox.classList || !checkbox.classList.contains('md-task-checkbox')) return;
      handleCheckboxToggle(Number(checkbox.dataset.line), checkbox.checked);
    });

    // Backup Export & Import
    dom.exportWorkspaceBtn.addEventListener('click', exportWorkspaceJson);
    dom.importBtn.addEventListener('click', () => {
      dom.importFileInput.value = '';
      dom.importFileInput.click();
    });
    dom.importFileInput.addEventListener('change', () => {
      const file = dom.importFileInput.files && dom.importFileInput.files[0];
      if (file) handleImportFile(file);
    });

    // Modal Events
    dom.modalForm.addEventListener('submit', e => {
      e.preventDefault();
      closeModal('confirm');
    });
    dom.modalCancelBtn.addEventListener('click', () => closeModal('cancel'));
    dom.modalAltBtn.addEventListener('click', () => closeModal('alt'));
    dom.modalColorReset.addEventListener('click', () => {
      modalSelectedColor = null;
      renderModalSwatches();
    });
    dom.modalOverlay.addEventListener('click', e => {
      if (e.target === dom.modalOverlay) closeModal('cancel');
    });

    // Global Shortcuts (Ctrl+K, /, Escape)
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        if (!dom.modalOverlay.hidden) {
          closeModal('cancel');
          return;
        }
        if (dom.sidebar.classList.contains('mobile-open')) {
          closeMobileDrawer();
          return;
        }
        if (document.activeElement === dom.searchInput) {
          if (searchQuery) {
            dom.searchClearBtn.click();
          } else {
            dom.searchInput.blur();
          }
        }
        return;
      }

      if (!dom.modalOverlay.hidden) return;

      const isKShortcut = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k';
      const activeTag = document.activeElement ? document.activeElement.tagName : '';
      const isTyping = activeTag === 'INPUT' || activeTag === 'TEXTAREA' || Boolean(document.activeElement && document.activeElement.isContentEditable);
      const isSlashShortcut = e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && !isTyping;

      if (isKShortcut || isSlashShortcut) {
        e.preventDefault();
        if (isMobileViewport()) {
          openMobileDrawer();
        } else if (state.sidebarCollapsed) {
          state.sidebarCollapsed = false;
          dom.appShell.classList.remove('sidebar-collapsed');
          saveStateNow();
        }
        setTimeout(() => {
          dom.searchInput.focus();
          dom.searchInput.select();
        }, 20);
      }
    });
  }

  function init() {
    cacheDom();
    loadOrInitializeState();
    bindEvents();
    renderAll();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
