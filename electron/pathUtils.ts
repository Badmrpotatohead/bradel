import path from 'node:path';
import fs from 'node:fs';

const IMAGE_EXTS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.svg',
  '.avif',
  '.bmp',
  '.ico',
]);

const MARKDOWN_EXTS = new Set(['.md', '.markdown', '.mdx', '.mdown', '.mkd']);

export function isImagePath(filePath: string): boolean {
  const clean = stripQueryAndHash(filePath).toLowerCase();
  return IMAGE_EXTS.has(path.extname(clean));
}

export function isMarkdownPath(filePath: string): boolean {
  const clean = stripQueryAndHash(filePath).toLowerCase();
  return MARKDOWN_EXTS.has(path.extname(clean));
}

export function isExternalUrl(raw: string): boolean {
  return /^(https?:|mailto:|tel:|data:|blob:)/i.test(raw.trim());
}

export function stripQueryAndHash(raw: string): string {
  const idxHash = raw.indexOf('#');
  const noHash = idxHash >= 0 ? raw.slice(0, idxHash) : raw;
  const idxQuery = noHash.indexOf('?');
  return idxQuery >= 0 ? noHash.slice(0, idxQuery) : noHash;
}

export function safeDecodeUri(str: string): string {
  try {
    return decodeURIComponent(str);
  } catch {
    return str;
  }
}

/**
 * Resolves any Markdown href/src (file:/// URI, Windows drive path, POSIX path, or relative path)
 * into a normalized local filesystem path.
 */
export function resolveMarkdownLocalPath(docPath: string, rawHref: string): string {
  const trimmed = rawHref.trim().replace(/^<|>$/g, '');
  const clean = stripQueryAndHash(trimmed);

  // file:// URI
  if (/^file:\/\//i.test(clean)) {
    let pathname = clean.replace(/^file:\/\//i, '');
    pathname = safeDecodeUri(pathname);
    // Windows drive form: /C:/Users/... -> C:/Users/...
    if (/^\/[a-zA-Z]:[\\/]/.test(pathname)) {
      pathname = pathname.slice(1);
    }
    return path.normalize(pathname);
  }

  const decoded = safeDecodeUri(clean);

  // Absolute Windows drive path: C:/... or C:\...
  if (/^[a-zA-Z]:[\\/]/.test(decoded)) {
    return path.normalize(decoded);
  }

  // Leading slash before Windows drive: /C:/...
  if (/^\/[a-zA-Z]:[\\/]/.test(decoded)) {
    return path.normalize(decoded.slice(1));
  }

  // UNC path: \\server\share\...
  if (decoded.startsWith('\\\\')) {
    return path.normalize(decoded);
  }

  // Relative to the open document's folder
  if (docPath) {
    const baseDir = path.dirname(docPath);
    return path.resolve(baseDir, decoded);
  }

  return path.resolve(decoded);
}

/**
 * Given a bare screenshot filename (like "08_shift1_loading_or_intro.png") found in inline code
 * or notes, checks standard sibling locations (docDir/evidence/, docDir/screenshots/, docDir/images/, docDir/).
 */
export function findCompanionImagePath(docPath: string, candidate: string): string | null {
  if (!docPath || !candidate) return null;
  const clean = stripQueryAndHash(candidate.trim());
  if (!isImagePath(clean)) return null;

  // If it already looks like a full/relative path, try direct resolution first
  const direct = resolveMarkdownLocalPath(docPath, clean);
  if (fs.existsSync(direct) && fs.statSync(direct).isFile()) {
    return direct;
  }

  const baseName = path.basename(clean);
  const docDir = path.dirname(docPath);
  const searchDirs = [
    path.join(docDir, 'evidence'),
    path.join(docDir, 'screenshots'),
    path.join(docDir, 'images'),
    path.join(docDir, 'assets'),
    docDir,
  ];

  for (const dir of searchDirs) {
    const full = path.join(dir, baseName);
    if (fs.existsSync(full) && fs.statSync(full).isFile()) {
      return full;
    }
  }

  return null;
}

/**
 * File types a link in a document may open directly in the system's default app.
 * Kept to documents and pictures that do not run code when opened. Anything else
 * (.exe, .bat, .cmd, .ps1, .lnk, .url, .js, .html, .svg, .app, .command, ...) is
 * shown in its folder instead, so a link in an untrusted Markdown file can never
 * launch a program with one click.
 */
const SAFE_DIRECT_OPEN_EXTS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.avif',
  '.bmp',
  '.pdf',
  '.txt',
  '.csv',
  '.tsv',
  '.log',
  '.json',
  '.md',
  '.markdown',
  '.mdown',
  '.mkd',
]);

export function isSafeToOpenDirectly(filePath: string): boolean {
  // Compare the exact final extension: trailing dots, spaces or ":stream" suffixes
  // produce an extension outside the list and are refused.
  const ext = path.extname(filePath).toLowerCase();
  return SAFE_DIRECT_OPEN_EXTS.has(ext);
}

/**
 * Returns the real path of an image file the asset server may serve, or null.
 * Only existing regular files with an image extension qualify, checked on both
 * the requested path and its real path, so a link named "shot.png" that points
 * at a key or .env file is refused.
 */
export function resolveServableImagePath(requestedPath: string): string | null {
  if (!requestedPath) return null;
  const normalized = path.normalize(requestedPath);
  if (!isImagePath(normalized)) return null;
  try {
    const real = fs.realpathSync(normalized);
    if (!isImagePath(real)) return null;
    if (!fs.statSync(real).isFile()) return null;
    return real;
  } catch {
    return null;
  }
}

export function buildAssetUrl(absolutePath: string): string {
  return `bradel-asset://local/?path=${encodeURIComponent(path.normalize(absolutePath))}`;
}

export function getMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case '.png': return 'image/png';
    case '.jpg':
    case '.jpeg': return 'image/jpeg';
    case '.gif': return 'image/gif';
    case '.webp': return 'image/webp';
    case '.svg': return 'image/svg+xml';
    case '.avif': return 'image/avif';
    case '.bmp': return 'image/bmp';
    case '.ico': return 'image/x-icon';
    case '.mp4': return 'video/mp4';
    case '.webm': return 'video/webm';
    case '.pdf': return 'application/pdf';
    default: return 'application/octet-stream';
  }
}

/**
 * Work out which folder a document's relative image links should be read
 * from, given a folder the person picked. They may pick the folder that
 * holds the images' own folder (`evidence/a.png` -> pick the parent) or the
 * image folder itself (pick `evidence`), so the picked folder and up to two
 * of its parents are tried, and the one that finds the most images wins.
 * Returns null when none of the images are found there.
 */
export function pickImageBaseDir(
  chosenDir: string,
  relativeHrefs: string[],
): { baseDir: string; found: number } | null {
  const rels = relativeHrefs
    .map((h) => stripQueryAndHash(h.trim()))
    .filter((h) => h && !path.isAbsolute(h) && !/^[a-z][a-z0-9+.-]*:/i.test(h))
    .map((h) => {
      try {
        return decodeURIComponent(h);
      } catch {
        return h;
      }
    });
  if (rels.length === 0) return null;

  const candidates: string[] = [];
  let dir = path.resolve(chosenDir);
  for (let i = 0; i < 3; i++) {
    candidates.push(dir);
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }

  let best: { baseDir: string; found: number } | null = null;
  for (const base of candidates) {
    let found = 0;
    for (const rel of rels) {
      if (resolveServableImagePath(path.join(base, rel))) found++;
    }
    if (found > 0 && (!best || found > best.found)) best = { baseDir: base, found };
  }
  return best;
}
