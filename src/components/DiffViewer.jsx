import { useCallback, useMemo, useRef, useState } from 'react';
import { GitCompare, MoveHorizontal } from 'lucide-react';
import { computeLineDiff } from '../engine/sqlDiff.js';
import { SqlTokenHighlight } from './SqlTokenHighlight.jsx';

/**
 * Before/After Diff Viewer with both an interactive Draggable Comparison Slider
 * and a Side-by-Side Line Diff table.
 */
export function DiffViewer({ rawSql, formattedSql, dialect = 'postgresql' }) {
  const [diffMode, setDiffMode] = useState('slider'); // 'slider' | 'side'
  const [changesOnly, setChangesOnly] = useState(false);
  const [sliderPct, setSliderPct] = useState(50);
  const stageRef = useRef(null);

  const { rows, stats } = useMemo(
    () => computeLineDiff(rawSql, formattedSql),
    [rawSql, formattedSql],
  );

  const visibleRows = useMemo(
    () => (changesOnly ? rows.filter((r) => r.type !== 'same') : rows),
    [rows, changesOnly],
  );

  const updateSliderFromClientX = useCallback((clientX) => {
    if (!stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setSliderPct(Math.max(4, Math.min(96, Number(pct.toFixed(1)))));
  }, []);

  const handleSliderDragStart = useCallback(
    (e) => {
      e.preventDefault();
      updateSliderFromClientX(e.clientX);
      const onMove = (ev) => updateSliderFromClientX(ev.clientX);
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [updateSliderFromClientX],
  );

  return (
    <div className="diff-container" role="region" aria-label="SQL Diff Comparison">
      <div className="pane-header">
        <div className="pane-title">
          <GitCompare size={14} style={{ color: 'var(--accent)' }} />
          <span>Before / After Diff</span>
          <span className="meta-chip" style={{ color: 'var(--ok)' }}>
            +{stats.added}
          </span>
          <span className="meta-chip" style={{ color: 'var(--err)' }}>
            -{stats.removed}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div className="segmented-group" style={{ width: 'auto' }}>
            <button
              type="button"
              className={`seg-btn ${diffMode === 'slider' ? 'active' : ''}`}
              onClick={() => setDiffMode('slider')}
            >
              <MoveHorizontal size={12} />
              <span>Slider</span>
            </button>
            <button
              type="button"
              className={`seg-btn ${diffMode === 'side' ? 'active' : ''}`}
              onClick={() => setDiffMode('side')}
            >
              <span>Line Diff</span>
            </button>
          </div>

          {diffMode === 'side' && (
            <button
              type="button"
              className={`toggle-pill ${changesOnly ? 'on' : ''}`}
              onClick={() => setChangesOnly((v) => !v)}
            >
              {changesOnly ? 'Changes Only' : 'All Lines'}
            </button>
          )}
        </div>
      </div>

      {diffMode === 'slider' ? (
        <div
          ref={stageRef}
          className="diff-slider-stage"
          onPointerDown={(e) => {
            if (e.target === e.currentTarget || e.target.closest('.diff-slider-handle')) {
              handleSliderDragStart(e);
            }
          }}
        >
          {/* Underlying Layer: AFTER (Formatted SQL) */}
          <div className="diff-slider-layer after">
            <div className="diff-slider-badge right">After (Formatted)</div>
            <pre className="diff-slider-pre">
              <SqlTokenHighlight code={formattedSql || ''} dialect={dialect} />
            </pre>
          </div>

          {/* Clipped Overlay Layer: BEFORE (Raw SQL) */}
          <div
            className="diff-slider-layer before"
            style={{ clipPath: `inset(0 ${100 - sliderPct}% 0 0)` }}
          >
            <div className="diff-slider-badge left">Before (Raw Input)</div>
            <pre className="diff-slider-pre">
              <SqlTokenHighlight code={rawSql || ''} dialect={dialect} />
            </pre>
          </div>

          {/* Draggable Vertical Curtain Handle */}
          <div
            role="slider"
            tabIndex={0}
            aria-label="Before and after diff slider"
            aria-valuemin={4}
            aria-valuemax={96}
            aria-valuenow={Math.round(sliderPct)}
            className="diff-slider-handle"
            style={{ left: `${sliderPct}%` }}
            onPointerDown={handleSliderDragStart}
            onKeyDown={(e) => {
              if (e.key === 'ArrowLeft') setSliderPct((p) => Math.max(4, p - 4));
              if (e.key === 'ArrowRight') setSliderPct((p) => Math.min(96, p + 4));
            }}
          >
            <div className="diff-slider-knob">
              <MoveHorizontal size={14} />
            </div>
          </div>
        </div>
      ) : (
        <div className="diff-table-wrap">
          {visibleRows.length === 0 ? (
            <div style={{ padding: 32, textAlign: 'center', color: 'var(--text-muted)' }}>
              Input and formatted output are identical!
            </div>
          ) : (
            visibleRows.map((row, idx) => (
              <div key={idx} className="diff-row">
                <div className="diff-cell-num">{row.leftNum ?? ''}</div>
                <div
                  className={`diff-cell-code ${row.type === 'removed' ? 'diff-removed' : ''}`}
                >
                  {row.type === 'removed' ? `- ${row.leftText}` : row.leftText}
                </div>
                <div className="diff-cell-num">{row.rightNum ?? ''}</div>
                <div
                  className={`diff-cell-code ${row.type === 'added' ? 'diff-added' : ''}`}
                >
                  {row.type === 'added' ? `+ ${row.rightText}` : row.rightText}
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
