import { Marked } from 'marked';
import hljs from 'highlight.js';
import katex from 'katex';
import DOMPurify from 'dompurify';
import type { EvidenceImageItem, HeadingItem, ResolvedAssetInfo } from '../shared/types';
import {
  getBaseName,
  isAnchorHref,
  isExternalHref,
  isImageHref,
  isMarkdownHref,
  resolveLocalFilePathClient,
  toAssetSrc,
} from './clientPathUtils';

export interface RenderMarkdownOptions {
  docPath: string;
  isElectron: boolean;
  resolvedImageChips?: Record<string, ResolvedAssetInfo>;
  /** Folder to read relative image links from instead of the document's own folder. */
  imageBaseDir?: string;
  /** Resolved paths of local images known not to exist; these render as "not found" boxes. */
  missingImages?: ReadonlySet<string>;
}

export interface LocalImageRef {
  /** The link exactly as written in the Markdown. */
  raw: string;
  resolvedPath: string;
}

export interface RenderedMarkdownResult {
  html: string;
  headings: HeadingItem[];
  evidence: EvidenceImageItem[];
  imageChipCandidates: string[];
  /** Every local image the document embeds or links to, missing or not. */
  localImages: LocalImageRef[];
  wordCount: number;
  readingMinutes: number;
}

const ALERT_TYPES: Record<string, { label: string; kind: string }> = {
  NOTE: { label: 'Note', kind: 'note' },
  TIP: { label: 'Tip', kind: 'tip' },
  IMPORTANT: { label: 'Important', kind: 'important' },
  WARNING: { label: 'Warning', kind: 'warning' },
  CAUTION: { label: 'Caution', kind: 'caution' },
};

const ALERT_ICONS: Record<string, string> = {
  note: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>',
  tip: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/></svg>',
  important: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><path d="M12 7v4"/><path d="M12 15h.01"/></svg>',
  warning: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>',
  caution: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="7.86 2 16.14 2 22 7.86 22 16.14 16.14 22 7.86 22 2 16.14 2 7.86 7.86 2"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/></svg>',
};

const MISSING_IMAGE_ICON =
  '<svg class="bradel-missing-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="2" y1="2" x2="22" y2="22"/><path d="M10.41 10.41a2 2 0 1 1-2.83-2.83"/><line x1="13.5" y1="13.5" x2="6" y2="21"/><line x1="18" y1="12" x2="21" y2="15"/><path d="M3.59 3.59A1.99 1.99 0 0 0 3 5v14a2 2 0 0 0 2 2h14c.55 0 1.052-.22 1.41-.59"/><path d="M21 15V5a2 2 0 0 0-2-2H9"/></svg>';

const INLINE_IMAGE_ICON =
  '<svg class="bradel-chip-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/></svg>';

const IMAGE_FILENAME_ONLY_RE = /^[a-zA-Z0-9._\-\/\\ ]+\.(png|jpe?g|gif|webp|svg|avif|bmp)$/i;

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'");
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function slugifyHeading(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/<[^>]+>/g, '')
      .replace(/[^\w\s-]/g, '')
      .trim()
      .replace(/\s+/g, '-') || 'section'
  );
}

function renderKatexSafe(expr: string, displayMode: boolean): string {
  try {
    return katex.renderToString(expr.trim(), {
      displayMode,
      throwOnError: false,
      strict: false,
    });
  } catch {
    return escapeHtml(expr);
  }
}

/**
 * Replaces math expressions outside fenced/inline code with stable placeholders so marked
 * does not mangle LaTeX underscores or backslashes. Carefully ignores currency ($100, \$5,000).
 */
