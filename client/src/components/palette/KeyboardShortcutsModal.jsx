import { useEffect, useRef } from 'react';
import './shortcuts.css';

const SHORTCUTS = [
  {
    category: 'Global & Navigation',
    items: [
      { key: 'Ctrl + K / ⌘K', desc: 'Open search and command palette' },
      { key: '?', desc: 'Show keyboard shortcuts help' },
      { key: 'Esc', desc: 'Close dialogs, dropdowns, and palettes' },
      { key: 'Tab', desc: 'Move to next interactive element' },
    ],
  },
  {
    category: 'Markdown Editor',
    items: [
      { key: '[[', desc: 'Trigger note autocomplete link' },
      { key: '#', desc: 'Add note tag' },
    ],
  },
  {
    category: 'Graph & Path Explorer',
    items: [
      { key: '+ / −', desc: 'Zoom in / Zoom out canvas' },
      { key: 'Fit', desc: 'Reset viewport and fit all notes to screen' },
      { key: 'Click Node', desc: 'Open note or select source/target in Path mode' },
    ],
  },
];

export default function KeyboardShortcutsModal({ isOpen, onClose }) {
  const modalRef = useRef(null);

  useEffect(() => {
    function handleKeyDown(e) {
      if (!isOpen) return;
      if (e.key === 'Escape') {
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="shortcuts-modal-overlay"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-title"
    >
      <div
        className="shortcuts-modal-content"
        ref={modalRef}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="shortcuts-modal-header">
          <div className="shortcuts-header-title">
            <span className="shortcuts-icon-pill">?</span>
            <h2 id="shortcuts-title">Keyboard Shortcuts</h2>
          </div>
          <button
            className="shortcuts-close-btn"
            onClick={onClose}
            aria-label="Close shortcuts dialog"
          >
            ×
          </button>
        </div>

        <div className="shortcuts-modal-body">
          {SHORTCUTS.map((group) => (
            <div key={group.category} className="shortcuts-group">
              <h3 className="shortcuts-group-title">{group.category}</h3>
              <div className="shortcuts-list">
                {group.items.map((item, idx) => (
                  <div key={idx} className="shortcuts-row">
                    <span className="shortcuts-desc">{item.desc}</span>
                    <kbd className="shortcuts-key">{item.key}</kbd>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="shortcuts-modal-footer">
          <span className="shortcuts-footer-hint">
            Press <kbd className="shortcuts-key-inline">Esc</kbd> or click outside to dismiss
          </span>
          <button className="shortcuts-done-btn" onClick={onClose}>
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
