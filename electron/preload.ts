import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type { BradelAPI, LoadedDocument, PersistedPrefs } from '../src/shared/types';

const api: BradelAPI = {
  openFileDialog: () => ipcRenderer.invoke('bradel:open-file-dialog'),
  readFile: (filePath: string) => ipcRenderer.invoke('bradel:read-file', filePath),
  saveFile: (filePath: string, content: string) => ipcRenderer.invoke('bradel:save-file', filePath, content),
  saveFileAs: (suggestedName: string, content: string) => ipcRenderer.invoke('bradel:save-file-as', suggestedName, content),
  setUnsavedDocuments: (names: string[]) => ipcRenderer.invoke('bradel:set-unsaved-documents', names),
  confirmCloseUnsaved: (fileName: string) => ipcRenderer.invoke('bradel:confirm-close-unsaved', fileName),
  watchFile: (filePath: string) => ipcRenderer.invoke('bradel:watch-file', filePath),
  unwatchFile: (filePath: string) => ipcRenderer.invoke('bradel:unwatch-file', filePath),
  getPrefs: () => ipcRenderer.invoke('bradel:get-prefs'),
  findMissingImages: (paths: string[]) => ipcRenderer.invoke('bradel:find-missing-images', paths),
  chooseImagesFolder: (docPath: string, missingHrefs: string[]) =>
    ipcRenderer.invoke('bradel:choose-images-folder', docPath, missingHrefs),
  setPrefs: (partial: Partial<PersistedPrefs>) => ipcRenderer.invoke('bradel:set-prefs', partial),
  resolveImageCandidates: (docPath: string, candidates: string[]) =>
    ipcRenderer.invoke('bradel:resolve-image-candidates', docPath, candidates),
  resolveLocalPath: (docPath: string, href: string) =>
    ipcRenderer.invoke('bradel:resolve-local-path', docPath, href),
  revealInFolder: (targetPath: string) => ipcRenderer.invoke('bradel:reveal-in-folder', targetPath),
  openExternal: (target: string) => ipcRenderer.invoke('bradel:open-external', target),
  exportPdf: (suggestedName: string) => ipcRenderer.invoke('bradel:export-pdf', suggestedName),
  exportHtml: (suggestedName: string, docPath: string, title: string, renderedHtml: string, theme: 'light' | 'dark') =>
    ipcRenderer.invoke('bradel:export-html', suggestedName, docPath, title, renderedHtml, theme),
  registerFileAssociation: () => ipcRenderer.invoke('bradel:register-file-association'),
  getInitialFiles: () => ipcRenderer.invoke('bradel:get-initial-files'),
  onOpenFiles: (cb: (files: LoadedDocument[]) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, files: LoadedDocument[]) => cb(files);
    ipcRenderer.on('bradel:open-files', listener);
    return () => ipcRenderer.removeListener('bradel:open-files', listener);
  },
  onFileChanged: (cb: (doc: LoadedDocument) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, doc: LoadedDocument) => cb(doc);
    ipcRenderer.on('bradel:file-changed', listener);
    return () => ipcRenderer.removeListener('bradel:file-changed', listener);
  },
  onMenuAction: (cb: (action: string) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, action: string) => cb(action);
    ipcRenderer.on('bradel:menu-action', listener);
    return () => ipcRenderer.removeListener('bradel:menu-action', listener);
  },
  getPlatform: () => process.platform,
  getPathForFile: (file: File) => {
    try {
      return webUtils.getPathForFile(file);
    } catch {
      return '';
    }
  },
};

contextBridge.exposeInMainWorld('bradel', api);
