import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  Code2,
  Columns2,
  Download,
  FileCode2,
  FilePlus2,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  ImageOff,
  Link2,
  Maximize2,
  Minimize2,
  Moon,
  PanelLeft,
  Plus,
  RefreshCw,
  Save,
  Search,
  Sun,
  X,
} from 'lucide-react';
import type {
  LoadedDocument,
  ReadingWidth,
  RecentFileEntry,
  ResolvedAssetInfo,
  ViewMode,
} from './shared/types';
import { renderMarkdownDocument } from './lib/markdown';
import { SAMPLE_GUIDE_MARKDOWN } from './lib/sampleGuide';
import { NEW_DOCUMENT_TEMPLATE, needsSavePrompt, unsavedDocumentNames } from './lib/unsaved';
import { MarkdownView } from './components/MarkdownView';
import { Sidebar, type SidebarTab } from './components/Sidebar';
import { Lightbox } from './components/Lightbox';
import { FindBar } from './components/FindBar';
import { WelcomeScreen } from './components/WelcomeScreen';

interface DocumentTab {
  id: string;
  filePath: string; // empty string for unsaved/virtual docs
  fileName: string;
  content: string;
  savedContent: string;
  mtimeMs: number;
  viewMode: ViewMode;
  externalUpdate: LoadedDocument | null;
  resolvedImageChips: Record<string, ResolvedAssetInfo>;
  /** Folder relative images are read from, when the person picked one. */
  imageBaseDir?: string;
  /** Resolved paths of this document's local images that do not exist. */
  missingImages?: string[];
}

let tabSeq = 1;

function createTabFromDoc(doc: LoadedDocument): DocumentTab {
  return {
    id: `tab-${tabSeq++}`,
    filePath: doc.filePath,
    fileName: doc.fileName,
    content: doc.content,
    savedContent: doc.content,
    mtimeMs: doc.mtimeMs,
    viewMode: 'read',
    externalUpdate: null,
    resolvedImageChips: {},
    imageBaseDir: doc.imageBaseDir,
  };
}

function getEffectiveTheme(pref: 'light' | 'dark' | 'system'): 'light' | 'dark' {
  if (pref === 'light' || pref === 'dark') return pref;
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
    return 'dark';
  }
  return 'light';
}

