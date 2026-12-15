import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { CheckCircle2, Sparkles, Wand2, X } from 'lucide-react';
import { generateOptimizedSql } from '../engine/sqlGenerator.js';
import { DIALECTS } from '../engine/sqlKeywords.js';

const INTENTS = [
  { id: 'select', label: 'Simple Select (No Join)' },
  { id: 'join', label: 'Multi-Table Join' },
  { id: 'aggregate', label: 'Group & Aggregate' },
  { id: 'window', label: 'Top-N Window CTE' },
  { id: 'upsert', label: 'Atomic Upsert' },
  { id: 'update', label: 'Safe Update' },
  { id: 'delete', label: 'Safe Delete' },
];

/**
 * Interactive Optimized SQL Query Generator Modal.
 * Allows optional JOINs, optional WHERE filters, optional sorting/limits,
 * and ensures index-friendly, parameterized SQL output.
 */
export function QueryGeneratorModal({ isOpen, onClose, activeDialect, formatOptions, onInsertSql }) {
  const [spec, setSpec] = useState({
    intent: 'select',
    dialect: activeDialect || 'postgresql',
    table: 'orders',
    alias: 'o',
    columns: 'id, user_id, total_cents, status, created_at',
    includeJoin: false,
    joinType: 'INNER JOIN',
    joinTable: 'users',
    joinAlias: 'u',
    joinLeftCol: 'user_id',
    joinRightCol: 'id',
    includeFilter: true,
    filterCol: 'status',
    filterOp: '=',
    filterVal: 'paid',
    useParameterized: true,
    aggFn: 'SUM',
    aggCol: 'total_cents',
    groupByCols: 'user_id, status',
    partitionCol: 'user_id',
    topN: 3,
    includeSortLimit: true,
    orderCol: 'created_at',
    orderDir: 'DESC',
    limit: 50,
  });

  const generated = useMemo(
    () => generateOptimizedSql(spec, formatOptions),
    [spec, formatOptions],
  );

  if (!isOpen) return null;

  const setField = (k, v) => setSpec((prev) => ({ ...prev, [k]: v }));

  const handleIntentChange = (intentId) => {
    setSpec((prev) => ({
      ...prev,
      intent: intentId,
      includeJoin: intentId === 'join' ? true : intentId === 'select' ? false : prev.includeJoin,
    }));
  };

  const canHaveJoin = spec.intent === 'select' || spec.intent === 'join' || spec.intent === 'aggregate' || spec.intent === 'window';
  const showJoinFields = spec.intent === 'join' || (canHaveJoin && spec.includeJoin);
  const canToggleFilter = spec.intent !== 'update' && spec.intent !== 'delete' && spec.intent !== 'upsert';
  const showFilterFields = spec.intent === 'update' || spec.intent === 'delete' || (spec.intent !== 'upsert' && spec.includeFilter);
  const canSortLimit = spec.intent === 'select' || spec.intent === 'join' || spec.intent === 'aggregate' || spec.intent === 'window';

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Optimized SQL Query Generator"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, y: 12, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.2, ease: 'easeOut' }}
        className="command-modal onboarding-modal"
        style={{ width: 'min(880px, 95vw)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="onboarding-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <div className="brand-mark" aria-hidden="true">
              <Wand2 size={15} />
            </div>
            <div>
              <div style={{ fontSize: '0.67rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--accent)' }}>
                Optimized Query Builder
              </div>
              <h2 style={{ margin: 0, fontSize: '1rem', fontWeight: 700 }}>
                Generate Optimized SQL Query
              </h2>
            </div>
          </div>

          <button type="button" className="mini-btn" onClick={onClose} aria-label="Close generator">
            <X size={16} />
          </button>
        </div>

        <div className="onboarding-body" style={{ gap: 14 }}>
          {/* 1. Intent Pills */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span className="control-label">1. Query Pattern (Single Table or Join)</span>
            <div className="chip-grid">
              {INTENTS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`toggle-pill ${spec.intent === item.id ? 'on' : ''}`}
                  onClick={() => handleIntentChange(item.id)}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* 2. Optional Clause Switches */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span className="control-label">Optional Clauses:</span>
            {canHaveJoin && spec.intent !== 'join' && (
              <button
                type="button"
                className={`toggle-pill ${spec.includeJoin ? 'on' : ''}`}
                onClick={() => setField('includeJoin', !spec.includeJoin)}
              >
                {spec.includeJoin ? 'JOIN: Included' : '+ Add JOIN (Optional)'}
              </button>
            )}
            {canToggleFilter && (
              <button
                type="button"
                className={`toggle-pill ${spec.includeFilter ? 'on' : ''}`}
                onClick={() => setField('includeFilter', !spec.includeFilter)}
              >
                {spec.includeFilter ? 'WHERE Filter: ON' : 'WHERE Filter: OFF'}
              </button>
            )}
            {canSortLimit && (
              <button
                type="button"
                className={`toggle-pill ${spec.includeSortLimit ? 'on' : ''}`}
                onClick={() => setField('includeSortLimit', !spec.includeSortLimit)}
              >
                {spec.includeSortLimit ? 'Sort & Limit: ON' : 'Sort & Limit: OFF'}
              </button>
            )}
            <button
              type="button"
              className={`toggle-pill ${spec.useParameterized ? 'on' : ''}`}
              onClick={() => setField('useParameterized', !spec.useParameterized)}
            >
              {spec.useParameterized ? 'Bound Params ($1/@p1): ON' : 'Literal Values'}
            </button>
          </div>

          {/* 3. Form Grid (Properly Dark-Themed Inputs) */}
          <div className="gen-form-grid">
            <label className="gen-field">
              <span>SQL Dialect</span>
              <select
                className="sidebar-select"
                value={spec.dialect}
                onChange={(e) => setField('dialect', e.target.value)}
              >
                {DIALECTS.map((d) => (
                  <option key={d.id} value={d.id}>{d.label}</option>
                ))}
              </select>
            </label>

            <label className="gen-field">
              <span>Primary Table</span>
              <input
                type="text"
                className="sidebar-input"
                value={spec.table}
                onChange={(e) => setField('table', e.target.value)}
                placeholder="orders"
              />
            </label>

            <label className="gen-field">
              <span>Table Alias</span>
              <input
                type="text"
                className="sidebar-input"
                value={spec.alias}
                onChange={(e) => setField('alias', e.target.value)}
                placeholder="o"
              />
            </label>

            <label className="gen-field" style={{ gridColumn: '1 / -1' }}>
              <span>Columns (explicit list — avoids SELECT *)</span>
              <input
                type="text"
                className="sidebar-input"
                value={spec.columns}
                onChange={(e) => setField('columns', e.target.value)}
                placeholder="id, user_id, total_cents, created_at"
              />
            </label>

            {showJoinFields && (
              <>
                <label className="gen-field">
                  <span>Join Type</span>
                  <select
                    className="sidebar-select"
                    value={spec.joinType}
                    onChange={(e) => setField('joinType', e.target.value)}
                  >
                    <option value="INNER JOIN">INNER JOIN</option>
                    <option value="LEFT JOIN">LEFT JOIN</option>
                    <option value="RIGHT JOIN">RIGHT JOIN</option>
                  </select>
                </label>
                <label className="gen-field">
                  <span>Joined Table</span>
                  <input
                    type="text"
                    className="sidebar-input"
                    value={spec.joinTable}
                    onChange={(e) => setField('joinTable', e.target.value)}
                    placeholder="users"
                  />
                </label>
                <label className="gen-field">
                  <span>Join Key (Left = Right)</span>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input
                      type="text"
                      className="sidebar-input"
                      value={spec.joinLeftCol}
                      onChange={(e) => setField('joinLeftCol', e.target.value)}
                      placeholder="user_id"
                    />
                    <input
                      type="text"
                      className="sidebar-input"
                      value={spec.joinRightCol}
                      onChange={(e) => setField('joinRightCol', e.target.value)}
                      placeholder="id"
                    />
                  </div>
                </label>
              </>
            )}

            {spec.intent === 'aggregate' && (
              <>
                <label className="gen-field">
                  <span>Aggregate Function</span>
                  <select
                    className="sidebar-select"
                    value={spec.aggFn}
                    onChange={(e) => setField('aggFn', e.target.value)}
                  >
                    <option value="SUM">SUM</option>
                    <option value="COUNT">COUNT</option>
                    <option value="AVG">AVG</option>
                    <option value="MAX">MAX</option>
                    <option value="MIN">MIN</option>
                  </select>
                </label>
                <label className="gen-field">
                  <span>Metric Column</span>
                  <input
                    type="text"
                    className="sidebar-input"
                    value={spec.aggCol}
                    onChange={(e) => setField('aggCol', e.target.value)}
                  />
                </label>
                <label className="gen-field">
                  <span>Group By Columns</span>
                  <input
                    type="text"
                    className="sidebar-input"
                    value={spec.groupByCols}
                    onChange={(e) => setField('groupByCols', e.target.value)}
                  />
                </label>
              </>
            )}

            {spec.intent === 'window' && (
              <>
                <label className="gen-field">
                  <span>Partition By Column</span>
                  <input
                    type="text"
                    className="sidebar-input"
                    value={spec.partitionCol}
                    onChange={(e) => setField('partitionCol', e.target.value)}
                  />
                </label>
                <label className="gen-field">
                  <span>Top N Per Group</span>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    className="sidebar-input"
                    value={spec.topN}
                    onChange={(e) => setField('topN', e.target.value)}
                  />
                </label>
              </>
            )}

            {showFilterFields && (
              <>
                <label className="gen-field">
                  <span>WHERE Filter Column</span>
                  <input
                    type="text"
                    className="sidebar-input"
                    value={spec.filterCol}
                    onChange={(e) => setField('filterCol', e.target.value)}
                  />
                </label>

                <label className="gen-field">
                  <span>Operator</span>
                  <select
                    className="sidebar-select"
                    value={spec.filterOp}
                    onChange={(e) => setField('filterOp', e.target.value)}
                  >
                    <option value="=">=</option>
                    <option value=">=">&gt;=</option>
                    <option value=">">&gt;</option>
                    <option value="<">&lt;</option>
                    <option value="IN">IN (...)</option>
                    <option value="PREFIX LIKE">PREFIX LIKE (Index-safe)</option>
                    <option value="IS NOT NULL">IS NOT NULL</option>
                  </select>
                </label>

                <label className="gen-field">
                  <span>Filter Value</span>
                  <input
                    type="text"
                    className="sidebar-input"
                    value={spec.useParameterized && spec.filterOp !== 'IN' && spec.filterOp !== 'IS NOT NULL' ? '' : spec.filterVal}
                    disabled={spec.useParameterized && spec.filterOp !== 'IN' && spec.filterOp !== 'IS NOT NULL'}
                    onChange={(e) => setField('filterVal', e.target.value)}
                    placeholder={spec.useParameterized ? 'Bound parameter active' : 'paid'}
                  />
                </label>
              </>
            )}

            {canSortLimit && spec.includeSortLimit && (
              <label className="gen-field" style={{ gridColumn: '1 / -1' }}>
                <span>Order By &amp; Row Limit</span>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    type="text"
                    className="sidebar-input"
                    style={{ flex: 1 }}
                    value={spec.orderCol}
                    onChange={(e) => setField('orderCol', e.target.value)}
                    placeholder="created_at"
                  />
                  <select
                    className="sidebar-select"
                    style={{ width: 96 }}
                    value={spec.orderDir}
                    onChange={(e) => setField('orderDir', e.target.value)}
                  >
                    <option value="DESC">DESC</option>
                    <option value="ASC">ASC</option>
                  </select>
                  <input
                    type="number"
                    min={1}
                    max={10000}
                    style={{ width: 88 }}
                    className="sidebar-input"
                    value={spec.limit}
                    onChange={(e) => setField('limit', e.target.value)}
                  />
                </div>
              </label>
            )}
          </div>

          {/* Live Preview + Optimization Checklist */}
          <div className="intel-card">
            <div className="intel-card-title">
              <span>Live Optimized SQL Preview</span>
              <span className="meta-chip" style={{ color: 'var(--ok)' }}>Index &amp; Security Hardened</span>
            </div>

            <pre
              style={{
                margin: 0,
                padding: 10,
                borderRadius: 8,
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border-subtle)',
                fontFamily: 'var(--font-mono)',
                fontSize: '0.74rem',
                lineHeight: 1.55,
                whiteSpace: 'pre-wrap',
                color: 'var(--text-primary)',
              }}
            >
              {generated.sql}
            </pre>

            <div className="chip-grid" style={{ marginTop: 4 }}>
              {generated.optimizations.map((opt, idx) => (
                <span key={idx} className="meta-chip" style={{ color: 'var(--ok)' }}>
                  <CheckCircle2 size={11} />
                  <span>{opt}</span>
                </span>
              ))}
            </div>
          </div>
        </div>

        <div className="onboarding-footer">
          <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
            Inserts query, animates Query Plan, and runs Health Audit automatically
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="studio-btn" onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className="studio-btn primary"
              onClick={() => {
                onInsertSql(generated.sql, generated.dialect);
                onClose();
              }}
            >
              <Sparkles size={14} />
              <span>Insert &amp; Format SQL</span>
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
