import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Activity, ChevronDown, ChevronUp, Play } from 'lucide-react';

/**
 * Animated Execution Query Plan Strip.
 * Whenever `pulseKey` updates (Format SQL clicked), nodes pop in sequentially
 * and SVG paths draw & pulse left-to-right connecting every execution stage.
 */
export function AnimatedQueryPlan({
  anatomy,
  pulseKey = 0,
  collapsed,
  onToggleCollapse,
  onSelectStage,
}) {
  const [activeStage, setActiveStage] = useState(-1);
  const [replayNonce, setReplayNonce] = useState(0);

  const stages = useMemo(() => {
    const list = [];
    const ctes = anatomy?.ctes || [];
    const pipeline = anatomy?.executionPipeline || [];
    const joins = anatomy?.joins || [];
    const tables = (anatomy?.tables || []).filter((t) => !t.isCte);

    if (ctes.length > 0) {
      list.push({
        id: 'CTE',
        title: `WITH (${ctes.length} CTE${ctes.length > 1 ? 's' : ''})`,
        detail: ctes.map((c) => c.name).slice(0, 2).join(', '),
        tone: 'var(--tok-keyword)',
      });
    }

    for (const step of pipeline) {
      let detail = step.preview;
      if (step.key === 'FROM' && tables.length > 0) {
        detail = tables.map((t) => t.name).slice(0, 2).join(', ') +
          (joins.length > 0 ? ` + ${joins.length} join` : '');
      }
      list.push({
        id: step.key,
        title: step.title,
        detail: detail || step.desc,
        tone: step.key === 'SELECT' ? 'var(--ok)' : 'var(--accent)',
      });
    }

    if (list.length === 0 && anatomy?.statementTypes?.length > 0) {
      list.push({
        id: anatomy.statementTypes[0],
        title: anatomy.statementTypes[0],
        detail: tables.map((t) => t.name).join(', ') || 'SQL Statement',
        tone: 'var(--accent)',
      });
    }

    return list;
  }, [anatomy]);

  const animSeed = `${pulseKey}-${replayNonce}`;

  // Sweep active highlight across connected stages when formatted
  useEffect(() => {
    if (stages.length === 0 || collapsed) return undefined;
    const timers = [];
    stages.forEach((_, idx) => {
      timers.push(setTimeout(() => setActiveStage(idx), 120 + idx * 170));
    });
    timers.push(setTimeout(() => setActiveStage(-1), 450 + stages.length * 170));
    return () => timers.forEach(clearTimeout);
  }, [animSeed, stages, collapsed]);

  return (
    <section className="query-plan-strip" aria-label="Animated Query Execution Plan">
      <div className="pane-header" style={{ padding: '6px 12px' }}>
        <div className="pane-title">
          <Activity size={13} style={{ color: 'var(--accent)' }} />
          <span>Animated Query Plan</span>
          <span className="meta-chip">{stages.length} stage{stages.length === 1 ? '' : 's'}</span>
        </div>

        <div className="pane-actions">
          {!collapsed && stages.length > 0 && (
            <button
              type="button"
              className="mini-btn"
              onClick={() => setReplayNonce((n) => n + 1)}
              title="Replay animated execution plan"
            >
              <Play size={12} />
              <span>Replay Plan</span>
            </button>
          )}
          <button
            type="button"
            className="mini-btn"
            onClick={onToggleCollapse}
            aria-label={collapsed ? 'Expand Query Plan' : 'Collapse Query Plan'}
          >
            {collapsed ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            <span>{collapsed ? 'Show Plan' : 'Hide'}</span>
          </button>
        </div>
      </div>

      {!collapsed && (
        <div className="query-plan-track">
          {stages.length === 0 ? (
            <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', padding: '8px 4px' }}>
              Enter a SQL query and click Format SQL to animate the execution pipeline.
            </div>
          ) : (
            <div key={animSeed} className="query-plan-flow">
              {stages.map((st, idx) => {
                const isLit = activeStage === idx;
                return (
                  <div key={st.id} className="plan-node-group">
                    <motion.div
                      initial={{ opacity: 0, y: 8, scale: 0.92 }}
                      animate={{
                        opacity: 1,
                        y: 0,
                        scale: isLit ? 1.04 : 1,
                        borderColor: isLit ? st.tone : 'var(--border-strong)',
                      }}
                      whileHover={{ y: -2 }}
                      whileTap={{ scale: 0.97 }}
                      transition={{
                        duration: 0.28,
                        delay: idx * 0.11,
                        type: 'spring',
                        stiffness: 320,
                        damping: 22,
                      }}
                      className={`plan-node clickable ${isLit ? 'lit' : ''}`}
                      onClick={() => onSelectStage?.(st)}
                      title="Click to inspect in X-Ray & Flow Map"
                    >
                      <div className="plan-node-head">
                        <span className="plan-step-pill" style={{ color: st.tone }}>
                          {idx + 1}
                        </span>
                        <span className="plan-node-title">{st.title}</span>
                      </div>
                      <div className="plan-node-detail" title={st.detail}>
                        {st.detail}
                      </div>
                    </motion.div>

                    {idx < stages.length - 1 && (
                      <svg
                        className="plan-connector"
                        width="44"
                        height="26"
                        viewBox="0 0 44 26"
                        aria-hidden="true"
                      >
                        <path
                          d="M 2 13 L 36 13"
                          stroke="var(--border-subtle)"
                          strokeWidth="1.8"
                          fill="none"
                        />
                        <motion.path
                          d="M 2 13 L 36 13"
                          stroke="var(--accent)"
                          strokeWidth="2"
                          strokeLinecap="round"
                          fill="none"
                          initial={{ pathLength: 0, opacity: 0.2 }}
                          animate={{ pathLength: 1, opacity: 1 }}
                          transition={{
                            duration: 0.34,
                            delay: idx * 0.14 + 0.08,
                            ease: 'easeInOut',
                          }}
                        />
                        <motion.polygon
                          points="34,8 42,13 34,18"
                          fill="var(--accent)"
                          initial={{ opacity: 0, x: -4 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{
                            duration: 0.2,
                            delay: idx * 0.14 + 0.32,
                          }}
                        />
                        <motion.circle
                          cy="13"
                          r="2.6"
                          fill="var(--cta-bg)"
                          initial={{ cx: 2, opacity: 0 }}
                          animate={{ cx: [2, 36], opacity: [0, 1, 0] }}
                          transition={{
                            duration: 0.45,
                            delay: idx * 0.14 + 0.1,
                            ease: 'easeInOut',
                          }}
                        />
                      </svg>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
