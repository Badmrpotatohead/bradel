import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Check,
  FolderOpen,
  Maximize2,
  Minimize2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { EvidenceImageItem } from '../shared/types';

interface LightboxProps {
  items: EvidenceImageItem[];
  activeIndex: number;
  onChangeIndex: (nextIndex: number) => void;
  onClose: () => void;
  onRevealInFolder: (filePath: string) => void;
}

export const Lightbox: React.FC<LightboxProps> = ({
  items,
  activeIndex,
  onChangeIndex,
  onClose,
  onRevealInFolder,
}) => {
  const [zoom, setZoom] = useState<number>(1);
  const [fitMode, setFitMode] = useState<'fit' | 'actual'>('fit');
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [copiedPath, setCopiedPath] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const dragOriginRef = useRef<{ mx: number; my: number; px: number; py: number } | null>(null);

  const current = items[activeIndex];

  const resetView = useCallback(() => {
    setZoom(1);
    setFitMode('fit');
    setPan({ x: 0, y: 0 });
    setLoadError(false);
  }, []);

  useEffect(() => {
    resetView();
  }, [activeIndex, resetView]);

  const goPrev = useCallback(() => {
    if (items.length <= 1) return;
    onChangeIndex((activeIndex - 1 + items.length) % items.length);
  }, [activeIndex, items.length, onChangeIndex]);

  const goNext = useCallback(() => {
    if (items.length <= 1) return;
    onChangeIndex((activeIndex + 1) % items.length);
  }, [activeIndex, items.length, onChangeIndex]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goPrev();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goNext();
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        setFitMode('actual');
        setZoom((z) => Math.min(4, +(z + 0.25).toFixed(2)));
      } else if (e.key === '-') {
        e.preventDefault();
        setZoom((z) => {
          const next = Math.max(0.5, +(z - 0.25).toFixed(2));
          if (next <= 1) {
            setPan({ x: 0, y: 0 });
          }
          return next;
        });
      } else if (e.key === '0') {
        e.preventDefault();
        resetView();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goNext, goPrev, onClose, resetView]);

  if (!current) return null;

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.2 : -0.2;
    setFitMode('actual');
    setZoom((z) => {
      const next = Math.min(4, Math.max(0.5, +(z + delta).toFixed(2)));
      if (next <= 1) setPan({ x: 0, y: 0 });
      return next;
    });
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (zoom <= 1 && fitMode === 'fit') return;
    setDragging(true);
    dragOriginRef.current = { mx: e.clientX, my: e.clientY, px: pan.x, py: pan.y };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragging || !dragOriginRef.current) return;
    const dx = e.clientX - dragOriginRef.current.mx;
    const dy = e.clientY - dragOriginRef.current.my;
    setPan({ x: dragOriginRef.current.px + dx, y: dragOriginRef.current.py + dy });
  };

  const handlePointerUp = () => {
    setDragging(false);
    dragOriginRef.current = null;
  };

  const handleCopyPath = async () => {
    try {
      await navigator.clipboard.writeText(current.resolvedPath);
      setCopiedPath(true);
      setTimeout(() => setCopiedPath(false), 1600);
    } catch {
      // ignore
    }
  };

  const toggleFitActual = () => {
    if (fitMode === 'fit') {
      setFitMode('actual');
      setZoom(1.5);
    } else {
      resetView();
    }
  };

  return (
    <div
      className="bradel-lightbox"
      role="dialog"
      aria-modal="true"
      aria-label={`Screenshot viewer: ${current.fileName}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bradel-lightbox-topbar">
        <div className="bradel-lightbox-meta">
          <span className="bradel-lightbox-counter">
            {activeIndex + 1} / {items.length}
          </span>
          <span className="bradel-lightbox-filename" title={current.resolvedPath}>
            {current.fileName}
          </span>
        </div>

        <div className="bradel-lightbox-actions">
          <button
            type="button"
            className="bradel-lb-btn"
            onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)))}
            aria-label="Zoom out"
            title="Zoom out (-)"
          >
            <ZoomOut size={16} strokeWidth={1.6} />
          </button>
          <span className="bradel-lightbox-zoom">{Math.round(zoom * 100)}%</span>
          <button
            type="button"
            className="bradel-lb-btn"
            onClick={() => {
              setFitMode('actual');
              setZoom((z) => Math.min(4, +(z + 0.25).toFixed(2)));
            }}
            aria-label="Zoom in"
            title="Zoom in (+)"
          >
            <ZoomIn size={16} strokeWidth={1.6} />
          </button>
          <button
            type="button"
            className="bradel-lb-btn"
            onClick={toggleFitActual}
            aria-label={fitMode === 'fit' ? 'Zoom to 150%' : 'Fit to screen'}
            title={fitMode === 'fit' ? 'Zoom in (0 to reset)' : 'Fit to screen (0)'}
          >
            {fitMode === 'fit' ? <Maximize2 size={16} strokeWidth={1.6} /> : <Minimize2 size={16} strokeWidth={1.6} />}
          </button>
          <span className="bradel-lb-sep" aria-hidden="true" />
          <button
            type="button"
            className="bradel-lb-btn"
            onClick={handleCopyPath}
            aria-label="Copy file path"
            title="Copy file path"
          >
            {copiedPath ? <Check size={16} strokeWidth={1.6} /> : <Copy size={16} strokeWidth={1.6} />}
          </button>
          <button
            type="button"
            className="bradel-lb-btn"
            onClick={() => onRevealInFolder(current.resolvedPath)}
            aria-label="Show in folder"
            title="Show in folder"
          >
            <FolderOpen size={16} strokeWidth={1.6} />
          </button>
          <button
            type="button"
            className="bradel-lb-btn bradel-lb-close"
            onClick={onClose}
            aria-label="Close screenshot viewer"
            title="Close (Esc)"
          >
            <X size={18} strokeWidth={1.8} />
          </button>
        </div>
      </div>

      <div
        className={`bradel-lightbox-stage${zoom > 1 ? ' is-pannable' : ''}${dragging ? ' is-dragging' : ''}`}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        {items.length > 1 && (
          <button
            type="button"
            className="bradel-lb-nav bradel-lb-prev"
            onClick={(e) => {
              e.stopPropagation();
              goPrev();
            }}
            aria-label="Previous screenshot"
            title="Previous (Left arrow)"
          >
            <ChevronLeft size={24} strokeWidth={1.8} />
          </button>
        )}

        {loadError ? (
          <div className="bradel-lightbox-error">
            <p className="bradel-lightbox-error-title">Could not load screenshot</p>
            <p className="bradel-lightbox-error-path">{current.resolvedPath}</p>
            <p className="bradel-lightbox-error-hint">
              Check that the file has not been moved or deleted from disk.
            </p>
          </div>
        ) : (
          <img
            src={current.src}
            alt={current.caption}
            className={`bradel-lightbox-img${fitMode === 'fit' ? ' is-fit' : ''}`}
            style={{
              transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
            }}
            draggable={false}
            onDoubleClick={toggleFitActual}
            onError={() => setLoadError(true)}
          />
        )}

        {items.length > 1 && (
          <button
            type="button"
            className="bradel-lb-nav bradel-lb-next"
            onClick={(e) => {
              e.stopPropagation();
              goNext();
            }}
            aria-label="Next screenshot"
            title="Next (Right arrow)"
          >
            <ChevronRight size={24} strokeWidth={1.8} />
          </button>
        )}
      </div>

      {current.caption && current.caption !== current.fileName && (
        <div className="bradel-lightbox-caption">{current.caption}</div>
      )}

      {items.length > 1 && (
        <div className="bradel-lightbox-strip" aria-label="Document screenshots">
          {items.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              className={`bradel-lb-thumb${idx === activeIndex ? ' is-active' : ''}`}
              onClick={() => onChangeIndex(idx)}
              title={item.fileName}
              aria-label={`View ${item.fileName}`}
            >
              <img src={item.src} alt="" loading="lazy" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
