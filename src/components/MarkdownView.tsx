import React, { useEffect, useRef } from 'react';
import mermaid from 'mermaid';
import type { EvidenceImageItem } from '../shared/types';

interface MarkdownViewProps {
  html: string;
  theme: 'light' | 'dark';
  readingWidth: 'standard' | 'wide';
  evidence: EvidenceImageItem[];
  searchQuery: string;
  activeSearchIndex: number;
  onSearchMatchesChange: (count: number) => void;
  onActiveHeadingChange: (headingId: string) => void;
  onOpenLightbox: (index: number) => void;
  onOpenLocalMarkdown: (filePath: string) => void;
  onOpenLocalFile: (filePath: string) => void;
  onOpenExternal: (url: string) => void;
  /** Opens the "Find images folder" dialog; absent outside the desktop app. */
  onFindImagesFolder?: () => void;
  /** Shown above the document, inside the scrolling area. */
  notice?: React.ReactNode;
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
  articleRef: React.RefObject<HTMLElement | null>;
}

let mermaidRenderCounter = 0;

export const MarkdownView: React.FC<MarkdownViewProps> = ({
  html,
  theme,
  readingWidth,
  evidence,
  searchQuery,
  activeSearchIndex,
  onSearchMatchesChange,
  onActiveHeadingChange,
  onOpenLightbox,
  onOpenLocalMarkdown,
  onOpenLocalFile,
  onOpenExternal,
  onFindImagesFolder,
  notice,
  scrollContainerRef,
  articleRef,
}) => {
  const mermaidInitializedTheme = useRef<string | null>(null);

  // Render Mermaid diagrams after HTML updates or theme changes
  useEffect(() => {
    const container = articleRef.current;
    if (!container) return;

    const nodes = container.querySelectorAll<HTMLElement>('.bradel-mermaid[data-mermaid]');
    if (nodes.length === 0) return;

    if (mermaidInitializedTheme.current !== theme) {
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: 'loose',
        theme: theme === 'dark' ? 'dark' : 'default',
        fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, sans-serif',
      });
      mermaidInitializedTheme.current = theme;
    }

    let cancelled = false;

    const renderAll = async () => {
      for (const node of nodes) {
        if (cancelled) return;
        const encoded = node.getAttribute('data-mermaid');
        if (!encoded) continue;
        let code = '';
        try {
          code = decodeURIComponent(encoded);
        } catch {
          code = encoded;
        }
        try {
          const id = `bradel-mermaid-${++mermaidRenderCounter}`;
          const { svg } = await mermaid.render(id, code);
          if (!cancelled) {
            node.innerHTML = svg;
            node.classList.add('is-rendered');
          }
        } catch {
          // Leave clean source fallback intact if diagram has invalid syntax
        }
      }
    };

    void renderAll();

    return () => {
      cancelled = true;
    };
  }, [html, theme, articleRef]);

  // Heading scroll-spy
  useEffect(() => {
    const container = articleRef.current;
    const scroller = scrollContainerRef.current;
    if (!container || !scroller) return;

    const headingEls = Array.from(container.querySelectorAll<HTMLElement>('h1[id], h2[id], h3[id], h4[id]'));
    if (headingEls.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]?.target.id) {
          onActiveHeadingChange(visible[0].target.id);
        }
      },
      {
        root: scroller,
        rootMargin: '-12px 0px -72% 0px',
        threshold: 0,
      },
    );

    headingEls.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [html, articleRef, scrollContainerRef, onActiveHeadingChange]);

  // In-document Find highlighting
  useEffect(() => {
    const container = articleRef.current;
    if (!container) return;

    // Clear previous marks
    const existingMarks = container.querySelectorAll('mark.bradel-search-hit');
    existingMarks.forEach((mark) => {
      const parent = mark.parentNode;
      if (parent) {
        parent.replaceChild(document.createTextNode(mark.textContent || ''), mark);
        parent.normalize();
      }
    });

    const trimmed = searchQuery.trim();
    if (!trimmed) {
      onSearchMatchesChange(0);
      return;
    }

    const lowerQuery = trimmed.toLowerCase();
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, {
      acceptNode: (node) => {
        const parent = node.parentElement;
        if (!parent) return NodeFilter.FILTER_REJECT;
        if (parent.closest('script, style, .katex, .bradel-mermaid, button')) {
          return NodeFilter.FILTER_REJECT;
        }
        return (node.nodeValue || '').toLowerCase().includes(lowerQuery)
          ? NodeFilter.FILTER_ACCEPT
          : NodeFilter.FILTER_SKIP;
      },
    });

    const textNodes: Text[] = [];
    let current = walker.nextNode();
    while (current) {
      textNodes.push(current as Text);
      current = walker.nextNode();
    }

    const marks: HTMLElement[] = [];
    for (const textNode of textNodes) {
      const text = textNode.nodeValue || '';
      const lower = text.toLowerCase();
      let startIdx = 0;
      let matchIdx = lower.indexOf(lowerQuery, startIdx);
      if (matchIdx < 0) continue;

      const frag = document.createDocumentFragment();
      while (matchIdx >= 0) {
        if (matchIdx > startIdx) {
          frag.appendChild(document.createTextNode(text.slice(startIdx, matchIdx)));
        }
        const mark = document.createElement('mark');
        mark.className = 'bradel-search-hit';
        mark.textContent = text.slice(matchIdx, matchIdx + trimmed.length);
        marks.push(mark);
        frag.appendChild(mark);
        startIdx = matchIdx + trimmed.length;
        matchIdx = lower.indexOf(lowerQuery, startIdx);
      }
      if (startIdx < text.length) {
        frag.appendChild(document.createTextNode(text.slice(startIdx)));
      }
      textNode.parentNode?.replaceChild(frag, textNode);
    }

    onSearchMatchesChange(marks.length);
  }, [html, searchQuery, articleRef, onSearchMatchesChange]);

  // Scroll to active search hit
  useEffect(() => {
    const container = articleRef.current;
    if (!container) return;
    const marks = Array.from(container.querySelectorAll<HTMLElement>('mark.bradel-search-hit'));
    marks.forEach((m) => m.classList.remove('is-current'));
    if (marks.length === 0) return;
    const idx = ((activeSearchIndex % marks.length) + marks.length) % marks.length;
    const active = marks[idx];
    if (active) {
      active.classList.add('is-current');
      active.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeSearchIndex, searchQuery, html, articleRef]);

  const handleClick = (e: React.MouseEvent<HTMLElement>) => {
    const target = e.target as HTMLElement | null;
    if (!target) return;

    // 1. Copy code button
    const copyBtn = target.closest<HTMLButtonElement>('.bradel-copy-btn[data-copy-code]');
    if (copyBtn) {
      e.preventDefault();
      const encoded = copyBtn.getAttribute('data-copy-code') || '';
      try {
        const text = decodeURIComponent(encoded);
        void navigator.clipboard.writeText(text);
        const orig = copyBtn.textContent;
        copyBtn.textContent = 'Copied';
        copyBtn.classList.add('is-copied');
        setTimeout(() => {
          copyBtn.textContent = orig || 'Copy';
          copyBtn.classList.remove('is-copied');
        }, 1400);
      } catch {
        // ignore
      }
      return;
    }

    // 2. Carousel navigation
    const carouselBtn = target.closest<HTMLButtonElement>('.bradel-carousel-btn[data-carousel-dir]');
    if (carouselBtn) {
      e.preventDefault();
      const carousel = carouselBtn.closest<HTMLElement>('.bradel-carousel');
      if (!carousel) return;
      const dir = Number(carouselBtn.getAttribute('data-carousel-dir') || '1');
      const count = Number(carousel.getAttribute('data-carousel-count') || '1');
      const active = Number(carousel.getAttribute('data-carousel-active') || '0');
      const next = (active + dir + count) % count;
      carousel.setAttribute('data-carousel-active', String(next));
      const slides = carousel.querySelectorAll<HTMLElement>('.bradel-carousel-slide');
      slides.forEach((slide, idx) => {
        slide.classList.toggle('is-active', idx === next);
      });
      const counter = carousel.querySelector<HTMLElement>('.bradel-carousel-counter');
      if (counter) {
        counter.textContent = `${next + 1} / ${count}`;
      }
      return;
    }

    // 2b. "Find images folder…" on a missing-image box
    if (target.closest('[data-bradel-find-images]')) {
      e.preventDefault();
      onFindImagesFolder?.();
      return;
    }

    // 3. Embedded image, clickable image link, or auto-linked screenshot chip -> open Lightbox
    const evidenceEl = target.closest<HTMLElement>('[data-bradel-evidence-index]');
    if (evidenceEl) {
      e.preventDefault();
      const rawIdx = Number(evidenceEl.getAttribute('data-bradel-evidence-index'));
      if (!Number.isNaN(rawIdx) && rawIdx >= 0 && rawIdx < evidence.length) {
        onOpenLightbox(rawIdx);
      }
      return;
    }

    // 4. External links
    const extLink = target.closest<HTMLAnchorElement>('a[data-bradel-external]');
    if (extLink) {
      e.preventDefault();
      const url = extLink.getAttribute('data-bradel-external') || extLink.href;
      if (url) onOpenExternal(url);
      return;
    }

    // 5. Local file or Markdown links
    const localLink = target.closest<HTMLAnchorElement>('a[data-bradel-local-kind]');
    if (localLink) {
      e.preventDefault();
      const kind = localLink.getAttribute('data-bradel-local-kind');
      const filePath = localLink.getAttribute('data-bradel-path');
      if (filePath) {
        if (kind === 'markdown') {
          onOpenLocalMarkdown(filePath);
        } else {
          onOpenLocalFile(filePath);
        }
      }
      return;
    }

    // 6. In-document anchor links
    const anchor = target.closest<HTMLAnchorElement>('a.bradel-anchor-link');
    if (anchor) {
      e.preventDefault();
      const hash = (anchor.getAttribute('href') || '').replace(/^#/, '');
      if (hash && articleRef.current) {
        const dest = articleRef.current.querySelector<HTMLElement>(`[id="${CSS.escape(hash)}"]`);
        dest?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  };

  return (
    <div className="bradel-reader-scroll" ref={scrollContainerRef}>
      {notice && <div className={`bradel-reader-notice${readingWidth === 'wide' ? ' is-wide' : ''}`}>{notice}</div>}
      <article
        ref={articleRef}
        className={`bradel-prose${readingWidth === 'wide' ? ' is-wide' : ''}`}
        onClick={handleClick}
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </div>
  );
};
