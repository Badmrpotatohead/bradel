import React from 'react';
import { BookOpen, FilePlus2, FolderOpen, Link2, Sparkles } from 'lucide-react';
import type { RecentFileEntry } from '../shared/types';

interface WelcomeScreenProps {
  recentFiles: RecentFileEntry[];
  onOpenDialog: () => void;
  onNewDocument: () => void;
  onOpenRecent: (filePath: string) => void;
  onOpenSample: () => void;
  onRegisterWindows: () => void;
  isElectron: boolean;
  isWindows: boolean;
  modKey: string;
}

function formatRelativeTime(ts: number): string {
  const diffSec = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return new Date(ts).toLocaleDateString();
}

export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({
  recentFiles,
  onOpenDialog,
  onNewDocument,
  onOpenRecent,
  onOpenSample,
  onRegisterWindows,
  isElectron,
  isWindows,
  modKey,
}) => {
  return (
    <div className="bradel-welcome">
      <div className="bradel-welcome-inner">
        <div className="bradel-welcome-brand">
          <div className="bradel-logo-mark" aria-hidden="true">
            <BookOpen size={24} strokeWidth={1.7} />
          </div>
          <div>
            <h1 className="bradel-welcome-title">Bradel</h1>
            <p className="bradel-welcome-subtitle">
              Open any Markdown report, spec, or critique with full local images, diagrams, and click-to-lightbox screenshots.
            </p>
          </div>
        </div>

        <div className="bradel-welcome-actions">
          <button type="button" className="bradel-btn bradel-btn-primary" onClick={onOpenDialog}>
            <FolderOpen size={16} strokeWidth={1.7} />
            <span>Open Markdown File</span>
          </button>
          <button type="button" className="bradel-btn bradel-btn-secondary" onClick={onNewDocument}>
            <FilePlus2 size={16} strokeWidth={1.7} />
            <span>New Document</span>
          </button>
          <button type="button" className="bradel-btn bradel-btn-ghost" onClick={onOpenSample}>
            <Sparkles size={16} strokeWidth={1.7} />
            <span>Open Feature Guide</span>
          </button>
        </div>

        <p className="bradel-welcome-drop-hint">
          Drop any .md file onto this window, or press {modKey}+O to browse.
        </p>

        {recentFiles.length > 0 && (
          <section className="bradel-recent-section" aria-label="Recent documents">
            <h2 className="bradel-recent-heading">Recent documents</h2>
            <ul className="bradel-recent-list">
              {recentFiles.slice(0, 8).map((entry) => (
                <li key={entry.filePath}>
                  <button
                    type="button"
                    className="bradel-recent-item"
                    onClick={() => onOpenRecent(entry.filePath)}
                  >
                    <span className="bradel-recent-title">{entry.title}</span>
                    <span className="bradel-recent-path">{entry.filePath}</span>
                    <span className="bradel-recent-time">{formatRelativeTime(entry.lastOpened)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {isElectron && isWindows && (
          <div className="bradel-assoc-row">
            <button type="button" className="bradel-link-action" onClick={onRegisterWindows}>
              <Link2 size={14} strokeWidth={1.7} />
              <span>Register Bradel in Windows Open With for .md files</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
