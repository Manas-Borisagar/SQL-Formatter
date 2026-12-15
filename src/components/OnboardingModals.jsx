import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Code2,
  Database,
  ExternalLink,
  GitBranch,
  Layers,
  MoveHorizontal,
  Play,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';

const HIGHLIGHTS = [
  {
    icon: Sparkles,
    title: 'Production-Grade Formatting Engine',
    desc: 'Powered by the sql-formatter engine + CodeMirror 6 across 12 SQL dialects including PostgreSQL, MS SQL Server, MySQL, Oracle, BigQuery, Snowflake, and DuckDB.',
  },
  {
    icon: ShieldCheck,
    title: 'SQL Health Score & Security Audit',
    desc: 'Catches dangerous queries (DELETE/UPDATE without WHERE, OR 1=1 tautologies, SLEEP probes) and performance traps (SELECT *, leading wildcard LIKE, NOT IN) with concrete fixes.',
  },
  {
    icon: Activity,
    title: 'Animated Query X-Ray & React Flow Map',
    desc: 'Watch real database execution order animate step-by-step (FROM -> WHERE -> GROUP BY -> HAVING -> SELECT -> ORDER BY) alongside a draggable node-edge query map.',
  },
  {
    icon: Play,
    title: 'In-Browser SQL Playground (WebAssembly)',
    desc: 'Run real SQLite queries on preloaded relational tables directly inside your browser via sql.js — inspect results, timing, and export clean CSVs with zero backend.',
  },
  {
    icon: MoveHorizontal,
    title: 'Interactive Diff Slider & Plain-English Explainer',
    desc: 'Wipe smoothly between messy raw SQL and formatted output with a draggable slider, and read plain-English explanations of what any query does.',
  },
  {
    icon: Code2,
    title: '9-Language Code Export & Zero-Trust Privacy',
    desc: 'Convert formatted SQL into safely escaped JavaScript, TypeScript, Python, Java, PHP, Go, Rust, JSON, or Markdown. Everything runs 100% locally in your browser.',
  },
];

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Pick Dialect, Load Sample, or Drop a .sql File',
    detail:
      'Use the left sidebar to pick from 12 dialects (including MS SQL Server, PostgreSQL, MySQL, Oracle, BigQuery), click a Sample Query, or drag-and-drop any .sql/.ddl file (up to 512 KB) into the CodeMirror editor.',
  },
  {
    step: '02',
    title: 'Customize Formatting Rules & Resize Any Partition',
    detail:
      'Switch between Expanded, DBA River Align, or Compact layout, tune casing, indent, commas, and AND/OR placement. Drag any vertical divider to resize the sidebar, split editors, or inspector (double-click to reset).',
  },
  {
    step: '03',
    title: 'Switch Views: Split, Diff Slider, Playground & Zen',
    detail:
      'Compare raw vs formatted SQL using the draggable Diff Slider, execute real queries against sample tables in the sql.js SQL Playground, or focus in Zen Output.',
  },
  {
    step: '04',
    title: 'Inspect with Audit, X-Ray, Explain, Code & Saved',
    detail:
      'Use the right-hand Inspector tabs to fix health warnings (click any issue to jump to its line), animate Query X-Ray, view the React Flow graph, export code snippets, or save queries locally.',
  },
];

/**
 * Two sequential first-load modals:
 * Step 1: Why SQL Formatter is different from other formatters
 * Step 2: How everything works in detail
 */