function extractMathPlaceholders(markdown: string): { text: string; placeholders: Map<string, string> } {
  const placeholders = new Map<string, string>();
  let idx = 0;

  const store = (rendered: string): string => {
    const key = `@@BRADEL_MATH_${idx++}@@`;
    placeholders.set(key, rendered);
    return key;
  };

  // Protect fenced code blocks and inline code spans first
  const codeVault = new Map<string, string>();
  let codeIdx = 0;
  let working = markdown.replace(/(^|\n)(`{3,}|~{3,})[^\n]*\n[\s\S]*?\n\2[ \t]*(?=\n|$)/g, (m) => {
    const k = `@@BRADEL_CODE_${codeIdx++}@@`;
    codeVault.set(k, m);
    return k;
  });

  working = working.replace(/(`+)([\s\S]*?)\1/g, (m) => {
    const k = `@@BRADEL_CODE_${codeIdx++}@@`;
    codeVault.set(k, m);
    return k;
  });

  // Block math: $$...$$
  working = working.replace(/\$\$([\s\S]+?)\$\$/g, (_m, expr: string) => {
    return `\n\n<div class="bradel-math-block">${store(renderKatexSafe(expr, true))}</div>\n\n`;
  });

  // Block math: \[...\]
  working = working.replace(/\\\[([\s\S]+?)\\\]/g, (_m, expr: string) => {
    return `\n\n<div class="bradel-math-block">${store(renderKatexSafe(expr, true))}</div>\n\n`;
  });

  // Inline math: \(...\)
  working = working.replace(/\\\((.+?)\\\)/g, (_m, expr: string) => {
    return `<span class="bradel-math-inline">${store(renderKatexSafe(expr, false))}</span>`;
  });

  // Inline math: $...$ (avoid currency like "$5" or "$100" — require non-space boundaries and non-numeric-only)
  working = working.replace(/(^|[^\\$])\$(?!\s)([^$\n]+?)(?<!\s)\$(?!\d)/g, (full, prefix: string, expr: string) => {
    // Reject obvious currency pairs like "$5 to $10" or pure numbers/commas
    if (/^\d[\d,.\s]*$/.test(expr.trim())) return full;
    if (/\s+(?:to|and|or|vs\.?|per|for)\s+/i.test(expr) && !/[\\^_{}=+\-*/]/.test(expr)) return full;
    return `${prefix}<span class="bradel-math-inline">${store(renderKatexSafe(expr, false))}</span>`;
  });

  // Restore code blocks
  for (const [k, v] of codeVault.entries()) {
    working = working.replace(k, () => v);
  }

  return { text: working, placeholders };
}

/**
 * Extracts Antigravity-style ````carousel blocks with <!-- slide --> dividers before marked runs.
 */