export const App: React.FC = () => {
  const isElectron = typeof window !== 'undefined' && Boolean(window.bradel);
  const platform =
    (typeof window !== 'undefined' && window.bradel?.getPlatform?.()) ||
    (typeof navigator !== 'undefined' && /mac/i.test(navigator.platform) ? 'darwin' : 'win32');
  const isMac = platform === 'darwin';
  const isWindows = platform === 'win32';
  const modKey = isMac ? 'Cmd' : 'Ctrl';

  const [tabs, setTabs] = useState<DocumentTab[]>([]);
  const [activeTabId, setActiveTabId] = useState<string | null>(null);
  const [themePref, setThemePref] = useState<'light' | 'dark' | 'system'>('light');
  const [readingWidth, setReadingWidth] = useState<ReadingWidth>('standard');
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(true);
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('outline');
  const [activeHeadingId, setActiveHeadingId] = useState<string>('');
  const [recentFiles, setRecentFiles] = useState<RecentFileEntry[]>([]);
  const [findOpen, setFindOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchMatches, setSearchMatches] = useState(0);
  const [activeSearchIndex, setActiveSearchIndex] = useState(0);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [toast, setToast] = useState<{ text: string; kind: 'info' | 'error' } | null>(null);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const articleRef = useRef<HTMLElement | null>(null);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const effectiveTheme = useMemo(() => getEffectiveTheme(themePref), [themePref]);

  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) ?? null,
    [tabs, activeTabId],
  );

  // Latest tabs for async flows (close prompts) that outlive a render.
  const tabsRef = useRef<DocumentTab[]>(tabs);
  tabsRef.current = tabs;

  // Tell the main process which documents have unsaved edits, so closing the
  // window can warn first. In a plain browser, use the beforeunload prompt.
  const unsavedNamesKey = useMemo(() => JSON.stringify(unsavedDocumentNames(tabs)), [tabs]);
  useEffect(() => {
    const names = JSON.parse(unsavedNamesKey) as string[];
    if (window.bradel?.setUnsavedDocuments) {
      void window.bradel.setUnsavedDocuments(names);
      return;
    }
    if (names.length === 0) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [unsavedNamesKey]);

  const showToast = useCallback((text: string, kind: 'info' | 'error' = 'info') => {
    setToast({ text, kind });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  // Apply theme attribute to root html element
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', effectiveTheme);
  }, [effectiveTheme]);

  // Update window title
  useEffect(() => {
    if (!activeTab) {
      document.title = 'Bradel';
      return;
    }
    const dirtyPrefix = activeTab.content !== activeTab.savedContent ? '• ' : '';
    document.title = `${dirtyPrefix}${activeTab.fileName} — Bradel`;
  }, [activeTab]);

  // Helper to open loaded documents into tabs (deduplicating by filePath)
  const openLoadedDocuments = useCallback((docs: LoadedDocument[]) => {
    if (docs.length === 0) return;

    // Decide the tab to activate now, not inside the setTabs updater: React runs
    // updaters later, so a value assigned there is not set yet when read below.
    const sameFile = (t: DocumentTab, doc: LoadedDocument) =>
      Boolean(t.filePath) && t.filePath.toLowerCase() === doc.filePath.toLowerCase();
    const newTabs = new Map<LoadedDocument, DocumentTab>();
    let targetActiveId: string | null = null;
    for (const doc of docs) {
      const existing = tabsRef.current.find((t) => sameFile(t, doc));
      if (existing) {
        targetActiveId = existing.id;
      } else {
        const created = createTabFromDoc(doc);
        newTabs.set(doc, created);
        targetActiveId = created.id;
      }
    }

    setTabs((prev) => {
      const next = [...prev];
      for (const doc of docs) {
        const existingIdx = next.findIndex((t) => sameFile(t, doc));
        if (existingIdx >= 0) {
          // Refresh content if clean
          if (next[existingIdx].content === next[existingIdx].savedContent) {
            next[existingIdx] = {
              ...next[existingIdx],
              content: doc.content,
              savedContent: doc.content,
              mtimeMs: doc.mtimeMs,
              externalUpdate: null,
            };
          }
        } else {
          next.push(newTabs.get(doc) ?? createTabFromDoc(doc));
        }
      }
      return next;
    });

    if (targetActiveId) {
      setActiveTabId(targetActiveId);
      setLightboxIndex(null);
    }

    if (window.bradel) {
      for (const doc of docs) {
        void window.bradel.watchFile(doc.filePath);
      }
      void window.bradel.getPrefs().then((prefs) => setRecentFiles(prefs.recentFiles));
    }
  }, []);

  // Load persisted preferences and initial CLI files on boot
  useEffect(() => {
    if (!window.bradel) return;
    void window.bradel.getPrefs().then((prefs) => {
      setThemePref(prefs.theme);
      setReadingWidth(prefs.readingWidth);
      setSidebarOpen(prefs.sidebarOpen);
      setRecentFiles(prefs.recentFiles);
    });

    void window.bradel.getInitialFiles().then((docs) => {
      if (docs.length > 0) openLoadedDocuments(docs);
    });

    const offOpen = window.bradel.onOpenFiles((docs) => {
      openLoadedDocuments(docs);
    });

    const offChanged = window.bradel.onFileChanged((doc) => {
      setTabs((prev) =>
        prev.map((tab) => {
          if (!tab.filePath || tab.filePath.toLowerCase() !== doc.filePath.toLowerCase()) {
            return tab;
          }
          const isDirty = tab.content !== tab.savedContent;
          if (!isDirty) {
            return {
              ...tab,
              content: doc.content,
              savedContent: doc.content,
              mtimeMs: doc.mtimeMs,
              externalUpdate: null,
            };
          }
          return {
            ...tab,
            externalUpdate: doc,
          };
        }),
      );
    });

    return () => {
      offOpen();
      offChanged();
    };
  }, [openLoadedDocuments]);

  // Browser preview hook: allow passing ?sample=1 or testing via window.__bradelTestLoad
  useEffect(() => {
    if (isElectron) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('sample') === '1') {
      const sampleTab: DocumentTab = {
        id: `tab-${tabSeq++}`,
        filePath: '',
        fileName: 'Feature Guide.md',
        content: SAMPLE_GUIDE_MARKDOWN,
        savedContent: SAMPLE_GUIDE_MARKDOWN,
        mtimeMs: Date.now(),
        viewMode: 'read',
        externalUpdate: null,
        resolvedImageChips: {},
      };
      setTabs([sampleTab]);
      setActiveTabId(sampleTab.id);
    }
    (window as unknown as Record<string, unknown>).__bradelTestLoad = (
      fileName: string,
      content: string,
      filePath = '',
      resolvedImageChips: Record<string, ResolvedAssetInfo> = {},
    ) => {
      const t: DocumentTab = {
        id: `tab-${tabSeq++}`,
        filePath,
        fileName,
        content,
        savedContent: content,
        mtimeMs: Date.now(),
        viewMode: 'read',
        externalUpdate: null,
        resolvedImageChips,
      };
      setTabs((prev) => [...prev, t]);
      setActiveTabId(t.id);
    };
  }, [isElectron]);

  // Render active tab Markdown
  const rendered = useMemo(() => {
    if (!activeTab) return null;
    return renderMarkdownDocument(activeTab.content, {
      docPath: activeTab.filePath,
      isElectron,
      resolvedImageChips: activeTab.resolvedImageChips,
      imageBaseDir: activeTab.imageBaseDir,
      missingImages: new Set(activeTab.missingImages ?? []),
    });
  }, [activeTab, isElectron]);

  // Find which of the document's local images don't exist, so they render as
  // "Screenshot not found" boxes instead of broken pictures. Re-checked when
  // the set of image paths changes or the file is reloaded from disk.
  const localImagePaths = useMemo(
    () => (rendered ? Array.from(new Set(rendered.localImages.map((i) => i.resolvedPath))) : []),
    [rendered],
  );
  const localImageKey = localImagePaths.join('\n');
  const activeTabIdForImages = activeTab?.id;
  const activeTabFilePath = activeTab?.filePath;
  const activeTabMtime = activeTab?.mtimeMs;
  useEffect(() => {
    if (!isElectron || !window.bradel || !activeTabIdForImages || !activeTabFilePath) return;
    const tabId = activeTabIdForImages;
    const paths = localImageKey ? localImageKey.split('\n') : [];
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void window.bradel!.findMissingImages(paths).then((missing) => {
        if (cancelled) return;
        setTabs((prev) =>
          prev.map((t) => {
            if (t.id !== tabId) return t;
            const current = t.missingImages ?? [];
            if (current.length === missing.length && current.every((p, i) => p === missing[i])) return t;
            return { ...t, missingImages: missing };
          }),
        );
      });
    }, 60);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isElectron, activeTabIdForImages, activeTabFilePath, activeTabMtime, localImageKey]);

  const missingImageCount = activeTab?.missingImages?.length ?? 0;

  const handleFindImagesFolder = useCallback(async () => {
    const tab = activeTab;
    if (!tab?.filePath || !window.bradel || !rendered) return;
    const missingSet = new Set(tab.missingImages ?? []);
    const hrefs = Array.from(
      new Set(rendered.localImages.filter((i) => missingSet.has(i.resolvedPath)).map((i) => i.raw)),
    );
    if (hrefs.length === 0) return;
    const result = await window.bradel.chooseImagesFolder(tab.filePath, hrefs);
    if (!result) return;
    if (!result.baseDir) {
      showToast(
        hrefs.length === 1
          ? 'The missing image is not in that folder.'
          : `None of the ${hrefs.length} missing images are in that folder.`,
        'error',
      );
      return;
    }
    const baseDir = result.baseDir;
    setTabs((prev) => prev.map((t) => (t.id === tab.id ? { ...t, imageBaseDir: baseDir, missingImages: [] } : t)));
    showToast(
      result.found === result.total
        ? `Found all ${result.total} missing images.`
        : `Found ${result.found} of ${result.total} missing images.`,
    );
  }, [activeTab, rendered, showToast]);

  // Automatically resolve inline-code screenshot filename candidates (e.g. `08_shift1_loading_or_intro.png`)
  useEffect(() => {
    if (!isElectron || !window.bradel || !activeTab || !activeTab.filePath || !rendered) return;
    const candidates = rendered.imageChipCandidates;
    if (candidates.length === 0) return;

    const unresolved = candidates.filter((c) => !(c in activeTab.resolvedImageChips));
    if (unresolved.length === 0) return;

    let cancelled = false;
    void window.bradel.resolveImageCandidates(activeTab.filePath, unresolved).then((found) => {
      if (cancelled) return;
      const merged: Record<string, ResolvedAssetInfo> = { ...activeTab.resolvedImageChips };
      for (const c of unresolved) {
        if (found[c]) {
          merged[c] = found[c];
        } else {
          merged[c] = { raw: c, resolvedPath: '', exists: false, assetUrl: '', fileName: c };
        }
      }
      setTabs((prev) =>
        prev.map((t) => (t.id === activeTab.id ? { ...t, resolvedImageChips: merged } : t)),
      );
    });

    return () => {
      cancelled = true;
    };
  }, [isElectron, activeTab, rendered]);

  // Close export popover on outside click
  useEffect(() => {
    if (!exportMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [exportMenuOpen]);

  // Persist user preferences helper
  const updatePrefs = useCallback(
    (partial: { theme?: 'light' | 'dark' | 'system'; readingWidth?: ReadingWidth; sidebarOpen?: boolean }) => {
      if (window.bradel) {
        void window.bradel.setPrefs(partial);
      }
    },
    [],
  );

  // Actions
  const handleOpenDialog = useCallback(async () => {
    if (window.bradel) {
      const docs = await window.bradel.openFileDialog();
      openLoadedDocuments(docs);
      return;
    }
    // Browser fallback file picker
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.md,.markdown,.mdx,.txt';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      const content = await file.text();
      openLoadedDocuments([
        {
          filePath: file.name,
          fileName: file.name,
          dirPath: '',
          content,
          mtimeMs: file.lastModified,
          sizeBytes: file.size,
        },
      ]);
    };
    input.click();
  }, [openLoadedDocuments]);

  const handleOpenFilePath = useCallback(
    async (filePath: string) => {
      if (!window.bradel) return;
      try {
        const doc = await window.bradel.readFile(filePath);
        openLoadedDocuments([doc]);
      } catch {
        showToast(`Could not open ${filePath}. Check that the file still exists.`, 'error');
      }
    },
    [openLoadedDocuments, showToast],
  );

  const handleNewDocument = useCallback(() => {
    const t: DocumentTab = {
      id: `tab-${tabSeq++}`,
      filePath: '',
      fileName: 'Untitled.md',
      content: NEW_DOCUMENT_TEMPLATE,
      savedContent: '',
      mtimeMs: Date.now(),
      viewMode: 'split',
      externalUpdate: null,
      resolvedImageChips: {},
    };
    setTabs((prev) => [...prev, t]);
    setActiveTabId(t.id);
  }, []);

  const handleOpenSample = useCallback(() => {
    const t: DocumentTab = {
      id: `tab-${tabSeq++}`,
      filePath: '',
      fileName: 'Feature Guide.md',
      content: SAMPLE_GUIDE_MARKDOWN,
      savedContent: SAMPLE_GUIDE_MARKDOWN,
      mtimeMs: Date.now(),
      viewMode: 'read',
      externalUpdate: null,
      resolvedImageChips: {},
    };
    setTabs((prev) => [...prev, t]);
    setActiveTabId(t.id);
  }, []);

  const handleCloseTab = useCallback(
    (tabId: string) => {
      setTabs((prev) => {
        const idx = prev.findIndex((t) => t.id === tabId);
        if (idx < 0) return prev;
        const closing = prev[idx];
        if (closing.filePath && window.bradel) {
          const stillOpenElsewhere = prev.some(
            (t) => t.id !== tabId && t.filePath.toLowerCase() === closing.filePath.toLowerCase(),
          );
          if (!stillOpenElsewhere) {
            void window.bradel.unwatchFile(closing.filePath);
          }
        }
        const next = prev.filter((t) => t.id !== tabId);
        const fallback = next[Math.min(idx, next.length - 1)] ?? null;
        setActiveTabId((current) => (current === tabId ? fallback?.id ?? null : current));
        return next;
      });
      setLightboxIndex(null);
    },
    [],
  );

  /**
   * Saves one tab. Returns true only when its content is now on disk, so callers
   * closing the tab never discard work after a failed or cancelled save.
   * Each tab is marked saved with the exact text that was written, so typing
   * during the save still shows as unsaved.
   */
  const saveTab = useCallback(
    async (tab: DocumentTab): Promise<boolean> => {
      const written = tab.content;
      if (!window.bradel) {
        setTabs((prev) => prev.map((t) => (t.id === tab.id ? { ...t, savedContent: written } : t)));
        showToast('Saved changes');
        return true;
      }
      if (tab.filePath) {
        const res = await window.bradel.saveFile(tab.filePath, written);
        if (res.ok) {
          setTabs((prev) =>
            prev.map((t) =>
              t.id === tab.id
                ? { ...t, savedContent: written, mtimeMs: res.mtimeMs, externalUpdate: null }
                : t,
            ),
          );
          showToast(`Saved ${tab.fileName}`);
          return true;
        }
        showToast(`Could not save ${tab.fileName}: ${res.error ?? 'Unknown error'}`, 'error');
        return false;
      }
      const res = await window.bradel.saveFileAs(tab.fileName, written);
      if (res.ok && res.filePath) {
        const newName = res.filePath.split(/[\\/]/).pop() || tab.fileName;
        setTabs((prev) =>
          prev.map((t) =>
            t.id === tab.id
              ? {
                  ...t,
                  filePath: res.filePath!,
                  fileName: newName,
                  savedContent: written,
                  mtimeMs: res.mtimeMs ?? Date.now(),
                  externalUpdate: null,
                }
              : t,
          ),
        );
        void window.bradel.watchFile(res.filePath);
        showToast(`Saved as ${newName}`);
        return true;
      }
      if (res.error) {
        showToast(`Could not save ${tab.fileName}: ${res.error}`, 'error');
      }
      return false;
    },
    [showToast],
  );

  const handleSave = useCallback(async () => {
    if (!activeTab) return;
    await saveTab(activeTab);
  }, [activeTab, saveTab]);

  /**
   * Closes a tab, first asking what to do with unsaved edits:
   * Save (close only if the save succeeds), Don't Save, or Cancel.
   */
  const requestCloseTab = useCallback(
    async (tabId: string) => {
      const tab = tabsRef.current.find((t) => t.id === tabId);
      if (!tab) return;
      if (needsSavePrompt(tab)) {
        setActiveTabId(tabId);
        let choice: 'save' | 'discard' | 'cancel';
        if (window.bradel?.confirmCloseUnsaved) {
          choice = await window.bradel.confirmCloseUnsaved(tab.fileName);
        } else {
          choice = window.confirm(`${tab.fileName} has unsaved changes. Close it and lose them?`)
            ? 'discard'
            : 'cancel';
        }
        if (choice === 'cancel') return;
        if (choice === 'save') {
          const latest = tabsRef.current.find((t) => t.id === tabId) ?? tab;
          const saved = await saveTab(latest);
          if (!saved) return;
        }
      }
      handleCloseTab(tabId);
    },
    [handleCloseTab, saveTab],
  );

  const handleSetViewMode = useCallback(
    (mode: ViewMode) => {
      if (!activeTab) return;
      setTabs((prev) => prev.map((t) => (t.id === activeTab.id ? { ...t, viewMode: mode } : t)));
    },
    [activeTab],
  );

  const handleToggleTheme = useCallback(() => {
    const next = effectiveTheme === 'dark' ? 'light' : 'dark';
    setThemePref(next);
    updatePrefs({ theme: next });
  }, [effectiveTheme, updatePrefs]);

  const handleToggleSidebar = useCallback(() => {
    setSidebarOpen((prev) => {
      const next = !prev;
      updatePrefs({ sidebarOpen: next });
      return next;
    });
  }, [updatePrefs]);

  const handleToggleWidth = useCallback(() => {
    setReadingWidth((prev) => {
      const next = prev === 'standard' ? 'wide' : 'standard';
      updatePrefs({ readingWidth: next });
      return next;
    });
  }, [updatePrefs]);

  const handleExportPdf = useCallback(async () => {
    setExportMenuOpen(false);
    if (!activeTab || !window.bradel) return;
    const res = await window.bradel.exportPdf(activeTab.fileName);
    if (res.ok && res.filePath) {
      showToast(`Exported PDF to ${res.filePath}`);
    } else if (res.error) {
      showToast(`PDF export failed: ${res.error}`, 'error');
    }
  }, [activeTab, showToast]);

  const handleExportHtml = useCallback(async () => {
    setExportMenuOpen(false);
    if (!activeTab || !window.bradel || !articleRef.current) return;
    const htmlSnapshot = articleRef.current.innerHTML;
    const res = await window.bradel.exportHtml(
      activeTab.fileName,
      activeTab.filePath,
      activeTab.fileName.replace(/\.[^.]+$/, ''),
      htmlSnapshot,
      effectiveTheme,
    );
    if (res.ok && res.filePath) {
      showToast(`Exported self-contained HTML to ${res.filePath}`);
    } else if (res.error) {
      showToast(`HTML export failed: ${res.error}`, 'error');
    }
  }, [activeTab, effectiveTheme, showToast]);

  const handleRegisterWindows = useCallback(async () => {
    setExportMenuOpen(false);
    if (!window.bradel) return;
    const res = await window.bradel.registerFileAssociation();
    showToast(res.message, res.ok ? 'info' : 'error');
  }, [showToast]);

  // macOS native menu bar actions
  useEffect(() => {
    if (!window.bradel?.onMenuAction) return;
    return window.bradel.onMenuAction((action) => {
      if (action === 'open') void handleOpenDialog();
      else if (action === 'new') handleNewDocument();
      else if (action === 'save') void handleSave();
      else if (action === 'close-tab' && activeTab) void requestCloseTab(activeTab.id);
      else if (action === 'find' && activeTab) setFindOpen(true);
      else if (action === 'toggle-sidebar') handleToggleSidebar();
      else if (action === 'toggle-theme') handleToggleTheme();
      else if (action === 'cycle-mode' && activeTab) {
        const order: ViewMode[] = ['read', 'split', 'source'];
        const next = order[(order.indexOf(activeTab.viewMode) + 1) % order.length];
        handleSetViewMode(next);
      }
    });
  }, [
    activeTab,
    requestCloseTab,
    handleNewDocument,
    handleOpenDialog,
    handleSave,
    handleSetViewMode,
    handleToggleSidebar,
    handleToggleTheme,
  ]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      const key = e.key.toLowerCase();

      if (key === 'o') {
        e.preventDefault();
        void handleOpenDialog();
      } else if (key === 'n') {
        e.preventDefault();
        handleNewDocument();
      } else if (key === 's') {
        e.preventDefault();
        void handleSave();
      } else if (key === 'w' && activeTab) {
        e.preventDefault();
        void requestCloseTab(activeTab.id);
      } else if (key === 'f' && activeTab) {
        e.preventDefault();
        setFindOpen(true);
      } else if (key === '\\') {
        e.preventDefault();
        handleToggleSidebar();
      } else if (key === 'e' && activeTab) {
        e.preventDefault();
        const order: ViewMode[] = ['read', 'split', 'source'];
        const next = order[(order.indexOf(activeTab.viewMode) + 1) % order.length];
        handleSetViewMode(next);
      } else if (key === 'd' && e.shiftKey) {
        e.preventDefault();
        handleToggleTheme();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeTab,
    requestCloseTab,
    handleNewDocument,
    handleOpenDialog,
    handleSave,
    handleSetViewMode,
    handleToggleSidebar,
    handleToggleTheme,
  ]);

  // Drag & drop Markdown files anywhere onto the window.
  // Only drags that carry files count: dragging selected text inside the
  // document or the Source editor must keep working and must not show the overlay.
  const isFileDrag = (e: React.DragEvent | DragEvent) =>
    Array.from(e.dataTransfer?.types ?? []).includes('Files');

  const handleDragOver = (e: React.DragEvent) => {
    if (!isFileDrag(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    if (!isDragOver) setIsDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    // dragleave fires every time the pointer crosses into a child element, so
    // hide the overlay only when the drag has actually left the window
    // (relatedTarget is null when leaving the page or cancelling with Esc).
    const next = e.relatedTarget as Node | null;
    if (!next || !e.currentTarget.contains(next)) setIsDragOver(false);
  };

  // Safety net: any drag that ends anywhere (drop outside, Esc, drop on a
  // child that stops the event) clears the overlay.
  useEffect(() => {
    if (!isDragOver) return;
    const clear = () => setIsDragOver(false);
    window.addEventListener('dragend', clear);
    window.addEventListener('drop', clear);
    window.addEventListener('blur', clear);
    return () => {
      window.removeEventListener('dragend', clear);
      window.removeEventListener('drop', clear);
      window.removeEventListener('blur', clear);
    };
  }, [isDragOver]);

  const handleDrop = async (e: React.DragEvent) => {
    if (!isFileDrag(e)) return;
    e.preventDefault();
    setIsDragOver(false);
    const files = Array.from(e.dataTransfer.files);
    if (files.length === 0) return;

    const docs: LoadedDocument[] = [];
    for (const file of files) {
      const localPath = window.bradel?.getPathForFile(file);
      if (localPath && window.bradel) {
        try {
          docs.push(await window.bradel.readFile(localPath));
          continue;
        } catch {
          // fallback below
        }
      }
      if (/\.(md|markdown|mdx|mdown|txt)$/i.test(file.name)) {
        const content = await file.text();
        docs.push({
          filePath: localPath || file.name,
          fileName: file.name,
          dirPath: '',
          content,
          mtimeMs: file.lastModified,
          sizeBytes: file.size,
        });
      }
    }
    if (docs.length > 0) {
      openLoadedDocuments(docs);
    } else {
      showToast('Drop a Markdown (.md) file to open it in Bradel.', 'error');
    }
  };

  const isDirty = activeTab ? activeTab.content !== activeTab.savedContent : false;
  const evidenceItems = rendered?.evidence ?? [];

  return (
    <div
      className={`bradel-shell${isMac ? ' is-mac' : ''}`}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Top Toolbar */}
      <header className="bradel-topbar">
        <div className="bradel-topbar-left">
          <button
            type="button"
            className={`bradel-icon-btn${sidebarOpen && activeTab ? ' is-active' : ''}`}
            onClick={handleToggleSidebar}
            disabled={!activeTab}
            aria-label="Toggle outline and images sidebar"
            title={`Toggle sidebar (${modKey}+\\)`}
          >
            <PanelLeft size={16} strokeWidth={1.7} />
          </button>

          <button
            type="button"
            className="bradel-icon-btn"
            onClick={() => void handleOpenDialog()}
            aria-label="Open Markdown file"
            title={`Open file (${modKey}+O)`}
          >
            <FolderOpen size={16} strokeWidth={1.7} />
          </button>

          <button
            type="button"
            className="bradel-icon-btn"
            onClick={handleNewDocument}
            aria-label="New Markdown document"
            title={`New document (${modKey}+N)`}
          >
            <FilePlus2 size={16} strokeWidth={1.7} />
          </button>

          {/* Multi-tab strip */}
          <div className="bradel-tabstrip" role="tablist" aria-label="Open documents">
            {tabs.map((tab) => {
              const tabDirty = tab.content !== tab.savedContent;
              const isActive = tab.id === activeTabId;
              return (
                <div
                  key={tab.id}
                  role="tab"
                  aria-selected={isActive}
                  className={`bradel-tab${isActive ? ' is-active' : ''}`}
                  onClick={() => {
                    setActiveTabId(tab.id);
                    setLightboxIndex(null);
                  }}
                  title={tab.filePath || tab.fileName}
                >
                  <FileText size={13} strokeWidth={1.7} className="bradel-tab-icon" aria-hidden="true" />
                  <span className="bradel-tab-label">{tab.fileName}</span>
                  {tabDirty && <span className="bradel-dirty-dot" aria-label="Unsaved changes" />}
                  <button
                    type="button"
                    className="bradel-tab-close"
                    onClick={(e) => {
                      e.stopPropagation();
                      void requestCloseTab(tab.id);
                    }}
                    aria-label={`Close ${tab.fileName}`}
                  >
                    <X size={12} strokeWidth={1.8} />
                  </button>
                </div>
              );
            })}
            {tabs.length > 0 && (
              <button
                type="button"
                className="bradel-tab-add"
                onClick={() => void handleOpenDialog()}
                aria-label="Open another document"
                title={`Open another file (${modKey}+O)`}
              >
                <Plus size={14} strokeWidth={1.7} />
              </button>
            )}
          </div>
        </div>

        <div className="bradel-topbar-right">
          {activeTab && (
            <>
              {/* Read / Split / Source Switch */}
              <div className="bradel-segmented" role="group" aria-label="View mode">
                <button
                  type="button"
                  className={`bradel-seg-btn${activeTab.viewMode === 'read' ? ' is-active' : ''}`}
                  onClick={() => handleSetViewMode('read')}
                  title="Read mode"
                  aria-label="Read mode"
                >
                  <BookOpen size={14} strokeWidth={1.7} />
                  <span className="bradel-seg-text">Read</span>
                </button>
                <button
                  type="button"
                  className={`bradel-seg-btn${activeTab.viewMode === 'split' ? ' is-active' : ''}`}
                  onClick={() => handleSetViewMode('split')}
                  title="Split edit mode"
                  aria-label="Split edit mode"
                >
                  <Columns2 size={14} strokeWidth={1.7} />
                  <span className="bradel-seg-text">Split</span>
                </button>
                <button
                  type="button"
                  className={`bradel-seg-btn${activeTab.viewMode === 'source' ? ' is-active' : ''}`}
                  onClick={() => handleSetViewMode('source')}
                  title="Raw Markdown source"
                  aria-label="Source mode"
                >
                  <Code2 size={14} strokeWidth={1.7} />
                  <span className="bradel-seg-text">Source</span>
                </button>
              </div>

              {isDirty && (
                <button
                  type="button"
                  className="bradel-btn-save"
                  onClick={() => void handleSave()}
                  title={`Save changes (${modKey}+S)`}
                >
                  <Save size={14} strokeWidth={1.7} />
                  <span>Save</span>
                </button>
              )}

              <button
                type="button"
                className={`bradel-icon-btn${findOpen ? ' is-active' : ''}`}
                onClick={() => setFindOpen((prev) => !prev)}
                aria-label="Find in document"
                title={`Find (${modKey}+F)`}
              >
                <Search size={15} strokeWidth={1.7} />
              </button>

              <button
                type="button"
                className="bradel-icon-btn bradel-hide-narrow"
                onClick={handleToggleWidth}
                aria-label={readingWidth === 'standard' ? 'Switch to wide layout' : 'Switch to standard reading width'}
                title={readingWidth === 'standard' ? 'Wide layout' : 'Standard reading width'}
              >
                {readingWidth === 'standard' ? (
                  <Maximize2 size={15} strokeWidth={1.7} />
                ) : (
                  <Minimize2 size={15} strokeWidth={1.7} />
                )}
              </button>

              <div className="bradel-menu-wrap" ref={exportMenuRef}>
                <button
                  type="button"
                  className={`bradel-icon-btn${exportMenuOpen ? ' is-active' : ''}`}
                  onClick={() => setExportMenuOpen((prev) => !prev)}
                  aria-label="Export and file actions"
                  aria-expanded={exportMenuOpen}
                  title="Export & file actions"
                >
                  <Download size={15} strokeWidth={1.7} />
                </button>
                {exportMenuOpen && (
                  <div className="bradel-popover" role="menu">
                    <button type="button" role="menuitem" className="bradel-popover-item" onClick={() => void handleExportPdf()}>
                      <FileText size={14} strokeWidth={1.7} />
                      <span>Export PDF</span>
                    </button>
                    <button type="button" role="menuitem" className="bradel-popover-item" onClick={() => void handleExportHtml()}>
                      <FileCode2 size={14} strokeWidth={1.7} />
                      <span>Export Self-Contained HTML</span>
                    </button>
                    {activeTab.filePath && isElectron && (
                      <button
                        type="button"
                        role="menuitem"
                        className="bradel-popover-item"
                        onClick={() => {
                          setExportMenuOpen(false);
                          void window.bradel?.revealInFolder(activeTab.filePath);
                        }}
                      >
                        <FolderOpen size={14} strokeWidth={1.7} />
                        <span>{isMac ? 'Reveal in Finder' : 'Show File in Explorer'}</span>
                      </button>
                    )}
                    {isElectron && isWindows && (
                      <>
                        <div className="bradel-popover-sep" />
                        <button type="button" role="menuitem" className="bradel-popover-item" onClick={() => void handleRegisterWindows()}>
                          <Link2 size={14} strokeWidth={1.7} />
                          <span>Register for Windows .md files</span>
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            </>
          )}

          <button
            type="button"
            className="bradel-icon-btn"
            onClick={handleToggleTheme}
            aria-label={effectiveTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            title={effectiveTheme === 'dark' ? `Light theme (${modKey}+Shift+D)` : `Dark theme (${modKey}+Shift+D)`}
          >
            {effectiveTheme === 'dark' ? <Sun size={16} strokeWidth={1.7} /> : <Moon size={16} strokeWidth={1.7} />}
          </button>
        </div>
      </header>

      {/* Main Workspace */}
      <div className="bradel-main">
        {!activeTab || !rendered ? (
          <WelcomeScreen
            recentFiles={recentFiles}
            onOpenDialog={() => void handleOpenDialog()}
            onNewDocument={handleNewDocument}
            onOpenRecent={(p) => void handleOpenFilePath(p)}
            onOpenSample={handleOpenSample}
            onRegisterWindows={() => void handleRegisterWindows()}
            isElectron={isElectron}
            isWindows={isWindows}
            modKey={modKey}
          />
        ) : (
          <>
            <Sidebar
              open={sidebarOpen}
              activeTab={sidebarTab}
              onChangeTab={setSidebarTab}
              headings={rendered.headings}
              activeHeadingId={activeHeadingId}
              onSelectHeading={(id) => {
                setActiveHeadingId(id);
                const el = articleRef.current?.querySelector<HTMLElement>(`[id="${CSS.escape(id)}"]`);
                el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
              evidence={evidenceItems}
              onSelectEvidence={(idx) => setLightboxIndex(idx)}
              onCloseMobile={() => setSidebarOpen(false)}
            />

            <div className="bradel-workspace">
              {/* External change conflict banner */}
              {activeTab.externalUpdate && (
                <div className="bradel-banner" role="status">
                  <RefreshCw size={14} strokeWidth={1.8} />
                  <span>This file was updated on disk while you have unsaved edits.</span>
                  <button
                    type="button"
                    className="bradel-banner-btn"
                    onClick={() => {
                      const updated = activeTab.externalUpdate!;
                      setTabs((prev) =>
                        prev.map((t) =>
                          t.id === activeTab.id
                            ? {
                                ...t,
                                content: updated.content,
                                savedContent: updated.content,
                                mtimeMs: updated.mtimeMs,
                                externalUpdate: null,
                              }
                            : t,
                        ),
                      );
                    }}
                  >
                    Reload from Disk
                  </button>
                  <button
                    type="button"
                    className="bradel-banner-btn is-subtle"
                    onClick={() =>
                      setTabs((prev) =>
                        prev.map((t) => (t.id === activeTab.id ? { ...t, externalUpdate: null } : t)),
                      )
                    }
                  >
                    Keep My Edits
                  </button>
                </div>
              )}

              {findOpen && activeTab.viewMode !== 'source' && (
                <FindBar
                  query={searchQuery}
                  matchCount={searchMatches}
                  activeIndex={activeSearchIndex}
                  onChangeQuery={(val) => {
                    setSearchQuery(val);
                    setActiveSearchIndex(0);
                  }}
                  onPrev={() => setActiveSearchIndex((i) => (searchMatches ? (i - 1 + searchMatches) % searchMatches : 0))}
                  onNext={() => setActiveSearchIndex((i) => (searchMatches ? (i + 1) % searchMatches : 0))}
                  onClose={() => {
                    setFindOpen(false);
                    setSearchQuery('');
                  }}
                />
              )}

              <div className={`bradel-panes mode-${activeTab.viewMode}`}>
                {(activeTab.viewMode === 'source' || activeTab.viewMode === 'split') && (
                  <div className="bradel-editor-pane">
                    <textarea
                      className="bradel-editor"
                      value={activeTab.content}
                      onChange={(e) => {
                        const val = e.target.value;
                        setTabs((prev) =>
                          prev.map((t) => (t.id === activeTab.id ? { ...t, content: val } : t)),
                        );
                      }}
                      spellCheck={false}
                      aria-label="Markdown source editor"
                    />
                  </div>
                )}

                {(activeTab.viewMode === 'read' || activeTab.viewMode === 'split') && (
                  <div className="bradel-reader-pane">
                    <MarkdownView
                      html={rendered.html}
                      theme={effectiveTheme}
                      readingWidth={readingWidth}
                      evidence={evidenceItems}
                      searchQuery={findOpen ? searchQuery : ''}
                      activeSearchIndex={activeSearchIndex}
                      onSearchMatchesChange={setSearchMatches}
                      onActiveHeadingChange={setActiveHeadingId}
                      onOpenLightbox={(idx) => setLightboxIndex(idx)}
                      onOpenLocalMarkdown={(filePath) => void handleOpenFilePath(filePath)}
                      onOpenLocalFile={(filePath) => void window.bradel?.openExternal(filePath)}
                      onOpenExternal={(url) => {
                        if (window.bradel) void window.bradel.openExternal(url);
                        else window.open(url, '_blank', 'noopener,noreferrer');
                      }}
                      onFindImagesFolder={isElectron && activeTab.filePath ? () => void handleFindImagesFolder() : undefined}
                      notice={
                        isElectron && activeTab.filePath && missingImageCount > 0 ? (
                          <div className="bradel-missing-banner" role="status">
                            <ImageOff size={16} strokeWidth={1.7} aria-hidden="true" />
                            <span>
                              <strong>
                                {missingImageCount === localImagePaths.length
                                  ? missingImageCount === 1
                                    ? 'The image wasn’t found'
                                    : `None of the ${missingImageCount} images were found`
                                  : missingImageCount === 1
                                    ? `1 of ${localImagePaths.length} images wasn’t found`
                                    : `${missingImageCount} of ${localImagePaths.length} images weren’t found`}
                              </strong>{' '}
                              {activeTab.imageBaseDir
                                ? `in ${activeTab.imageBaseDir}.`
                                : 'next to this document. It may have been moved or copied without its images folder.'}
                            </span>
                            <button type="button" className="bradel-missing-banner-btn" onClick={() => void handleFindImagesFolder()}>
                              Find images folder…
                            </button>
                          </div>
                        ) : null
                      }
                      scrollContainerRef={scrollContainerRef}
                      articleRef={articleRef}
                    />
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>

      {/* Quiet Bottom Status Strip */}
      {activeTab && rendered && (
        <footer className="bradel-statusbar">
          <div className="bradel-status-left">
            {activeTab.filePath ? (
              <button
                type="button"
                className="bradel-status-path"
                onClick={() => void window.bradel?.revealInFolder(activeTab.filePath)}
                title={isMac ? 'Click to reveal in Finder' : 'Click to show in Explorer'}
              >
                {activeTab.filePath}
              </button>
            ) : (
              <span className="bradel-status-muted">Unsaved draft</span>
            )}
          </div>
          <div className="bradel-status-right">
            {activeTab.filePath && isElectron && (
              <span className="bradel-status-item bradel-live-dot" title="Automatically reloads when changed on disk">
                <Check size={12} strokeWidth={2} />
                Live
              </span>
            )}
            {evidenceItems.length > 0 && (
              <button
                type="button"
                className="bradel-status-btn"
                onClick={() => {
                  setSidebarOpen(true);
                  setSidebarTab('evidence');
                }}
                title="Browse all screenshots in this document"
              >
                <ImageIcon size={12} strokeWidth={1.8} />
                <span>{evidenceItems.length} {evidenceItems.length === 1 ? 'image' : 'images'}</span>
              </button>
            )}
            <span className="bradel-status-item">
              {rendered.wordCount.toLocaleString()} words · {rendered.readingMinutes} min
            </span>
          </div>
        </footer>
      )}

      {/* Drag Overlay */}
      {isDragOver && (
        <div className="bradel-drop-overlay" aria-hidden="true">
          <div className="bradel-drop-card">
            <BookOpen size={28} strokeWidth={1.6} />
            <span>Drop Markdown file to open in Bradel</span>
          </div>
        </div>
      )}

      {/* Lightbox Overlay */}
      {lightboxIndex !== null && evidenceItems.length > 0 && (
        <Lightbox
          items={evidenceItems}
          activeIndex={lightboxIndex}
          onChangeIndex={setLightboxIndex}
          onClose={() => setLightboxIndex(null)}
          onRevealInFolder={(p) => void window.bradel?.revealInFolder(p)}
        />
      )}

      {/* Toast */}
      {toast && (
        <div className={`bradel-toast${toast.kind === 'error' ? ' is-error' : ''}`} role="status" aria-live="polite">
          {toast.text}
        </div>
      )}
    </div>
  );
};
