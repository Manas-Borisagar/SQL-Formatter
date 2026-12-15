import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  Bookmark,
  Check,
  Code2,
  Copy,
  Database,
  GitBranch,
  History,
  Layers,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  SkipForward,
  Star,
  Trash2,
  Wrench,
} from 'lucide-react';
import { SNIPPET_LANGUAGES, generateCodeSnippet } from '../engine/codeSnippetGenerator.js';
import { DependencyGraph } from './DependencyGraph.jsx';

const TABS = [
  { id: 'doctor', label: 'Audit', icon: ShieldAlert },
  { id: 'flow', label: 'X-Ray', icon: GitBranch },
  { id: 'anatomy', label: 'Explain', icon: Layers },
  { id: 'export', label: 'Code', icon: Code2 },
  { id: 'vault', label: 'Saved', icon: History },
];

/**
 * Multi-tab Intelligence Inspector:
 * - Audit (SQL Health Score + reasons + Fix hints + quick auto-fix)
 * - X-Ray (React Flow Visual Query Map + Animated Execution Order playback)
 * - Explain (Plain-English Explainer + Tables, Functions, Parameters)
 * - Code (JS, TS, Python, Java, PHP, Go, Rust, JSON, Markdown)
 * - Saved (localStorage Snippets & History)
 */
