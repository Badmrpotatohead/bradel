import { describe, expect, it } from 'vitest';
import { isSafeToOpenDirectly } from '../electron/pathUtils';
import { NEW_DOCUMENT_TEMPLATE, needsSavePrompt, unsavedDocumentNames } from '../src/lib/unsaved';

describe('isSafeToOpenDirectly', () => {
  it('opens pictures, PDFs and text files', () => {
    for (const p of [
      'C:/reports/evidence/01.png',
      'C:/reports/shot.JPEG',
      '/Users/a/report.pdf',
      '/Users/a/data.csv',
      'notes/readme.md',
      'C:/logs/run.log',
    ]) {
      expect(isSafeToOpenDirectly(p), p).toBe(true);
    }
  });

  it('refuses anything that can run code', () => {
    for (const p of [
      'C:/Downloads/setup.exe',
      'C:/x/run.bat',
      'C:/x/run.cmd',
      'C:/x/script.ps1',
      'C:/x/shortcut.lnk',
      'C:/x/site.url',
      'C:/x/payload.js',
      'C:/x/payload.vbs',
      'C:/x/page.html',
      'C:/x/drawing.svg',
      '/Applications/Evil.app',
      '/Users/a/run.command',
      '/Users/a/install.sh',
      'C:/x/noextension',
    ]) {
      expect(isSafeToOpenDirectly(p), p).toBe(false);
    }
  });

  it('refuses disguised extensions', () => {
    expect(isSafeToOpenDirectly('C:/x/report.pdf.exe')).toBe(false);
    expect(isSafeToOpenDirectly('C:/x/setup.exe.')).toBe(false);
    expect(isSafeToOpenDirectly('C:/x/report.pdf ')).toBe(false);
    expect(isSafeToOpenDirectly('C:/x/report.pdf:evil.exe')).toBe(false);
  });
});

describe('needsSavePrompt', () => {
  const base = { filePath: 'C:/docs/a.md', fileName: 'a.md', content: 'x', savedContent: 'x' };

  it('does not prompt for a saved document', () => {
    expect(needsSavePrompt(base)).toBe(false);
  });

  it('prompts when a file on disk has edits', () => {
    expect(needsSavePrompt({ ...base, content: 'x edited' })).toBe(true);
  });

  it('does not prompt for an untouched new document', () => {
    expect(
      needsSavePrompt({ filePath: '', fileName: 'Untitled.md', content: NEW_DOCUMENT_TEMPLATE, savedContent: '' }),
    ).toBe(false);
  });

  it('prompts for a new document with typed text', () => {
    expect(
      needsSavePrompt({ filePath: '', fileName: 'Untitled.md', content: '# Plan\n\nStep one', savedContent: '' }),
    ).toBe(true);
  });

  it('lists only the documents with unsaved work', () => {
    expect(
      unsavedDocumentNames([
        base,
        { ...base, fileName: 'b.md', content: 'changed' },
        { filePath: '', fileName: 'Untitled.md', content: NEW_DOCUMENT_TEMPLATE, savedContent: '' },
      ]),
    ).toEqual(['b.md']);
  });
});
