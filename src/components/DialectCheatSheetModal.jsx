import { useState } from 'react';
import { BookOpen, HelpCircle, Keyboard, ShieldCheck, SlidersHorizontal, X } from 'lucide-react';
import { DIALECTS } from '../engine/sqlKeywords.js';

const FEATURE_SECTIONS = [
  {
    title: '1. Formatting & Minification',
    icon: SlidersHorizontal,
    items: [
      'Paste, type, or drag-and-drop any .sql / .ddl / .txt file (up to 512 KB) into the Raw SQL Input pane.',
      'Choose Layout Style: Expanded (clean multi-line), River (right-aligned SQL keywords), or Compact.',
      'Customize Keyword Case (UPPER, lower, Title, Keep), Indentation (2 spaces, 4 spaces, Tab), Trailing vs Leading commas, and AND/OR placement.',
      'Toggle Live Auto-Format ON for instant updates, or switch to Manual Mode and press Ctrl/Cmd + Enter. Click Minify to collapse comments and whitespace into a single line.',
    ],
  },
  {
    title: '2. Resizable Partitions, Diff Slider & SQL Playground',
    icon: Keyboard,
    items: [
      'Drag any vertical divider between the Left Sidebar, Raw/Formatted panes, or Right Inspector to resize partitions. Double-click any divider to reset.',
      'Switch between Split Editor (CodeMirror 6), Diff Compare (interactive draggable Before/After slider + line diff), SQL Playground (run live SQLite queries in-browser via sql.js WASM on sample tables), and Zen Output.',
      'Use Wrap in either CodeMirror pane header to toggle soft word-wrapping.',
    ],
  },
  {
    title: '3. Inspector Panels (Right Dock)',
    icon: ShieldCheck,
    items: [
      'Audit: Computes a 0–100 SQL Health Score, shows reasons + concrete Fix suggestions for SELECT *, DELETE/UPDATE without WHERE, LIKE "%x", NOT IN subqueries, and tautologies, plus one-click quick fixes.',
      'X-Ray: Renders an interactive React Flow visual query map (tables, CTEs, joins) and animates the real database execution order (FROM -> WHERE -> GROUP BY -> HAVING -> WINDOW -> SELECT -> ORDER BY -> LIMIT).',
      'Explain: Generates a plain-English summary of what the query does along with detected tables, functions, and parameters.',
      'Code: Converts your formatted SQL into JavaScript, TypeScript, Python, Java, PHP, Go, Rust, JSON, or Markdown snippets.',
      'Saved: Stores starred snippets and recent session history locally in your browser.',
    ],
  },
];

/**
 * Two-tab Modal: Features & How It Works Guide + Supported SQL Dialects Matrix.
 */
export function DialectCheatSheetModal({
  isOpen,
  onClose,
  activeDialect,
  initialTab = 'guide', // 'guide' | 'dialects'
}) {
  const [tab, setTab] = useState(initialTab);

  if (!isOpen) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="SQL Formatter Guide and Dialects Reference"
      onClick={onClose}
    >
      <div
        className="command-modal"
        style={{
          width: 'min(800px, 94vw)',
          maxHeight: '84vh',
          padding: 18,
          gap: 14,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 700, fontSize: '0.96rem' }}>
              <HelpCircle size={17} style={{ color: 'var(--accent)' }} />
              <span>SQL Formatter Guide</span>
            </div>

            <div className="segmented-group" style={{ width: 'auto' }}>
              <button
                type="button"
                className={`seg-btn ${tab === 'guide' ? 'active' : ''}`}
                onClick={() => setTab('guide')}
              >
                How It Works
              </button>
              <button
                type="button"
                className={`seg-btn ${tab === 'dialects' ? 'active' : ''}`}
                onClick={() => setTab('dialects')}
              >
                <BookOpen size={12} />
                <span>Dialects ({DIALECTS.length})</span>
              </button>
            </div>
          </div>

          <button type="button" className="mini-btn" onClick={onClose} aria-label="Close guide">
            <X size={16} />
          </button>
        </div>

        <div style={{ overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 12, paddingRight: 2 }}>
          {tab === 'guide' ? (
            <>
              <div
                className="intel-card"
                style={{ borderColor: 'var(--accent-border)', background: 'var(--bg-panel)' }}
              >
                <div style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                  100% Client-Side Privacy
                </div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                  Every lexer, formatter, security check, lineage graph, and code export runs locally inside your browser. No queries or schemas are ever sent to a backend server.
                </div>
              </div>

              {FEATURE_SECTIONS.map((sec) => {
                const Icon = sec.icon;
                return (
                  <div key={sec.title} className="intel-card">
                    <div className="intel-card-title">
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--text-primary)' }}>
                        <Icon size={13} style={{ color: 'var(--accent)' }} />
                        <span>{sec.title}</span>
                      </span>
                    </div>
                    <ul
                      style={{
                        margin: 0,
                        paddingLeft: 18,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                        fontSize: '0.75rem',
                        lineHeight: 1.5,
                        color: 'var(--text-secondary)',
                      }}
                    >
                      {sec.items.map((line, i) => (
                        <li key={i}>{line}</li>
                      ))}
                    </ul>
                  </div>
                );
              })}

              <div className="intel-card">
                <div className="intel-card-title">
                  <span>Keyboard Shortcuts</span>
                </div>
                <div className="chip-grid">
                  <span className="meta-chip"><span className="kbd-hint">Cmd/Ctrl + K</span> Command Search</span>
                  <span className="meta-chip"><span className="kbd-hint">Cmd/Ctrl + Enter</span> Format SQL</span>
                  <span className="meta-chip"><span className="kbd-hint">Cmd/Ctrl + Shift + M</span> Minify SQL</span>
                  <span className="meta-chip"><span className="kbd-hint">Tab</span> 2-space indent</span>
                  <span className="meta-chip"><span className="kbd-hint">ArrowLeft / Right</span> Resize focused divider</span>
                  <span className="meta-chip"><span className="kbd-hint">Double-Click Divider</span> Reset partition size</span>
                </div>
              </div>
            </>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 8 }}>
              {DIALECTS.map((d) => (
                <div
                  key={d.id}
                  className="intel-card"
                  style={{
                    borderColor: d.id === activeDialect ? 'var(--accent-border)' : 'var(--border-subtle)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <strong style={{ fontSize: '0.82rem' }}>{d.label}</strong>
                    <span
                      style={{
                        width: 8,
                        height: 8,
                        borderRadius: 999,
                        background: d.badgeColor,
                      }}
                    />
                  </div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', fontFamily: 'var(--font-mono)' }}>
                    Quote: {d.quoteChar === '[' ? '[ident]' : `${d.quoteChar}ident${d.quoteChar}`}
                  </div>
                  <div style={{ fontSize: '0.71rem', color: 'var(--text-muted)' }}>
                    Paging: {d.pagination}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
