/**
 * Pure browser-safe path helpers for resolving Markdown image/link targets
 * into either bradel-asset:// URLs (in Electron) or direct preview paths.
 */

const IMAGE_EXT_RE = /\.(png|jpe?g|gif|webp|svg|avif|bmp|ico)$/i;
const MARKDOWN_EXT_RE = /\.(md|markdown|mdx|mdown|mkd)$/i;
const EXTERNAL_URL_RE = /^(https?:|mailto:|tel:|data:|blob:|bradel-asset:)/i;

export function stripFragmentAndQuery(raw: string): string {
  const noHash = raw.split('#')[0] ?? raw;
  return noHash.split('?')[0] ?? noHash;
}

export function isImageHref(raw: string): boolean {
  return IMAGE_EXT_RE.test(stripFragmentAndQuery(raw.trim()));
}

export function isMarkdownHref(raw: string): boolean {
  return MARKDOWN_EXT_RE.test(stripFragmentAndQuery(raw.trim()));
}

export function isExternalHref(raw: string): boolean {
  return EXTERNAL_URL_RE.test(raw.trim());
}

export function isAnchorHref(raw: string): boolean {
  return raw.trim().startsWith('#');
}

export function getBaseName(raw: string): string {
  const clean = stripFragmentAndQuery(raw.trim()).replace(/\\/g, '/');
  const parts = clean.split('/').filter(Boolean);
  return parts[parts.length - 1] ?? clean;
}

export function safeDecode(str: string): string {
  try {
    return decodeURIComponent(str);
  } catch {
    return str;
  }
}

export function normalizeSlashes(p: string): string {
  return p.replace(/\\/g, '/');
}

export function joinPosixPath(baseDir: string, relative: string): string {
  const baseParts = normalizeSlashes(baseDir).split('/').filter((s, idx) => idx === 0 || s.length > 0);
  const relParts = normalizeSlashes(relative).split('/');

  // Preserve Windows drive prefix e.g. "C:"
  const hasDrive = /^[a-zA-Z]:$/.test(baseParts[0] ?? '');
  const stack = [...baseParts];

  for (const part of relParts) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (stack.length > (hasDrive ? 1 : 0)) {
        stack.pop();
      }
    } else {
      stack.push(part);
    }
  }

  return stack.join('/');
}

/**
 * Resolves a Markdown src/href against the current document's directory into a canonical
 * filesystem path (forward-slashed on Windows for consistent lookup).
 */
export function resolveLocalFilePathClient(docPath: string, rawHref: string): string {
  const trimmed = rawHref.trim().replace(/^<|>$/g, '');
  const clean = stripFragmentAndQuery(trimmed);

  if (/^file:\/\//i.test(clean)) {
    let p = safeDecode(clean.replace(/^file:\/\//i, ''));
    if (/^\/[a-zA-Z]:[\\/]/.test(p)) {
      p = p.slice(1);
    }
    return normalizeSlashes(p);
  }

  const decoded = safeDecode(clean);

  if (/^[a-zA-Z]:[\\/]/.test(decoded)) {
    return normalizeSlashes(decoded);
  }

  if (/^\/[a-zA-Z]:[\\/]/.test(decoded)) {
    return normalizeSlashes(decoded.slice(1));
  }

  if (decoded.startsWith('/')) {
    return decoded;
  }

  if (docPath) {
    const normalizedDoc = normalizeSlashes(docPath);
    const lastSlash = normalizedDoc.lastIndexOf('/');
    const docDir = lastSlash >= 0 ? normalizedDoc.slice(0, lastSlash) : '';
    if (docDir) {
      return joinPosixPath(docDir, decoded);
    }
  }

  return normalizeSlashes(decoded);
}

export function toAssetSrc(docPath: string, rawSrc: string, isElectron: boolean): { src: string; resolvedPath: string } {
  const trimmed = rawSrc.trim();
  if (isExternalHref(trimmed)) {
    return { src: trimmed, resolvedPath: trimmed };
  }
  const resolvedPath = resolveLocalFilePathClient(docPath, trimmed);
  if (isElectron) {
    // Convert to Windows-friendly path encoding for main-process bradel-asset:// handler
    return {
      src: `bradel-asset://local/?path=${encodeURIComponent(resolvedPath)}`,
      resolvedPath,
    };
  }
  // Browser preview fallback (e.g. Vite dev/test mode)
  return { src: trimmed, resolvedPath };
}