export function OnboardingModals({ step, onNext, onBack, onClose }) {
  if (!step) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={step === 1 ? 'Why SQL Formatter is Different' : 'How SQL Formatter Works'}
      onClick={onClose}
    >
      <AnimatePresence mode="wait">
        <motion.div
          key={step}
          initial={{ opacity: 0, y: 10, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -8, scale: 0.985 }}
          transition={{ duration: 0.18, ease: 'easeOut' }}
          className="command-modal onboarding-modal"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Modal Header */}
          <div className="onboarding-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div className="brand-mark" aria-hidden="true">
                {step === 1 ? <Database size={15} /> : <Layers size={15} />}
              </div>
              <div>
                <div style={{ fontSize: '0.67rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--accent)' }}>
                  Step {step} of 2 · Project by Manas Borisagar
                </div>
                <h2 style={{ margin: 0, fontSize: '1.02rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                  {step === 1
                    ? 'Why SQL Formatter Stands Apart'
                    : 'How Everything Works'}
                </h2>
              </div>
            </div>

            <button type="button" className="mini-btn" onClick={onClose} aria-label="Close introduction">
              <X size={16} />
            </button>
          </div>

          {/* Modal Body */}
          <div className="onboarding-body">
            {step === 1 ? (
              <>
                <a
                  href="https://sql-formatter.pages.dev/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="live-modal-banner"
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
                    <span className="coach-pulse-dot" aria-hidden="true" />
                    <span style={{ fontSize: '0.77rem', fontWeight: 600 }}>
                      Live on:{' '}
                      <strong style={{ color: 'var(--accent)', fontFamily: 'var(--font-mono)' }}>
                        sql-formatter.pages.dev
                      </strong>
                    </span>
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: '0.72rem', fontWeight: 600, color: 'var(--accent)', flexShrink: 0 }}>
                    <span>Open Live Site</span>
                    <ExternalLink size={13} />
                  </span>
                </a>

                <p style={{ margin: 0, fontSize: '0.8rem', lineHeight: 1.55, color: 'var(--text-secondary)' }}>
                  Most online SQL formatters only re-indent keywords. <strong style={{ color: 'var(--text-primary)' }}>SQL Formatter</strong> is a complete client-side SQL engineering workbench built for clarity, security auditing, visual understanding, and live execution.
                </p>

                <div className="onboarding-grid">
                  {HIGHLIGHTS.map((item) => {
                    const Icon = item.icon;
                    return (
                      <div key={item.title} className="intel-card" style={{ gap: 6 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                          <Icon size={14} style={{ color: 'var(--accent)', flexShrink: 0 }} />
                          <span>{item.title}</span>
                        </div>
                        <p style={{ margin: 0, fontSize: '0.72rem', lineHeight: 1.48, color: 'var(--text-secondary)' }}>
                          {item.desc}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </>
            ) : (
              <>
                <p style={{ margin: 0, fontSize: '0.8rem', lineHeight: 1.55, color: 'var(--text-secondary)' }}>
                  Every control is organized into a resizable 3-column workspace so nothing is buried:
                </p>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {WORKFLOW_STEPS.map((w) => (
                    <div key={w.step} className="intel-card" style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
                      <div className="pipeline-num" style={{ width: 28, height: 28, fontSize: '0.74rem' }}>
                        {w.step}
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                        <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                          {w.title}
                        </div>
                        <div style={{ fontSize: '0.73rem', lineHeight: 1.5, color: 'var(--text-secondary)' }}>
                          {w.detail}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="intel-card" style={{ borderColor: 'var(--accent-border)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: '0.76rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                    <GitBranch size={14} style={{ color: 'var(--accent)' }} />
                    <span>Quick Keyboard Shortcuts</span>
                  </div>
                  <div className="chip-grid">
                    <span className="meta-chip"><span className="kbd-hint">Cmd/Ctrl + K</span> Command Palette</span>
                    <span className="meta-chip"><span className="kbd-hint">Cmd/Ctrl + Enter</span> Format SQL</span>
                    <span className="meta-chip"><span className="kbd-hint">Cmd/Ctrl + Shift + M</span> Minify</span>
                    <span className="meta-chip"><span className="kbd-hint">Double-Click Divider</span> Reset Width</span>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Modal Footer */}
          <div className="onboarding-footer">
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span className={`step-dot ${step === 1 ? 'active' : ''}`} />
              <span className={`step-dot ${step === 2 ? 'active' : ''}`} />
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {step === 1 ? (
                <>
                  <button type="button" className="studio-btn" onClick={onClose}>
                    Skip Intro
                  </button>
                  <button type="button" className="studio-btn primary" onClick={onNext}>
                    <span>Next: How It Works</span>
                    <ArrowRight size={14} />
                  </button>
                </>
              ) : (
                <>
                  <button type="button" className="studio-btn" onClick={onBack}>
                    <ArrowLeft size={14} />
                    <span>Back</span>
                  </button>
                  <button type="button" className="studio-btn primary" onClick={onClose}>
                    <CheckCircle2 size={14} />
                    <span>Start Using SQL Formatter</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
