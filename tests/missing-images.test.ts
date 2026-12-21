import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pickImageBaseDir } from '../electron/pathUtils';
import { renderMarkdownDocument } from '../src/lib/markdown';

describe('pickImageBaseDir', () => {
  // report/            <- the folder that should be chosen
  //   evidence/a.png
  //   evidence/b.png
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bradel-images-'));
  const report = path.join(root, 'report');
  const evidence = path.join(report, 'evidence');
  fs.mkdirSync(evidence, { recursive: true });
  fs.writeFileSync(path.join(evidence, 'a.png'), 'png');
  fs.writeFileSync(path.join(evidence, 'b.png'), 'png');
  const hrefs = ['evidence/a.png', 'evidence/b.png', 'evidence/gone.png'];

  it('uses the picked folder when the image folder is inside it', () => {
    expect(pickImageBaseDir(report, hrefs)).toEqual({ baseDir: report, found: 2 });
  });

  it('steps up when the image folder itself is picked', () => {
    expect(pickImageBaseDir(evidence, hrefs)).toEqual({ baseDir: report, found: 2 });
  });

  it('handles ./ prefixes and encoded spaces', () => {
    fs.writeFileSync(path.join(evidence, 'with space.png'), 'png');
    expect(pickImageBaseDir(report, ['./evidence/with%20space.png'])).toEqual({ baseDir: report, found: 1 });
  });

  it('returns null when none of the images are there', () => {
    expect(pickImageBaseDir(root, ['other/x.png'])).toBeNull();
  });

  it('ignores absolute paths and web links', () => {
    expect(pickImageBaseDir(report, [path.join(evidence, 'a.png'), 'https://x.test/a.png'])).toBeNull();
  });

  it('does not count non-image files', () => {
    fs.writeFileSync(path.join(evidence, 'notes.txt'), 'x');
    expect(pickImageBaseDir(report, ['evidence/notes.txt'])).toBeNull();
  });
});

describe('missing images in rendered Markdown', () => {
  const md = '# Report\n\n![The flare hits](evidence/a.png)\n\n![](evidence/b.png)\n\nSee [the log shot](evidence/c.png).\n';
  const docPath = 'C:/docs/report.md';

  it('lists every local image it links to', () => {
    const r = renderMarkdownDocument(md, { docPath, isElectron: true });
    expect(r.localImages.map((i) => i.raw)).toEqual(['evidence/a.png', 'evidence/b.png', 'evidence/c.png']);
    expect(r.localImages[0].resolvedPath).toBe('C:/docs/evidence/a.png');
  });

  it('renders a not-found box for a missing image and leaves it out of the gallery', () => {
    const r = renderMarkdownDocument(md, {
      docPath,
      isElectron: true,
      missingImages: new Set(['C:/docs/evidence/a.png', 'C:/docs/evidence/c.png']),
    });
    expect(r.html).toContain('Screenshot not found');
    expect(r.html).toContain('The flare hits');
    expect(r.html).toContain('data-bradel-find-images');
    expect(r.html).toContain('is-missing');
    expect(r.evidence.map((e) => e.fileName)).toEqual(['b.png']);
  });

  it('reads relative images from the chosen images folder', () => {
    const r = renderMarkdownDocument(md, { docPath, isElectron: true, imageBaseDir: 'D:\\originals\\report' });
    expect(r.localImages[0].resolvedPath).toBe('D:/originals/report/evidence/a.png');
    expect(r.html).toContain(encodeURIComponent('D:/originals/report/evidence/a.png'));
  });

  it('leaves web images alone', () => {
    const r = renderMarkdownDocument('![x](https://example.com/a.png)', { docPath, isElectron: true });
    expect(r.localImages).toEqual([]);
  });
});