export function QueryInspectorPanel({
  width,
  activeTab = 'doctor',
  onTabChange,
  xrayTriggerNonce = 0,
  analysis,
  formattedSql,
  dialect,
  onJumpToLine,
  onApplyAutoFix,
  historyItems,
  savedSnippets,
  onLoadSnippet,
  onSaveCurrentSnippet,
  onDeleteSavedSnippet,
  onClearHistory,
  onNotify,
}) {
  const [snippetLang, setSnippetLang] = useState('javascript');
  const [copiedCode, setCopiedCode] = useState(false);
  const [snippetTitle, setSnippetTitle] = useState('');

  // Animated Query X-Ray state
  const [xrayPlaying, setXrayPlaying] = useState(false);
  const [xrayIndex, setXrayIndex] = useState(0);

  const { healthScore, diagnostics, metrics, anatomy } = analysis;
  const pipeline = anatomy.executionPipeline || [];

  useEffect(() => {
    if (xrayTriggerNonce > 0 && pipeline.length > 0) {
      const raf = requestAnimationFrame(() => {
        setXrayIndex(0);
        setXrayPlaying(true);
      });
      return () => cancelAnimationFrame(raf);
    }
    return undefined;
  }, [xrayTriggerNonce, pipeline.length]);

  useEffect(() => {
    if (!xrayPlaying || pipeline.length === 0) return undefined;
    const timer = setInterval(() => {
      setXrayIndex((prev) => (prev + 1) % pipeline.length);
    }, 1150);
    return () => clearInterval(timer);
  }, [xrayPlaying, pipeline.length]);

  const safeXrayIndex = pipeline.length > 0 ? xrayIndex % pipeline.length : 0;

  const scoreColor =
    healthScore >= 85 ? 'var(--ok)' : healthScore >= 60 ? 'var(--warn)' : 'var(--err)';

  const generatedSnippet = useMemo(
    () => generateCodeSnippet(formattedSql, snippetLang, dialect),
    [formattedSql, snippetLang, dialect],
  );

  const handleCopySnippet = async () => {
    try {
      await navigator.clipboard.writeText(generatedSnippet);
      setCopiedCode(true);
      onNotify?.(`Copied ${snippetLang} snippet`);
      setTimeout(() => setCopiedCode(false), 1600);
    } catch {
      onNotify?.('Clipboard denied', 'error');
    }
  };

  const errorCount = diagnostics.filter((d) => d.severity === 'error').length;
  const warnCount = diagnostics.filter((d) => d.severity === 'warning').length;

  return (
    <aside
      className="inspector-sidebar"
      style={width ? { width: `${width}px` } : undefined}
      aria-label="Query Intelligence Inspector"
    >
      <div className="inspector-tabs" role="tablist">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isDoctor = tab.id === 'doctor';
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              className={`inspector-tab ${activeTab === tab.id ? 'active' : ''}`}
              onClick={() => onTabChange?.(tab.id)}
            >
              <Icon size={13} />
              <span>{tab.label}</span>
              {isDoctor && (errorCount > 0 || warnCount > 0) && (
                <span
                  style={{
                    fontSize: '0.64rem',
                    padding: '1px 5px',
                    borderRadius: 999,
                    background: errorCount > 0 ? 'var(--err-soft)' : 'var(--warn-soft)',
                    color: errorCount > 0 ? 'var(--err)' : 'var(--warn)',
                    fontWeight: 700,
                  }}
                >
                  {diagnostics.length}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="inspector-content">
        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
          >
        {/* TAB 1: AUDIT (HEALTH SCORE + REASONS + FIXES) */}
        {activeTab === 'doctor' && (
          <>
            <div className="intel-card">
              <div className="health-banner">
                <div
                  className="score-ring"
                  style={{
                    background: `conic-gradient(${scoreColor} ${healthScore * 3.6}deg, var(--bg-surface) 0deg)`,
                    color: scoreColor,
                  }}
                >
                  <div
                    style={{
                      width: 46,
                      height: 46,
                      borderRadius: '999px',
                      background: 'var(--bg-panel)',
                      display: 'grid',
                      placeItems: 'center',
                    }}
                  >
                    {healthScore}
                  </div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                  <div style={{ fontWeight: 700, fontSize: '0.86rem', display: 'flex', alignItems: 'center', gap: 6 }}>
                    {healthScore >= 85 ? (
                      <ShieldCheck size={15} style={{ color: 'var(--ok)' }} />
                    ) : (
                      <ShieldAlert size={15} style={{ color: scoreColor }} />
                    )}
                    <span>SQL Health Score</span>
                  </div>
                  <div style={{ fontSize: '0.73rem', color: 'var(--text-secondary)' }}>
                    {diagnostics.length === 0
                      ? 'Zero security, syntax, or performance issues found.'
                      : `${errorCount} critical · ${warnCount} warnings · ${diagnostics.length - errorCount - warnCount} hints`}
                  </div>
                </div>
              </div>
            </div>

            <div className="intel-card">
              <div className="intel-card-title">
                <span>Diagnostics &amp; Fixes ({diagnostics.length})</span>
                <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)', textTransform: 'none' }}>
                  Click to jump
                </span>
              </div>

              {diagnostics.length === 0 ? (
                <div style={{ fontSize: '0.76rem', color: 'var(--ok)', padding: '6px 0' }}>
                  Clean query! Passes all security, sargability, and syntax checks.
                </div>
              ) : (
                diagnostics.map((d, idx) => (
                  <div key={`${d.code}-${idx}`} className="diag-card">
                    <button
                      type="button"
                      className="diag-item"
                      style={{ border: 'none', padding: 0, background: 'transparent' }}
                      onClick={() => onJumpToLine?.(d.line)}
                    >
                      <span className={`diag-badge ${d.severity}`}>{d.severity}</span>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
                        <div style={{ fontSize: '0.75rem', fontWeight: 600, lineHeight: 1.35 }}>
                          {d.message}
                        </div>
                        <div style={{ fontSize: '0.66rem', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                          Line {d.line}, Col {d.col} · {d.category.toUpperCase()}
                        </div>
                      </div>
                    </button>

                    {d.fix && (
                      <div className="diag-fix-box">
                        <Wrench size={12} style={{ color: 'var(--accent)', flexShrink: 0, marginTop: 2 }} />
                        <span>
                          <strong>Fix:</strong> {d.fix}
                        </span>
                      </div>
                    )}

                    {d.autoFixType && (
                      <button
                        type="button"
                        className="mini-btn active"
                        style={{ alignSelf: 'flex-start', marginTop: 2 }}
                        onClick={() => onApplyAutoFix?.(d)}
                      >
                        Apply Quick Fix
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </>
        )}

        {/* TAB 2: ANIMATED QUERY X-RAY & REACT FLOW MAP */}
        {activeTab === 'flow' && (
          <>
            <div className="intel-card">
              <div className="intel-card-title">
                <span>Visual Query Map (React Flow)</span>
                <span className="meta-chip">{anatomy.tables.length} sources</span>
              </div>
              <DependencyGraph anatomy={anatomy} />
            </div>

            <div className="intel-card">
              <div className="intel-card-title">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <Activity size={13} style={{ color: 'var(--accent)' }} />
                  <span>Query X-Ray Execution</span>
                </span>

                {pipeline.length > 0 && (
                  <div style={{ display: 'inline-flex', gap: 4 }}>
                    <button
                      type="button"
                      className={`mini-btn ${xrayPlaying ? 'active' : ''}`}
                      onClick={() => setXrayPlaying((p) => !p)}
                      title={xrayPlaying ? 'Pause animation' : 'Animate execution order'}
                    >
                      {xrayPlaying ? <Pause size={12} /> : <Play size={12} />}
                      <span>{xrayPlaying ? 'Pause' : 'Play'}</span>
                    </button>
                    <button
                      type="button"
                      className="mini-btn"
                      onClick={() => {
                        setXrayPlaying(false);
                        setXrayIndex((i) => (i + 1) % pipeline.length);
                      }}
                      title="Next execution step"
                    >
                      <SkipForward size={12} />
                    </button>
                    <button
                      type="button"
                      className="mini-btn"
                      onClick={() => {
                        setXrayPlaying(false);
                        setXrayIndex(0);
                      }}
                      title="Reset X-Ray"
                    >
                      <RotateCcw size={12} />
                    </button>
                  </div>
                )}
              </div>

              {pipeline.length === 0 ? (
                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                  Write a SELECT query to animate the database engine execution order.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {pipeline.map((step, i) => {
                    const isActive = i === safeXrayIndex;
                    return (
                      <motion.button
                        key={step.key}
                        type="button"
                        onClick={() => {
                          setXrayPlaying(false);
                          setXrayIndex(i);
                        }}
                        animate={{
                          scale: isActive ? 1.01 : 1,
                          borderColor: isActive ? 'var(--accent)' : 'var(--border-subtle)',
                        }}
                        transition={{ duration: 0.2 }}
                        className={`xray-step ${isActive ? 'active' : ''}`}
                      >
                        <div className="pipeline-num">{i + 1}</div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0, textAlign: 'left' }}>
                          <div style={{ fontSize: '0.76rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span>{step.title}</span>
                            {isActive && (
                              <span
                                style={{
                                  fontSize: '0.62rem',
                                  padding: '1px 6px',
                                  borderRadius: 999,
                                  background: 'var(--accent-soft)',
                                  color: 'var(--accent)',
                                }}
                              >
                                Executing
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>
                            {step.desc}
                          </div>
                          <div className="pipeline-preview" title={step.preview}>
                            {step.preview}
                          </div>
                        </div>
                      </motion.button>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}

        {/* TAB 3: PLAIN-ENGLISH EXPLAINER & ANATOMY */}
        {activeTab === 'anatomy' && (
          <>
            <div className="intel-card">
              <div className="intel-card-title">
                <span>Plain-English Explainer</span>
                <span className="meta-chip" style={{ color: 'var(--accent)' }}>
                  {metrics.complexityLabel}
                </span>
              </div>
              <p style={{ margin: 0, fontSize: '0.79rem', lineHeight: 1.55, color: 'var(--text-primary)' }}>
                {anatomy.plainEnglish}
              </p>
            </div>

            <div className="intel-card">
              <div className="intel-card-title">
                <span>Metrics &amp; Complexity</span>
                <span className="meta-chip">Score {metrics.complexityScore}</span>
              </div>
              <div className="chip-grid">
                <span className="meta-chip">Statements: {metrics.statements}</span>
                <span className="meta-chip">Tokens: {metrics.tokens}</span>
                <span className="meta-chip">Joins: {metrics.joins}</span>
                <span className="meta-chip">CTEs: {metrics.ctes}</span>
                <span className="meta-chip">Subqueries: {metrics.subqueries}</span>
                <span className="meta-chip">Max Depth: {metrics.maxDepth}</span>
              </div>
            </div>

            <div className="intel-card">
              <div className="intel-card-title">
                <span>Tables &amp; Aliases ({anatomy.tables.length})</span>
                <Database size={13} style={{ color: 'var(--accent)' }} />
              </div>
              {anatomy.tables.length === 0 ? (
                <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>None detected</span>
              ) : (
                <div className="chip-grid">
                  {anatomy.tables.map((t, i) => (
                    <span key={i} className="meta-chip">
                      <strong>{t.name}</strong>
                      {t.alias ? <span style={{ color: 'var(--text-muted)' }}>({t.alias})</span> : null}
                      {t.isCte ? <span style={{ color: 'var(--tok-keyword)' }}>CTE</span> : null}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {anatomy.functions.length > 0 && (
              <div className="intel-card">
                <div className="intel-card-title">
                  <span>Functions Used ({anatomy.functions.length})</span>
                </div>
                <div className="chip-grid">
                  {anatomy.functions.map((fn) => (
                    <span key={fn} className="meta-chip" style={{ color: 'var(--tok-function)' }}>
                      {fn}()
                    </span>
                  ))}
                </div>
              </div>
            )}

            {anatomy.parameters.length > 0 && (
              <div className="intel-card">
                <div className="intel-card-title">
                  <span>Bound Parameters ({anatomy.parameters.length})</span>
                </div>
                <div className="chip-grid">
                  {anatomy.parameters.map((p) => (
                    <span key={p} className="meta-chip" style={{ color: 'var(--tok-param)' }}>
                      {p}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        {/* TAB 4: MULTI-LANGUAGE CODE EXPORTER (JS, TS, Python, Java, PHP, Go, Rust, JSON, MD) */}
        {activeTab === 'export' && (
          <div className="intel-card">
            <div className="intel-card-title">
              <span>Convert to Code</span>
              <button
                type="button"
                className={`mini-btn ${copiedCode ? 'success' : ''}`}
                onClick={handleCopySnippet}
              >
                {copiedCode ? <Check size={13} /> : <Copy size={13} />}
                <span>{copiedCode ? 'Copied' : 'Copy'}</span>
              </button>
            </div>

            <div className="chip-grid">
              {SNIPPET_LANGUAGES.map((lang) => (
                <button
                  key={lang.id}
                  type="button"
                  className={`seg-btn ${snippetLang === lang.id ? 'active' : ''}`}
                  style={{ border: '1px solid var(--border-subtle)' }}
                  onClick={() => setSnippetLang(lang.id)}
                >
                  {lang.label}
                </button>
              ))}
            </div>

            <pre
              style={{
                margin: 0,
                padding: 10,
                borderRadius: 8,
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border-subtle)',
                fontFamily: 'var(--font-mono)',
                fontSize: '0.73rem',
                lineHeight: 1.5,
                overflowX: 'auto',
                color: 'var(--text-primary)',
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
              }}
            >
              {generatedSnippet}
            </pre>
          </div>
        )}

        {/* TAB 5: SAVED SNIPPETS & SESSION HISTORY */}
        {activeTab === 'vault' && (
          <>
            <div className="intel-card">
              <div className="intel-card-title">
                <span>Save Current Query</span>
                <Bookmark size={13} style={{ color: 'var(--accent)' }} />
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  onSaveCurrentSnippet?.(snippetTitle.trim() || `Query (${dialect})`);
                  setSnippetTitle('');
                }}
                style={{ display: 'flex', gap: 6 }}
              >
                <input
                  type="text"
                  value={snippetTitle}
                  onChange={(e) => setSnippetTitle(e.target.value)}
                  placeholder="Snippet title..."
                  maxLength={60}
                  style={{
                    flex: 1,
                    background: 'var(--bg-elevated)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 7,
                    padding: '6px 9px',
                    color: 'var(--text-primary)',
                    fontSize: '0.76rem',
                  }}
                />
                <button type="submit" className="studio-btn primary" style={{ padding: '6px 10px' }}>
                  <Star size={13} />
                  <span>Save</span>
                </button>
              </form>
            </div>

            <div className="intel-card">
              <div className="intel-card-title">
                <span>Saved Snippets ({savedSnippets.length})</span>
              </div>
              {savedSnippets.length === 0 ? (
                <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                  No saved snippets yet.
                </div>
              ) : (
                savedSnippets.map((item) => (
                  <div
                    key={item.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      padding: '7px 9px',
                      borderRadius: 8,
                      background: 'var(--bg-elevated)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => onLoadSnippet?.(item)}
                      style={{
                        flex: 1,
                        background: 'transparent',
                        border: 'none',
                        textAlign: 'left',
                        cursor: 'pointer',
                        color: 'var(--text-primary)',
                        padding: 0,
                        minWidth: 0,
                      }}
                    >
                      <div style={{ fontSize: '0.76rem', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {item.title}
                      </div>
                      <div style={{ fontSize: '0.67rem', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                        {item.dialect} · {new Date(item.createdAt).toLocaleTimeString()}
                      </div>
                    </button>
                    <button
                      type="button"
                      className="mini-btn"
                      onClick={() => onDeleteSavedSnippet?.(item.id)}
                      aria-label={`Delete ${item.title}`}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                ))
              )}
            </div>

            <div className="intel-card">
              <div className="intel-card-title">
                <span>Recent History ({historyItems.length})</span>
                {historyItems.length > 0 && (
                  <button type="button" className="mini-btn" onClick={onClearHistory}>
                    Clear
                  </button>
                )}
              </div>
              {historyItems.length === 0 ? (
                <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                  Format or load a query to build your session history.
                </div>
              ) : (
                historyItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="diag-item"
                    onClick={() => onLoadSnippet?.(item)}
                  >
                    <div style={{ minWidth: 0, width: '100%' }}>
                      <div
                        style={{
                          fontFamily: 'var(--font-mono)',
                          fontSize: '0.71rem',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {item.sql.replace(/\s+/g, ' ').slice(0, 56)}
                      </div>
                      <div style={{ fontSize: '0.66rem', color: 'var(--text-muted)', marginTop: 2 }}>
                        {item.dialect} · {new Date(item.createdAt).toLocaleTimeString()}
                      </div>
                    </div>
                  </button>
                ))
              )}
            </div>
          </>
        )}
          </motion.div>
        </AnimatePresence>
      </div>
    </aside>
  );
}
