import React from 'react';
import { Image as ImageIcon, ListTree, X } from 'lucide-react';
import type { EvidenceImageItem, HeadingItem } from '../shared/types';

export type SidebarTab = 'outline' | 'evidence';

interface SidebarProps {
  open: boolean;
  activeTab: SidebarTab;
  onChangeTab: (tab: SidebarTab) => void;
  headings: HeadingItem[];
  activeHeadingId: string;
  onSelectHeading: (id: string) => void;
  evidence: EvidenceImageItem[];
  onSelectEvidence: (index: number) => void;
  onCloseMobile: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  open,
  activeTab,
  onChangeTab,
  headings,
  activeHeadingId,
  onSelectHeading,
  evidence,
  onSelectEvidence,
  onCloseMobile,
}) => {
  if (!open) return null;

  return (
    <aside className="bradel-sidebar" aria-label="Document navigation">
      <div className="bradel-sidebar-header">
        <div className="bradel-sidebar-tabs" role="tablist" aria-label="Sidebar view">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'outline'}
            className={`bradel-sidebar-tab${activeTab === 'outline' ? ' is-active' : ''}`}
            onClick={() => onChangeTab('outline')}
          >
            <ListTree size={14} strokeWidth={1.7} />
            <span>Outline</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'evidence'}
            className={`bradel-sidebar-tab${activeTab === 'evidence' ? ' is-active' : ''}`}
            onClick={() => onChangeTab('evidence')}
          >
            <ImageIcon size={14} strokeWidth={1.7} />
            <span>Images</span>
            {evidence.length > 0 && <span className="bradel-count-pill">{evidence.length}</span>}
          </button>
        </div>
        <button
          type="button"
          className="bradel-icon-btn bradel-sidebar-mobile-close"
          onClick={onCloseMobile}
          aria-label="Close sidebar"
        >
          <X size={15} strokeWidth={1.7} />
        </button>
      </div>

      <div className="bradel-sidebar-body">
        {activeTab === 'outline' ? (
          headings.length === 0 ? (
            <p className="bradel-sidebar-empty">No headings in this document.</p>
          ) : (
            <nav aria-label="Table of contents">
              <ul className="bradel-outline-list">
                {headings.map((h) => (
                  <li key={h.id} className={`bradel-outline-item level-${Math.min(h.level, 4)}`}>
                    <button
                      type="button"
                      className={`bradel-outline-btn${activeHeadingId === h.id ? ' is-active' : ''}`}
                      onClick={() => onSelectHeading(h.id)}
                      title={h.text}
                    >
                      {h.text}
                    </button>
                  </li>
                ))}
              </ul>
            </nav>
          )
        ) : evidence.length === 0 ? (
          <p className="bradel-sidebar-empty">No images or screenshot links found in this document.</p>
        ) : (
          <div className="bradel-evidence-grid">
            {evidence.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                className="bradel-evidence-card"
                onClick={() => onSelectEvidence(idx)}
                title={item.caption || item.fileName}
              >
                <div className="bradel-evidence-thumb">
                  <img src={item.src} alt={item.fileName} loading="lazy" />
                  <span className="bradel-evidence-badge">
                    {item.sourceKind === 'embedded' ? 'Inline' : item.sourceKind === 'linked' ? 'Linked' : 'Cited'}
                  </span>
                </div>
                <span className="bradel-evidence-name">{item.fileName}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
};
