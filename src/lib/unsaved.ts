/** Starting text of a new document from File > New. */
export const NEW_DOCUMENT_TEMPLATE = '# Untitled\n\n';

export interface UnsavedCheckTab {
  filePath: string;
  fileName: string;
  content: string;
  savedContent: string;
}

/**
 * True when closing this tab would lose work the user typed. A new, never-saved
 * document that still holds only the starting template has nothing to lose.
 */
export function needsSavePrompt(tab: UnsavedCheckTab): boolean {
  if (tab.content === tab.savedContent) return false;
  if (!tab.filePath && tab.content === NEW_DOCUMENT_TEMPLATE) return false;
  return true;
}

/** File names of every tab with work that would be lost on close. */
export function unsavedDocumentNames(tabs: UnsavedCheckTab[]): string[] {
  return tabs.filter(needsSavePrompt).map((t) => t.fileName);
}
