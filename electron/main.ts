import { app, BrowserWindow, dialog, ipcMain, Menu, protocol, shell } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { LoadedDocument, PersistedPrefs, ResolvedAssetInfo } from '../src/shared/types';
import {
  buildAssetUrl,
  findCompanionImagePath,
  getMimeType,
  isMarkdownPath,
  isSafeToOpenDirectly,
  pickImageBaseDir,
  resolveMarkdownLocalPath,
  resolveServableImagePath,
} from './pathUtils';

const execFileAsync = promisify(execFile);

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'bradel-asset',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);

let mainWindow: BrowserWindow | null = null;
const watchers = new Map<string, fs.FSWatcher>();
const debounceTimers = new Map<string, NodeJS.Timeout>();
const recentOwnSaves = new Map<string, number>();
let initialFilePaths: string[] = [];
// Names of open documents with unsaved edits, reported by the renderer.
let unsavedDocumentNames: string[] = [];

const DEFAULT_PREFS: PersistedPrefs = {
  theme: 'light',
  readingWidth: 'standard',
  sidebarOpen: true,
  recentFiles: [],
};

function getPrefsPath(): string {
  return path.join(app.getPath('userData'), 'bradel-prefs.json');
}

function loadPrefs(): PersistedPrefs {
  try {
    const raw = fs.readFileSync(getPrefsPath(), 'utf-8');
    const parsed = JSON.parse(raw) as Partial<PersistedPrefs>;
    return {
      theme: parsed.theme ?? DEFAULT_PREFS.theme,
      readingWidth: parsed.readingWidth ?? DEFAULT_PREFS.readingWidth,
      sidebarOpen: parsed.sidebarOpen ?? DEFAULT_PREFS.sidebarOpen,
      recentFiles: Array.isArray(parsed.recentFiles) ? parsed.recentFiles.slice(0, 20) : [],
      imageFolders:
        parsed.imageFolders && typeof parsed.imageFolders === 'object' ? parsed.imageFolders : {},
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

function savePrefs(prefs: PersistedPrefs): PersistedPrefs {
  try {
    fs.mkdirSync(path.dirname(getPrefsPath()), { recursive: true });
    fs.writeFileSync(getPrefsPath(), JSON.stringify(prefs, null, 2), 'utf-8');
  } catch {
    // non-fatal
  }
  return prefs;
}

function recordRecentFile(filePath: string, content: string): void {
  const prefs = loadPrefs();
  const h1Match = content.match(/^#\s+(.+)$/m);
  const title = h1Match ? h1Match[1].trim() : path.basename(filePath);
  const normalized = path.normalize(filePath);
  const filtered = prefs.recentFiles.filter(
    (entry) => path.normalize(entry.filePath).toLowerCase() !== normalized.toLowerCase(),
  );
  filtered.unshift({ filePath: normalized, title, lastOpened: Date.now() });
  prefs.recentFiles = filtered.slice(0, 20);
  savePrefs(prefs);
}

function imageFolderKey(docPath: string): string {
  return path.resolve(docPath).toLowerCase();
}

function savedImageFolder(docPath: string): string | undefined {
  const dir = loadPrefs().imageFolders?.[imageFolderKey(docPath)];
  return dir && fs.existsSync(dir) ? dir : undefined;
}

function readDocumentFromDisk(filePath: string): LoadedDocument {
  const normalized = path.resolve(filePath);
  const content = fs.readFileSync(normalized, 'utf-8');
  const stat = fs.statSync(normalized);
  recordRecentFile(normalized, content);
  return {
    filePath: normalized,
    fileName: path.basename(normalized),
    dirPath: path.dirname(normalized),
    content,
    mtimeMs: stat.mtimeMs,
    sizeBytes: stat.size,
    imageBaseDir: savedImageFolder(normalized),
  };
}

function extractFileArgs(argv: string[]): string[] {
  const files: string[] = [];
  for (const arg of argv.slice(app.isPackaged ? 1 : 2)) {
    if (!arg || arg.startsWith('-')) continue;
    const candidate = path.resolve(arg);
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      if (isMarkdownPath(candidate) || path.extname(candidate).toLowerCase() === '.txt') {
        files.push(candidate);
      }
    }
  }
  return files;
}

function watchDocument(filePath: string): void {
  const normalized = path.resolve(filePath);
  if (watchers.has(normalized)) return;
  try {
    const watcher = fs.watch(normalized, { persistent: false }, () => {
      const lastSave = recentOwnSaves.get(normalized) ?? 0;
      if (Date.now() - lastSave < 600) return;

      const existing = debounceTimers.get(normalized);
      if (existing) clearTimeout(existing);
      const timer = setTimeout(() => {
        debounceTimers.delete(normalized);
        try {
          if (!fs.existsSync(normalized)) return;
          const doc = readDocumentFromDisk(normalized);
          mainWindow?.webContents.send('bradel:file-changed', doc);
        } catch {
          // transient lock during atomic write
        }
      }, 180);
      debounceTimers.set(normalized, timer);
    });
    watcher.on('error', () => {
      unwatchDocument(normalized);
    });
    watchers.set(normalized, watcher);
  } catch {
    // non-fatal
  }
}

function unwatchDocument(filePath: string): void {
  const normalized = path.resolve(filePath);
  const watcher = watchers.get(normalized);
  if (watcher) {
    try {
      watcher.close();
    } catch {
      // ignore
    }
    watchers.delete(normalized);
  }
  const timer = debounceTimers.get(normalized);
  if (timer) {
    clearTimeout(timer);
    debounceTimers.delete(normalized);
  }
}

function buildSelfContainedHtml(title: string, renderedHtml: string, theme: 'light' | 'dark'): string {
  // Replace every bradel-asset://local/?path=... image src with an inline base64 data URI
  const inlinedHtml = renderedHtml.replace(
    /src="bradel-asset:\/\/local\/\?path=([^"]+)"/g,
    (fullMatch, encodedPath: string) => {
      try {
        const localPath = resolveServableImagePath(decodeURIComponent(encodedPath));
        if (!localPath) return fullMatch;
        const stat = fs.statSync(localPath);
        if (stat.size > 15 * 1024 * 1024) return fullMatch;
        const mime = getMimeType(localPath);
        const b64 = fs.readFileSync(localPath).toString('base64');
        return `src="data:${mime};base64,${b64}"`;
      } catch {
        return fullMatch;
      }
    },
  );

  const isDark = theme === 'dark';
  const bg = isDark ? '#161A22' : '#FFFFFF';
  const fg = isDark ? '#ECEFF5' : '#141923';
  const muted = isDark ? '#8C97AC' : '#636E82';
  const subtle = isDark ? '#1E2430' : '#F1F3F7';
  const border = isDark ? '#272F3F' : '#E3E7EE';
  const accent = isDark ? '#6D9BFF' : '#2558D9';

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${title.replace(/[<>&"]/g, '')}</title>
<style>
  :root { color-scheme: ${theme}; }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 48px 24px 96px;
    background: ${bg};
    color: ${fg};
    font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    font-size: 16px;
    line-height: 1.68;
  }
  main { max-width: 820px; margin: 0 auto; }
  h1, h2, h3, h4 { line-height: 1.25; letter-spacing: -0.02em; }
  h1 { font-size: 2rem; margin: 0 0 1rem; padding-bottom: 0.6rem; border-bottom: 1px solid ${border}; }
  h2 { font-size: 1.45rem; margin: 2.25rem 0 0.7rem; padding-bottom: 0.35rem; border-bottom: 1px solid ${border}; }
  h3 { font-size: 1.15rem; margin: 1.75rem 0 0.5rem; }
  a { color: ${accent}; text-decoration: none; }
  a:hover { text-decoration: underline; }
  img { max-width: 100%; height: auto; border-radius: 8px; border: 1px solid ${border}; display: block; margin: 1.25rem 0; }
  table { width: 100%; border-collapse: collapse; margin: 1.25rem 0; font-size: 0.92rem; }
  th, td { border: 1px solid ${border}; padding: 8px 12px; text-align: left; vertical-align: top; }
  th { background: ${subtle}; font-weight: 600; }
  code { font-family: 'JetBrains Mono', Consolas, monospace; font-size: 0.88em; background: ${subtle}; padding: 2px 5px; border-radius: 4px; }
  pre { background: ${subtle}; border: 1px solid ${border}; border-radius: 8px; padding: 14px 16px; overflow-x: auto; }
  pre code { background: none; padding: 0; }
  blockquote { margin: 1.25rem 0; padding: 12px 16px; border: 1px solid ${border}; border-radius: 8px; background: ${subtle}; color: ${muted}; }
  hr { border: none; border-top: 1px solid ${border}; margin: 2rem 0; }
  .bradel-alert { padding: 14px 16px; border-radius: 8px; border: 1px solid ${border}; background: ${subtle}; margin: 1.25rem 0; }
  .bradel-alert-title { font-weight: 600; margin-bottom: 6px; font-size: 0.9rem; }
  .bradel-code-header button { display: none; }
</style>
</head>
<body>
<main>${inlinedHtml}</main>
</body>
</html>`;
}

function buildMacMenu(): void {
  const sendShortcut = (action: string) => {
    mainWindow?.webContents.send('bradel:menu-action', action);
  };

  const template: Electron.MenuItemConstructorOptions[] = [
    {
      label: app.name,
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        { role: 'services' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' },
      ],
    },
    {
      label: 'File',
      submenu: [
        { label: 'Open Markdown File…', accelerator: 'CmdOrCtrl+O', click: () => sendShortcut('open') },
        { label: 'New Document', accelerator: 'CmdOrCtrl+N', click: () => sendShortcut('new') },
        { type: 'separator' },
        { label: 'Save', accelerator: 'CmdOrCtrl+S', click: () => sendShortcut('save') },
        { label: 'Close Tab', accelerator: 'CmdOrCtrl+W', click: () => sendShortcut('close-tab') },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
        { type: 'separator' },
        { label: 'Find in Document', accelerator: 'CmdOrCtrl+F', click: () => sendShortcut('find') },
      ],
    },
    {
      label: 'View',
      submenu: [
        { label: 'Toggle Sidebar', accelerator: 'CmdOrCtrl+\\', click: () => sendShortcut('toggle-sidebar') },
        { label: 'Cycle Read / Split / Source', accelerator: 'CmdOrCtrl+E', click: () => sendShortcut('cycle-mode') },
        { label: 'Toggle Light / Dark Theme', accelerator: 'CmdOrCtrl+Shift+D', click: () => sendShortcut('toggle-theme') },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Window',
      submenu: [
        { role: 'minimize' },
        { role: 'zoom' },
        { type: 'separator' },
        { role: 'front' },
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow(): void {
  const iconPath = path.join(__dirname, '..', 'build', 'icon.png');
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 900,
    minWidth: 680,
    minHeight: 500,
    title: 'Bradel',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    backgroundColor: '#F8F9FB',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  if (process.platform === 'darwin') {
    buildMacMenu();
  } else {
    Menu.setApplicationMenu(null);
  }

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  const devUrl = process.env.BRADEL_DEV_URL;
  if (devUrl) {
    void mainWindow.loadURL(devUrl);
  } else {
    void mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow.on('close', (event) => {
    if (unsavedDocumentNames.length === 0 || !mainWindow) return;
    const count = unsavedDocumentNames.length;
    const listed = unsavedDocumentNames.slice(0, 5).join(', ') + (count > 5 ? `, and ${count - 5} more` : '');
    const response = dialog.showMessageBoxSync(mainWindow, {
      type: 'warning',
      title: 'Bradel',
      message: count === 1 ? 'You have unsaved changes.' : `You have unsaved changes in ${count} documents.`,
      detail: `${listed}\n\nIf you close Bradel now, these changes will be lost.`,
      buttons: ['Cancel', 'Close Without Saving'],
      defaultId: 0,
      cancelId: 0,
      noLink: true,
    });
    if (response === 0) {
      event.preventDefault();
    } else {
      unsavedDocumentNames = [];
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
    unsavedDocumentNames = [];
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  initialFilePaths = extractFileArgs(process.argv);

  // macOS Finder double-click / Dock drop handler
  app.on('open-file', (event, filePath) => {
    event.preventDefault();
    if (!filePath) return;
    if (mainWindow && !mainWindow.isDestroyed()) {
      try {
        const doc = readDocumentFromDisk(filePath);
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.focus();
        mainWindow.webContents.send('bradel:open-files', [doc]);
      } catch {
        // skip unreadable
      }
    } else {
      initialFilePaths.push(filePath);
      if (app.isReady() && !mainWindow) {
        createWindow();
      }
    }
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });

  app.on('second-instance', (_event, commandLine) => {
    const incoming = extractFileArgs(commandLine);
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
      if (incoming.length > 0) {
        const docs: LoadedDocument[] = [];
        for (const p of incoming) {
          try {
            docs.push(readDocumentFromDisk(p));
          } catch {
            // skip unreadable
          }
        }
        if (docs.length > 0) {
          mainWindow.webContents.send('bradel:open-files', docs);
        }
      }
    }
  });

  app.whenReady().then(() => {
    protocol.handle('bradel-asset', async (request) => {
      try {
        const url = new URL(request.url);
        const rawPath = url.searchParams.get('path');
        if (!rawPath) {
          return new Response('Missing path', { status: 400 });
        }
        // Serve only image files: documents embed pictures, nothing else.
        const resolved = resolveServableImagePath(rawPath);
        if (!resolved) {
          return new Response('Not found', { status: 404 });
        }
        const data = await fs.promises.readFile(resolved);
        return new Response(data, {
          status: 200,
          headers: {
            'Content-Type': getMimeType(resolved),
            'Cache-Control': 'no-store',
          },
        });
      } catch {
        return new Response('Error reading asset', { status: 500 });
      }
    });

    createWindow();
  });

  app.on('window-all-closed', () => {
    for (const filePath of [...watchers.keys()]) {
      unwatchDocument(filePath);
    }
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}

// IPC Handlers
ipcMain.handle('bradel:get-initial-files', () => {
  const docs: LoadedDocument[] = [];
  for (const p of initialFilePaths) {
    try {
      docs.push(readDocumentFromDisk(p));
    } catch {
      // skip
    }
  }
  initialFilePaths = [];
  return docs;
});

ipcMain.handle('bradel:open-file-dialog', async () => {
  const win = mainWindow ?? BrowserWindow.getFocusedWindow();
  const result = await dialog.showOpenDialog(win!, {
    title: 'Open Markdown Document',
    properties: ['openFile', 'multiSelections'],
    filters: [
      { name: 'Markdown Files', extensions: ['md', 'markdown', 'mdx', 'mdown', 'txt'] },
      { name: 'All Files', extensions: ['*'] },
    ],
  });
  if (result.canceled || result.filePaths.length === 0) return [];
  const docs: LoadedDocument[] = [];
  for (const p of result.filePaths) {
    try {
      docs.push(readDocumentFromDisk(p));
    } catch {
      // skip
    }
  }
  return docs;
});

ipcMain.handle('bradel:read-file', (_event, filePath: string) => {
  return readDocumentFromDisk(filePath);
});

ipcMain.handle('bradel:save-file', (_event, filePath: string, content: string) => {
  try {
    const normalized = path.resolve(filePath);
    recentOwnSaves.set(normalized, Date.now());
    fs.writeFileSync(normalized, content, 'utf-8');
    const stat = fs.statSync(normalized);
    return { ok: true, mtimeMs: stat.mtimeMs };
  } catch (err) {
    return { ok: false, mtimeMs: 0, error: err instanceof Error ? err.message : String(err) };
  }
});

ipcMain.handle('bradel:save-file-as', async (_event, suggestedName: string, content: string) => {
  const win = mainWindow ?? BrowserWindow.getFocusedWindow();
  const result = await dialog.showSaveDialog(win!, {
    title: 'Save Markdown Document',
    defaultPath: suggestedName || 'untitled.md',
    filters: [{ name: 'Markdown Files', extensions: ['md', 'markdown'] }],
  });
  if (result.canceled || !result.filePath) {
    return { ok: false };
  }
  try {
    const normalized = path.resolve(result.filePath);
    recentOwnSaves.set(normalized, Date.now());
    fs.writeFileSync(normalized, content, 'utf-8');
    const stat = fs.statSync(normalized);
    recordRecentFile(normalized, content);
    return { ok: true, filePath: normalized, mtimeMs: stat.mtimeMs };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
});

ipcMain.handle('bradel:set-unsaved-documents', (_event, names: unknown) => {
  unsavedDocumentNames = Array.isArray(names)
    ? names.filter((n): n is string => typeof n === 'string').slice(0, 200)
    : [];
});

ipcMain.handle('bradel:confirm-close-unsaved', async (_event, fileName: string) => {
  const win = mainWindow ?? BrowserWindow.getFocusedWindow();
  const name = typeof fileName === 'string' && fileName ? fileName : 'this document';
  const options: Electron.MessageBoxOptions = {
    type: 'warning',
    title: 'Bradel',
    message: `Save changes to ${name}?`,
    detail: "Your changes will be lost if you don't save them.",
    buttons: ['Save', "Don't Save", 'Cancel'],
    defaultId: 0,
    cancelId: 2,
    noLink: true,
  };
  const { response } = win
    ? await dialog.showMessageBox(win, options)
    : await dialog.showMessageBox(options);
  return response === 0 ? 'save' : response === 1 ? 'discard' : 'cancel';
});

ipcMain.handle('bradel:watch-file',(_event, filePath: string) => {
  watchDocument(filePath);
});

ipcMain.handle('bradel:unwatch-file', (_event, filePath: string) => {
  unwatchDocument(filePath);
});

ipcMain.handle('bradel:get-prefs', () => loadPrefs());

ipcMain.handle('bradel:find-missing-images', (_event, paths: unknown): string[] => {
  if (!Array.isArray(paths)) return [];
  return paths
    .slice(0, 2000)
    .filter((p): p is string => typeof p === 'string' && p.length > 0)
    .filter((p) => !resolveServableImagePath(p));
});

ipcMain.handle('bradel:choose-images-folder', async (_event, docPath: string, missingHrefs: string[]) => {
  if (typeof docPath !== 'string' || !docPath || !Array.isArray(missingHrefs)) return null;
  const win = mainWindow ?? BrowserWindow.getFocusedWindow();
  const result = await dialog.showOpenDialog(win!, {
    title: `Find the images for ${path.basename(docPath)}`,
    buttonLabel: 'Use This Folder',
    defaultPath: path.dirname(docPath),
    properties: ['openDirectory'],
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  const hrefs = missingHrefs.filter((h): h is string => typeof h === 'string');
  const picked = pickImageBaseDir(result.filePaths[0], hrefs);
  if (!picked) return { baseDir: null, found: 0, total: hrefs.length };
  const prefs = loadPrefs();
  const folders = { ...(prefs.imageFolders ?? {}) };
  delete folders[imageFolderKey(docPath)];
  folders[imageFolderKey(docPath)] = picked.baseDir;
  // Keep the most recent 200 choices.
  const keys = Object.keys(folders);
  for (const k of keys.slice(0, Math.max(0, keys.length - 200))) delete folders[k];
  savePrefs({ ...prefs, imageFolders: folders });
  return { baseDir: picked.baseDir, found: picked.found, total: hrefs.length };
});

ipcMain.handle('bradel:set-prefs', (_event, partial: Partial<PersistedPrefs>) => {
  const next = { ...loadPrefs(), ...partial };
  return savePrefs(next);
});

ipcMain.handle('bradel:resolve-local-path', (_event, docPath: string, href: string): ResolvedAssetInfo => {
  const direct = resolveMarkdownLocalPath(docPath, href);
  let exists = fs.existsSync(direct) && fs.statSync(direct).isFile();
  let finalPath = direct;

  if (!exists) {
    const companion = findCompanionImagePath(docPath, href);
    if (companion) {
      finalPath = companion;
      exists = true;
    }
  }

  let sizeBytes: number | undefined;
  if (exists) {
    try {
      sizeBytes = fs.statSync(finalPath).size;
    } catch {
      // ignore
    }
  }

  return {
    raw: href,
    resolvedPath: finalPath,
    exists,
    assetUrl: buildAssetUrl(finalPath),
    fileName: path.basename(finalPath),
    sizeBytes,
  };
});

ipcMain.handle(
  'bradel:resolve-image-candidates',
  (_event, docPath: string, candidates: string[]): Record<string, ResolvedAssetInfo> => {
    const map: Record<string, ResolvedAssetInfo> = {};
    for (const raw of candidates) {
      const found = findCompanionImagePath(docPath, raw);
      if (found) {
        let sizeBytes: number | undefined;
        try {
          sizeBytes = fs.statSync(found).size;
        } catch {
          // ignore
        }
        map[raw] = {
          raw,
          resolvedPath: found,
          exists: true,
          assetUrl: buildAssetUrl(found),
          fileName: path.basename(found),
          sizeBytes,
        };
      }
    }
    return map;
  },
);

ipcMain.handle('bradel:reveal-in-folder', (_event, targetPath: string) => {
  if (targetPath && fs.existsSync(targetPath)) {
    shell.showItemInFolder(path.normalize(targetPath));
  }
});

ipcMain.handle('bradel:open-external', async (_event, target: string) => {
  if (typeof target !== 'string' || !target) return;
  if (/^https?:/i.test(target) || /^mailto:/i.test(target)) {
    await shell.openExternal(target);
    return;
  }

  const localPath = path.normalize(target);
  if (!fs.existsSync(localPath)) return;

  const stat = fs.statSync(localPath);
  if (stat.isDirectory() || isSafeToOpenDirectly(localPath)) {
    await shell.openPath(localPath);
    return;
  }

  // Any other file type could run a program, so never open it from a link.
  // Offer to show it in its folder; the user can open it from there themselves.
  const win = mainWindow ?? BrowserWindow.getFocusedWindow();
  const revealLabel = process.platform === 'darwin' ? 'Show in Finder' : 'Show in Folder';
  const options: Electron.MessageBoxOptions = {
    type: 'warning',
    title: 'Bradel',
    message: `Bradel did not open ${path.basename(localPath)}.`,
    detail:
      'Links in a document only open pictures, PDFs and text files directly, because other file types can run programs. ' +
      'Show the file in its folder if you want to open it yourself.',
    buttons: [revealLabel, 'Cancel'],
    defaultId: 1,
    cancelId: 1,
    noLink: true,
  };
  const { response } = win
    ? await dialog.showMessageBox(win, options)
    : await dialog.showMessageBox(options);
  if (response === 0) {
    shell.showItemInFolder(localPath);
  }
});

ipcMain.handle('bradel:export-pdf', async (_event, suggestedName: string) => {
  const win = mainWindow ?? BrowserWindow.getFocusedWindow();
  if (!win) return { ok: false, error: 'No active window' };

  const baseName = (suggestedName || 'document').replace(/\.[^.]+$/, '');
  const result = await dialog.showSaveDialog(win, {
    title: 'Export as PDF',
    defaultPath: `${baseName}.pdf`,
    filters: [{ name: 'PDF Document', extensions: ['pdf'] }],
  });
  if (result.canceled || !result.filePath) return { ok: false };

  try {
    const pdfBuffer = await win.webContents.printToPDF({
      printBackground: true,
      preferCSSPageSize: true,
      margins: { top: 0.5, bottom: 0.5, left: 0.5, right: 0.5 },
    });
    fs.writeFileSync(result.filePath, pdfBuffer);
    return { ok: true, filePath: result.filePath };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
});

ipcMain.handle(
  'bradel:export-html',
  async (
    _event,
    suggestedName: string,
    _docPath: string,
    title: string,
    renderedHtml: string,
    theme: 'light' | 'dark',
  ) => {
    const win = mainWindow ?? BrowserWindow.getFocusedWindow();
    if (!win) return { ok: false, error: 'No active window' };

    const baseName = (suggestedName || 'document').replace(/\.[^.]+$/, '');
    const result = await dialog.showSaveDialog(win, {
      title: 'Export Self-Contained HTML',
      defaultPath: `${baseName}.html`,
      filters: [{ name: 'HTML Document', extensions: ['html'] }],
    });
    if (result.canceled || !result.filePath) return { ok: false };

    try {
      const html = buildSelfContainedHtml(title, renderedHtml, theme);
      fs.writeFileSync(result.filePath, html, 'utf-8');
      return { ok: true, filePath: result.filePath };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  },
);

ipcMain.handle('bradel:register-file-association', async () => {
  if (process.platform !== 'win32') {
    return { ok: false, message: 'Windows file association is only available on Windows.' };
  }
  const exePath = process.execPath;
  const openCmd = app.isPackaged
    ? `"${exePath}" "%1"`
    : `"${exePath}" "${path.resolve(__dirname, '..')}" "%1"`;

  try {
    const commands: string[][] = [
      ['add', 'HKCU\\Software\\Classes\\Bradel.Markdown', '/ve', '/t', 'REG_SZ', '/d', 'Bradel Markdown Document', '/f'],
      ['add', 'HKCU\\Software\\Classes\\Bradel.Markdown\\DefaultIcon', '/ve', '/t', 'REG_SZ', '/d', `"${exePath}",0`, '/f'],
      ['add', 'HKCU\\Software\\Classes\\Bradel.Markdown\\shell\\open\\command', '/ve', '/t', 'REG_SZ', '/d', openCmd, '/f'],
      ['add', 'HKCU\\Software\\Classes\\.md\\OpenWithProgids', '/v', 'Bradel.Markdown', '/t', 'REG_NONE', '/f'],
      ['add', 'HKCU\\Software\\Classes\\.markdown\\OpenWithProgids', '/v', 'Bradel.Markdown', '/t', 'REG_NONE', '/f'],
      ['add', 'HKCU\\Software\\Classes\\.mdx\\OpenWithProgids', '/v', 'Bradel.Markdown', '/t', 'REG_NONE', '/f'],
    ];
    for (const args of commands) {
      await execFileAsync('reg.exe', args);
    }
    return {
      ok: true,
      message: 'Bradel is now registered in Windows Open With for Markdown files. Pick Bradel in Windows Default Apps to make it your double-click default.',
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Could not update Windows file association.',
    };
  }
});
