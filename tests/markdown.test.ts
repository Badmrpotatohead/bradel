import { describe, expect, it } from 'vitest';
import { renderMarkdownDocument, extractInlineImageCandidates } from '../src/lib/markdown';
import { resolveLocalFilePathClient, toAssetSrc } from '../src/lib/clientPathUtils';

describe('clientPathUtils', () => {
  it('resolves relative, Windows absolute, and file:/// image paths cleanly', () => {
    const doc = 'C:/Users/alice/reports/demo_critique.md';

    expect(resolveLocalFilePathClient(doc, 'evidence/01_title.png')).toBe(
      'C:/Users/alice/reports/evidence/01_title.png',
    );

    expect(
      resolveLocalFilePathClient(doc, 'file:///C:/Users/alice/My%20Pics/02_shot.png'),
    ).toBe('C:/Users/alice/My Pics/02_shot.png');

    expect(resolveLocalFilePathClient(doc, 'D:/Projects/demo/screens/03.webp')).toBe(
      'D:/Projects/demo/screens/03.webp',
    );
  });

  it('builds bradel-asset:// URLs in Electron mode', () => {
    const res = toAssetSrc('C:/reports/test.md', 'evidence/hero.png', true);
    expect(res.src).toContain('bradel-asset://local/?path=');
    expect(decodeURIComponent(res.src.split('path=')[1])).toBe('C:/reports/evidence/hero.png');
  });
});

describe('renderMarkdownDocument', () => {
  it('renders GitHub alerts, tables, clickable screenshot links, and inferred screenshot chips', () => {
    const md = `# Critique Title

> [!IMPORTANT]
> ### Verification Boundary
> Observed live on desktop.

See [08_loading.png](file:///C:/reports/evidence/08_loading.png) and also \`09_gameplay.png\`.

![Hero Banner](C:/reports/evidence/01_hero.png)

Price is \$5,000 or $14.99, while formula is $x^2 + y^2 = z^2$.
`;

    const candidates = extractInlineImageCandidates(md);
    expect(candidates).toEqual(['09_gameplay.png']);

    const result = renderMarkdownDocument(md, {
      docPath: 'C:/reports/critique.md',
      isElectron: true,
      resolvedImageChips: {
        '09_gameplay.png': {
          raw: '09_gameplay.png',
          resolvedPath: 'C:/reports/evidence/09_gameplay.png',
          exists: true,
          assetUrl: 'bradel-asset://local/?path=C%3A%2Freports%2Fevidence%2F09_gameplay.png',
          fileName: '09_gameplay.png',
        },
      },
    });

    expect(result.html).toContain('bradel-alert-important');
    expect(result.html).toContain('data-bradel-evidence-index="0"');
    expect(result.html).toContain('bradel-image-chip');
    expect(result.html).toContain('katex');
    // Currency values should remain readable, not converted into broken math
    expect(result.html).toContain('$5,000');
    expect(result.html).toContain('$14.99');
    expect(result.evidence.length).toBe(3);
    expect(result.headings.map((h) => h.text)).toEqual(['Critique Title', 'Verification Boundary']);
  });

  it('renders Antigravity carousels with slide dividers', () => {
    const md = `\`\`\`\`carousel
![Slide 1](evidence/a.png)
<!-- slide -->
![Slide 2](evidence/b.png)
\`\`\`\``;

    const result = renderMarkdownDocument(md, {
      docPath: 'C:/reports/test.md',
      isElectron: true,
    });

    expect(result.html).toContain('bradel-carousel');
    expect(result.html).toContain('1 / 2');
    expect(result.evidence.length).toBe(2);
  });
});