function extractCarousels(
  markdown: string,
  renderSlideFn: (slideMd: string) => string,
): { text: string; carousels: Map<string, string> } {
  const carousels = new Map<string, string>();
  let idx = 0;

  const text = markdown.replace(/(^|\n)(`{3,})carousel[ \t]*\r?\n([\s\S]*?)\r?\n\2[ \t]*(?=\r?\n|$)/g, (_m, lead: string, _fence: string, body: string) => {
    const slides = body
      .split(/<!--\s*slide\s*-->/i)
      .map((s) => s.trim())
      .filter(Boolean);

    if (slides.length === 0) return '';

    const renderedSlides = slides
      .map(
        (slideMd, sIdx) =>
          `<div class="bradel-carousel-slide${sIdx === 0 ? ' is-active' : ''}" data-slide-index="${sIdx}">${renderSlideFn(slideMd)}</div>`,
      )
      .join('');

    const html = `<div class="bradel-carousel" data-carousel-count="${slides.length}" data-carousel-active="0">
      <div class="bradel-carousel-viewport">${renderedSlides}</div>
      <div class="bradel-carousel-controls">
        <button type="button" class="bradel-carousel-btn" data-carousel-dir="-1" aria-label="Previous slide">Prev</button>
        <span class="bradel-carousel-counter">1 / ${slides.length}</span>
        <button type="button" class="bradel-carousel-btn" data-carousel-dir="1" aria-label="Next slide">Next</button>
      </div>
    </div>`;

    const key = `@@BRADEL_CAROUSEL_${idx++}@@`;
    carousels.set(key, html);
    return `${lead}\n\n${key}\n\n`;
  });

  return { text, carousels };
}

export function extractInlineImageCandidates(markdown: string): string[] {
  const found = new Set<string>();
  // Strip fenced code blocks first so we don't scan large code blocks
  const withoutFences = markdown.replace(/(^|\n)(`{3,}|~{3,})[^\n]*\n[\s\S]*?\n\2[ \t]*(?=\n|$)/g, '\n');
  const re = /`([^`\n]{3,180})`/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(withoutFences)) !== null) {
    const text = match[1].trim();
    if (IMAGE_FILENAME_ONLY_RE.test(text)) {
      found.add(text);
    }
  }
  return [...found];
}

export function renderMarkdownDocument(
  rawMarkdown: string,
  options: RenderMarkdownOptions,
): RenderedMarkdownResult {
  const headings: HeadingItem[] = [];
  const slugCounts = new Map<string, number>();
  const evidence: EvidenceImageItem[] = [];
  const evidenceByKey = new Map<string, number>();
  const imageChipCandidates = extractInlineImageCandidates(rawMarkdown);
  const localImages: LocalImageRef[] = [];
  // Relative images resolve against the chosen images folder when there is one.
  const imageDocPath = options.imageBaseDir
    ? `${options.imageBaseDir.replace(/[\\/]+$/, '')}/_bradel_doc_.md`
    : options.docPath;
  const resolveImage = (rawHref: string) => {
    const result = toAssetSrc(imageDocPath, rawHref, options.isElectron);
    const isLocal = !isExternalHref(rawHref.trim()) || /^file:\/\//i.test(rawHref.trim());
    if (isLocal && result.resolvedPath) localImages.push({ raw: rawHref.trim(), resolvedPath: result.resolvedPath });
    const missing = isLocal && !!options.missingImages?.has(result.resolvedPath);
    return { ...result, missing };
  };

  const registerEvidence = (
    src: string,
    resolvedPath: string,
    caption: string,
    fileName: string,
    sourceKind: EvidenceImageItem['sourceKind'],
  ): number => {
    const key = resolvedPath.toLowerCase();
    const existing = evidenceByKey.get(key);
    if (existing !== undefined) {
      // Upgrade caption if previous entry only had filename
      if (caption && caption !== fileName && evidence[existing].caption === evidence[existing].fileName) {
        evidence[existing].caption = caption;
      }
      return existing;
    }
    const index = evidence.length;
    evidence.push({
      id: `ev-${index}`,
      src,
      resolvedPath,
      caption: caption || fileName,
      fileName,
      sourceKind,
    });
    evidenceByKey.set(key, index);
    return index;
  };

  const createConfiguredMarked = () => {
    const instance = new Marked({
      gfm: true,
      breaks: false,
    });

    instance.use({
      renderer: {
        heading({ tokens, depth }) {
          const innerHtml = this.parser.parseInline(tokens);
          const plainText = decodeHtmlEntities(innerHtml.replace(/<[^>]+>/g, '').trim());
          const baseSlug = slugifyHeading(plainText);
          const count = slugCounts.get(baseSlug) ?? 0;
          slugCounts.set(baseSlug, count + 1);
          const id = count === 0 ? baseSlug : `${baseSlug}-${count}`;
          headings.push({ id, level: depth, text: plainText });
          return `<h${depth} id="${id}" class="bradel-heading">${innerHtml}</h${depth}>\n`;
        },

        code({ text, lang }) {
          const cleanLang = (lang || '').trim().split(/\s+/)[0]?.toLowerCase() || '';
          if (cleanLang === 'mermaid') {
            const encoded = encodeURIComponent(text);
            return `<div class="bradel-mermaid" data-mermaid="${encoded}"><pre class="bradel-mermaid-fallback"><code>${escapeHtml(text)}</code></pre></div>\n`;
          }

          let highlighted: string;
          let displayLang = cleanLang || 'text';
          if (cleanLang && hljs.getLanguage(cleanLang)) {
            highlighted = hljs.highlight(text, { language: cleanLang }).value;
          } else {
            highlighted = escapeHtml(text);
          }

          const encodedCopy = encodeURIComponent(text);
          return `<div class="bradel-code-block">
            <div class="bradel-code-header">
              <span class="bradel-code-lang">${escapeHtml(displayLang)}</span>
              <button type="button" class="bradel-copy-btn" data-copy-code="${encodedCopy}" aria-label="Copy code">Copy</button>
            </div>
            <pre><code class="hljs language-${escapeHtml(displayLang)}">${highlighted}</code></pre>
          </div>\n`;
        },

        codespan({ text }) {
          const trimmed = text.trim();
          const resolved = options.resolvedImageChips?.[trimmed];
          if (resolved && resolved.exists) {
            const evIdx = registerEvidence(
              resolved.assetUrl,
              resolved.resolvedPath,
              resolved.fileName,
              resolved.fileName,
              'inferred',
            );
            return `<button type="button" class="bradel-image-chip" data-bradel-evidence-index="${evIdx}" data-bradel-path="${escapeHtml(resolved.resolvedPath)}" title="Open screenshot ${escapeHtml(resolved.fileName)}">${INLINE_IMAGE_ICON}<span>${escapeHtml(trimmed)}</span></button>`;
          }
          return `<code>${escapeHtml(text)}</code>`;
        },

        image({ href, title, text }) {
          const rawHref = href || '';
          const { src, resolvedPath, missing } = resolveImage(rawHref);
          const fileName = getBaseName(resolvedPath || rawHref);
          const caption = (text || title || '').trim();
          if (missing) {
            const captionText = caption && caption !== fileName ? `<span class="bradel-missing-caption">${escapeHtml(caption)}</span>` : '';
            return `<figure class="bradel-figure bradel-missing-image" data-bradel-path="${escapeHtml(resolvedPath)}">
              <div class="bradel-missing-body">
                ${MISSING_IMAGE_ICON}
                <div class="bradel-missing-text">
                  <strong>Screenshot not found</strong>
                  ${captionText}
                  <code title="${escapeHtml(resolvedPath)}">${escapeHtml(rawHref.trim())}</code>
                </div>
                <button type="button" class="bradel-missing-find" data-bradel-find-images="1">Find images folder…</button>
              </div>
            </figure>`;
          }
          const evIdx = registerEvidence(src, resolvedPath, caption || fileName, fileName, 'embedded');

          const captionHtml = caption
            ? `<figcaption class="bradel-figcaption">${escapeHtml(caption)}</figcaption>`
            : '';

          return `<figure class="bradel-figure">
            <button type="button" class="bradel-figure-trigger" data-bradel-evidence-index="${evIdx}" aria-label="Inspect screenshot: ${escapeHtml(caption || fileName)}">
              <img src="${escapeHtml(src)}" alt="${escapeHtml(caption || fileName)}" loading="lazy" data-bradel-path="${escapeHtml(resolvedPath)}" />
            </button>
            ${captionHtml}
          </figure>`;
        },

        link({ href, title, tokens }) {
          const rawHref = (href || '').trim();
          const labelHtml = this.parser.parseInline(tokens);
          const labelPlain = labelHtml.replace(/<[^>]+>/g, '').trim();
          const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';

          if (isAnchorHref(rawHref)) {
            return `<a href="${escapeHtml(rawHref)}" class="bradel-anchor-link"${titleAttr}>${labelHtml}</a>`;
          }

          if (isExternalHref(rawHref) && !/^file:\/\//i.test(rawHref)) {
            return `<a href="${escapeHtml(rawHref)}" class="bradel-external-link" data-bradel-external="${escapeHtml(rawHref)}"${titleAttr}>${labelHtml}</a>`;
          }

          if (isImageHref(rawHref)) {
            const { src, resolvedPath, missing } = resolveImage(rawHref);
            const fileName = getBaseName(resolvedPath || rawHref);
            if (missing) {
              return `<span class="bradel-image-link is-missing" data-bradel-path="${escapeHtml(resolvedPath)}" title="Screenshot not found: ${escapeHtml(rawHref)}">${MISSING_IMAGE_ICON}<span>${labelHtml}</span></span>`;
            }
            const evIdx = registerEvidence(src, resolvedPath, labelPlain || fileName, fileName, 'linked');
            return `<a href="${escapeHtml(rawHref)}" class="bradel-image-link" data-bradel-evidence-index="${evIdx}" data-bradel-path="${escapeHtml(resolvedPath)}" title="Open screenshot ${escapeHtml(fileName)}">${INLINE_IMAGE_ICON}<span>${labelHtml}</span></a>`;
          }

          const resolvedPath = resolveLocalFilePathClient(options.docPath, rawHref);
          const linkKind = isMarkdownHref(rawHref) ? 'markdown' : 'file';
          return `<a href="${escapeHtml(rawHref)}" class="bradel-local-link" data-bradel-local-kind="${linkKind}" data-bradel-path="${escapeHtml(resolvedPath)}"${titleAttr}>${labelHtml}</a>`;
        },

        blockquote({ tokens }) {
          const bodyHtml = this.parser.parse(tokens);
          // Match GitHub-style alert syntax: <p>[!IMPORTANT]<br>...</p> or <p>[!NOTE]</p>...
          const alertMatch = bodyHtml.match(/^\s*<p>\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*(?:<br\s*\/?>\s*)?([\s\S]*?)<\/p>([\s\S]*)$/i);
          if (alertMatch) {
            const meta = ALERT_TYPES[alertMatch[1].toUpperCase()];
            if (meta) {
              const firstParaRemainder = alertMatch[2].trim();
              const rest = alertMatch[3] || '';
              const contentHtml = `${firstParaRemainder ? `<p>${firstParaRemainder}</p>` : ''}${rest}`;
              const icon = ALERT_ICONS[meta.kind] ?? '';
              return `<aside class="bradel-alert bradel-alert-${meta.kind}" role="note">
                <div class="bradel-alert-title">${icon}<span>${meta.label}</span></div>
                <div class="bradel-alert-body">${contentHtml}</div>
              </aside>\n`;
            }
          }
          return `<blockquote>${bodyHtml}</blockquote>\n`;
        },

        table(token) {
          // Wrap tables in a horizontal-scroll container so wide scorecards never clip
          const headerCells = token.header
            .map((cell, idx) => {
              const align = token.align[idx];
              const style = align ? ` style="text-align:${align}"` : '';
              return `<th${style}>${this.parser.parseInline(cell.tokens)}</th>`;
            })
            .join('');

          const bodyRows = token.rows
            .map((row) => {
              const cells = row
                .map((cell, idx) => {
                  const align = token.align[idx];
                  const style = align ? ` style="text-align:${align}"` : '';
                  return `<td${style}>${this.parser.parseInline(cell.tokens)}</td>`;
                })
                .join('');
              return `<tr>${cells}</tr>`;
            })
            .join('');

          return `<div class="bradel-table-wrap"><table><thead><tr>${headerCells}</tr></thead><tbody>${bodyRows}</tbody></table></div>\n`;
        },
      },
    });

    return instance;
  };

  const md = createConfiguredMarked();

  // 1. Extract carousels first
  const { text: afterCarousels, carousels } = extractCarousels(rawMarkdown, (slideMd) => {
    const { text: slideMathText, placeholders: slidePlaceholders } = extractMathPlaceholders(slideMd);
    let slideHtml = md.parse(slideMathText) as string;
    for (const [k, v] of slidePlaceholders.entries()) {
      slideHtml = slideHtml.replace(k, () => v);
    }
    return slideHtml;
  });

  // 2. Extract math
  const { text: afterMath, placeholders: mathPlaceholders } = extractMathPlaceholders(afterCarousels);

  // 3. Parse markdown
  let html = md.parse(afterMath) as string;

  // 4. Restore math & carousels
  for (const [k, v] of mathPlaceholders.entries()) {
    html = html.replace(k, () => v);
  }
  for (const [k, v] of carousels.entries()) {
    html = html.replace(new RegExp(`<p>\\s*${k}\\s*</p>|${k}`, 'g'), () => v);
  }

  // 5. Sanitize safely in browser/Electron while allowing bradel-asset:// images, SVG icons, KaTeX MathML, and data-bradel-* hooks
  const sanitized =
    typeof DOMPurify?.sanitize === 'function'
      ? DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true, svg: true, mathMl: true },
    ALLOWED_URI_REGEXP: /^(?:(?:(?:f|ht)tps?|mailto|tel|callto|sms|cid|xmpp|file|data|bradel-asset):|[^a-z]|[a-z+.\-]+(?:[^a-z+.\-:]|$))/i,
    ADD_URI_SAFE_ATTR: ['d', 'viewBox', 'points'],
    ADD_TAGS: ['figure', 'figcaption', 'aside', 'button'],
    ADD_ATTR: [
      'data-bradel-evidence-index',
      'data-bradel-path',
      'data-bradel-external',
      'data-bradel-local-kind',
      'data-copy-code',
      'data-mermaid',
      'data-carousel-count',
      'data-carousel-active',
      'data-carousel-dir',
      'data-slide-index',
      'aria-label',
      'aria-hidden',
      'role',
      'type',
      'loading',
    ],
  })
      : html;

  // Word count / reading estimate
  const plainWords = rawMarkdown
    .replace(/(^|\n)(`{3,}|~{3,})[\s\S]*?\n\2/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]+\)/g, ' ')
    .replace(/[#>*_`[\]()|]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const wordCount = plainWords.length;
  const readingMinutes = Math.max(1, Math.round(wordCount / 220));

  return {
    html: sanitized,
    headings,
    evidence,
    imageChipCandidates,
    localImages,
    wordCount,
    readingMinutes,
  };
}
