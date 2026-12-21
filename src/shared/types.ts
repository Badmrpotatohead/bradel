export type ThemeMode = 'light' | 'dark' | 'system';
export type ViewMode = 'read' | 'split' | 'source';
export type ReadingWidth = 'standard' | 'wide';

export interface RecentFileEntry {
  filePath: string;
  title: string;
  lastOpened: number;
}

export interface PersistedPrefs {
  theme: ThemeMode;
  readingWidth: ReadingWidth;
  sidebarOpen: boolean;
  recentFiles: RecentFileEntry[];
  /** Folder to read a document's relative images from, keyed by lower-cased document path. */
  imageFolders?: Record<string, string>;
}

export interface LoadedDocument {
  filePath: string;
  fileName: string;
  dirPath: string;
  content: string;
  mtimeMs: number;
  sizeBytes: number;
  /** Folder chosen earlier with "Find images folder…", if any. */
  imageBaseDir?: string;
}

export interface ResolvedAssetInfo {
  raw: string;
  resolvedPath: string;
  exists: boolean;
  assetUrl: string;
  fileName: string;
  sizeBytes?: number;
}

export interface EvidenceImageItem {
  id: string;
  src: string;
  resolvedPath: string;
  caption: string;
  fileName: string;
  sourceKind: 'embedded' | 'linked' | 'inferred';
}

export interface HeadingItem {
  id: string;
  level: number;
  text: string;
}

export interface BradelAPI {
  openFileDialog: () => Promise<LoadedDocument[]>;
  readFile: (filePath: string) => Promise<LoadedDocument>;
  saveFile: (filePath: string, content: string) => Promise<{ ok: boolean; mtimeMs: number; error?: string }>;
  saveFileAs: (suggestedName: string, content: string) => Promise<{ ok: boolean; filePath?: string; mtimeMs?: number; error?: string }>;
  setUnsavedDocuments: (names: string[]) => Promise<void>;
  confirmCloseUnsaved: (fileName: string) => Promise<'save' | 'discard' | 'cancel'>;
  watchFile: (filePath: string) => Promise<void>;
  unwatchFile: (filePath: string) => Promise<void>;
  getPrefs: () => Promise<PersistedPrefs>;
  /** Returns the paths in `paths` that are not image files Bradel can show. */
  findMissingImages: (paths: string[]) => Promise<string[]>;
  /** Asks for the folder holding a document's images; null when cancelled. */
  chooseImagesFolder: (
    docPath: string,
    missingHrefs: string[],
  ) => Promise<{ baseDir: string; found: number; total: number } | { baseDir: null; found: 0; total: number } | null>;
  setPrefs: (partial: Partial<PersistedPrefs>) => Promise<PersistedPrefs>;
  resolveImageCandidates: (docPath: string, candidates: string[]) => Promise<Record<string, ResolvedAssetInfo>>;
  resolveLocalPath: (docPath: string, href: string) => Promise<ResolvedAssetInfo>;
  revealInFolder: (targetPath: string) => Promise<void>;
  openExternal: (target: string) => Promise<void>;
  exportPdf: (suggestedName: string) => Promise<{ ok: boolean; filePath?: string; error?: string }>;
  exportHtml: (suggestedName: string, docPath: string, title: string, renderedHtml: string, theme: 'light' | 'dark') => Promise<{ ok: boolean; filePath?: string; error?: string }>;
  registerFileAssociation: () => Promise<{ ok: boolean; message: string }>;
  onOpenFiles: (cb: (files: LoadedDocument[]) => void) => () => void;
  onFileChanged: (cb: (doc: LoadedDocument) => void) => () => void;
  onMenuAction: (cb: (action: string) => void) => () => void;
  getPlatform: () => string;
  getInitialFiles: () => Promise<LoadedDocument[]>;
  getPathForFile: (file: File) => string;
}

declare global {
  interface Window {
    bradel?: BradelAPI;
  }
}
