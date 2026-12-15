import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import initSqlJs from 'sql.js';
import {
  Database,
  Download,
  Play,
  RotateCcw,
  Table2,
  Terminal,
} from 'lucide-react';
import { downloadTextFile } from '../engine/storageSecurity.js';

const SEED_SQL = `
CREATE TABLE users (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  age INTEGER NOT NULL,
  plan TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE products (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  price_usd REAL NOT NULL
);

CREATE TABLE orders (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL,
  product_id INTEGER NOT NULL,
  quantity INTEGER NOT NULL,
  total_usd REAL NOT NULL,
  status TEXT NOT NULL,
  ordered_at TEXT NOT NULL
);

CREATE TABLE employees (
  id INTEGER PRIMARY KEY,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL,
  manager_id INTEGER
);

INSERT INTO users VALUES
  (1, 'Aarav Mehta', 'aarav@acme.dev', 28, 'enterprise', '2026-11-02'),
  (2, 'Maya Lin', 'maya@acme.dev', 24, 'growth', '2026-11-18'),
  (3, 'Lucas Vance', 'lucas@acme.dev', 17, 'starter', '2026-12-01'),
  (4, 'Priya Nair', 'priya@acme.dev', 31, 'enterprise', '2026-12-09'),
  (5, 'Elena Rostova', 'elena@acme.dev', 22, 'growth', '2026-12-12');

INSERT INTO products VALUES
  (10, 'Cloud Compute Node', 'Infrastructure', 240.00),
  (11, 'Analytics Add-on', 'Intelligence', 95.00),
  (12, 'Dedicated Replica', 'Database', 420.00),
  (13, 'Audit Vault', 'Security', 150.00);

INSERT INTO orders VALUES
  (101, 1, 12, 1, 420.00, 'paid', '2026-12-01'),
  (102, 1, 11, 2, 190.00, 'paid', '2026-12-04'),
  (103, 2, 10, 1, 240.00, 'paid', '2026-12-05'),
  (104, 4, 12, 2, 840.00, 'paid', '2026-12-10'),
  (105, 4, 13, 1, 150.00, 'paid', '2026-12-11'),
  (106, 5, 11, 1, 95.00, 'refunded', '2026-12-12');

INSERT INTO employees VALUES
  (1, 'Nadia Sterling', 'CEO', NULL),
  (2, 'Marcus Chen', 'VP Engineering', 1),
  (3, 'Sofia Patel', 'Staff DB Architect', 2),
  (4, 'Devon Brooks', 'Frontend Lead', 2),
  (5, 'Kiran Rao', 'Data Engineer', 3);
`;

const PLAYGROUND_QUERIES = [
  {
    label: 'Users > 18 (Newest First)',
    sql: `SELECT id, name, email, age, plan, created_at
FROM users
WHERE age > 18
ORDER BY created_at DESC;`,
  },
  {
    label: 'Customer Revenue Join',
    sql: `SELECT u.name, u.plan, COUNT(o.id) AS orders_count, SUM(o.total_usd) AS total_spent
FROM users u
INNER JOIN orders o ON o.user_id = u.id
WHERE o.status = 'paid'
GROUP BY u.id, u.name, u.plan
ORDER BY total_spent DESC;`,
  },
  {
    label: 'Category Sales Breakdown',
    sql: `SELECT p.category, SUM(o.quantity) AS units_sold, SUM(o.total_usd) AS revenue_usd
FROM products p
LEFT JOIN orders o ON o.product_id = p.id AND o.status = 'paid'
GROUP BY p.category
ORDER BY revenue_usd DESC;`,
  },
  {
    label: 'Recursive Org Hierarchy',
    sql: `WITH RECURSIVE org AS (
  SELECT id, full_name, role, 1 AS depth
  FROM employees
  WHERE manager_id IS NULL
  UNION ALL
  SELECT e.id, e.full_name, e.role, o.depth + 1
  FROM employees e
  INNER JOIN org o ON e.manager_id = o.id
)
SELECT depth, full_name, role FROM org ORDER BY depth, full_name;`,
  },
];

function sanitizeCsvCell(val) {
  const s = val === null || val === undefined ? '' : String(val);
  // Mitigate CSV formula injection (=, +, -, @, tab, cr)
  const neutralized = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

/**
 * In-Browser SQL Playground powered by sql.js (SQLite compiled to WebAssembly).
 */
export function SqlPlayground({ externalSql, onUseQueryInFormatter, onNotify }) {
  const [status, setStatus] = useState('loading'); // 'loading' | 'ready' | 'error'
  const [initError, setInitError] = useState('');
  const [queryText, setQueryText] = useState(PLAYGROUND_QUERIES[0].sql);
  const [results, setResults] = useState([]);
  const [execError, setExecError] = useState('');
  const [execTimeMs, setExecTimeMs] = useState(null);
  const [schemaTables, setSchemaTables] = useState([]);

  const dbRef = useRef(null);
  const sqlModuleRef = useRef(null);

  const refreshSchema = useCallback((db) => {
    try {
      const tblRes = db.exec(
        "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name;",
      );
      const names = tblRes[0]?.values?.map((r) => String(r[0])) || [];
      const detailed = names.map((tbl) => {
        const safeIdent = tbl.replace(/"/g, '""');
        const info = db.exec(`PRAGMA table_info("${safeIdent}");`);
        const cols = info[0]?.values?.map((c) => `${c[1]} (${c[2] || 'ANY'})`) || [];
        return { name: tbl, cols };
      });
      setSchemaTables(detailed);
    } catch {
      setSchemaTables([]);
    }
  }, []);

  const runQuery = useCallback(
    (sqlToRun) => {
      const db = dbRef.current;
      if (!db) return;
      const clean = (sqlToRun ?? queryText).trim();
      if (!clean) return;
      setExecError('');
      const t0 = performance.now();
      try {
        const res = db.exec(clean);
        const dt = Number((performance.now() - t0).toFixed(2));
        setExecTimeMs(dt);
        setResults(res);
        refreshSchema(db);
      } catch (err) {
        setExecError(err?.message || 'SQL execution failed.');
        setResults([]);
        setExecTimeMs(null);
      }
    },
    [queryText, refreshSchema],
  );

  const resetDatabase = useCallback(() => {
    if (!sqlModuleRef.current) return;
    if (dbRef.current) {
      dbRef.current.close();
    }
    const db = new sqlModuleRef.current.Database();
    db.run(SEED_SQL);
    dbRef.current = db;
    refreshSchema(db);
    setExecError('');
    runQuery(queryText);
    onNotify?.('Sample database reset');
  }, [queryText, refreshSchema, runQuery, onNotify]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const SQL = await initSqlJs({
          locateFile: () => '/sql-wasm.wasm',
        });
        if (!active) return;
        sqlModuleRef.current = SQL;
        const db = new SQL.Database();
        db.run(SEED_SQL);
        dbRef.current = db;
        refreshSchema(db);
        setStatus('ready');
        const initialRes = db.exec(PLAYGROUND_QUERIES[0].sql);
        setResults(initialRes);
      } catch (err) {
        if (!active) return;
        setStatus('error');
        setInitError(err?.message || 'Failed to initialize sql.js WebAssembly engine.');
      }
    })();

    return () => {
      active = false;
      if (dbRef.current) {
        dbRef.current.close();
        dbRef.current = null;
      }
    };
  }, [refreshSchema]);

  const activeResult = useMemo(() => results[results.length - 1] || null, [results]);

  const handleExportCsv = () => {
    if (!activeResult) return;
    const header = activeResult.columns.map(sanitizeCsvCell).join(',');
    const body = activeResult.values
      .map((row) => row.map(sanitizeCsvCell).join(','))
      .join('\n');
    downloadTextFile(`${header}\n${body}`, 'playground-results.csv', 'text/csv;charset=utf-8');
    onNotify?.('Exported CSV');
  };

  return (
    <div className="playground-shell" role="region" aria-label="In-Browser SQL Playground">
      <div className="pane-header">
        <div className="pane-title">
          <Terminal size={14} style={{ color: 'var(--accent)' }} />
          <span>SQL Playground (In-Browser SQLite WASM)</span>
          {execTimeMs !== null && (
            <span className="meta-chip" style={{ color: 'var(--ok)' }}>
              {execTimeMs} ms
            </span>
          )}
        </div>

        <div className="pane-actions">
          {externalSql && (
            <button
              type="button"
              className="mini-btn"
              onClick={() => {
                setQueryText(externalSql);
                runQuery(externalSql);
              }}
            >
              Load From Formatter
            </button>
          )}
          <button
            type="button"
            className="mini-btn"
            onClick={() => onUseQueryInFormatter?.(queryText)}
          >
            Send To Formatter
          </button>
          <button type="button" className="mini-btn" onClick={resetDatabase}>
            <RotateCcw size={12} />
            <span>Reset DB</span>
          </button>
          <button
            type="button"
            className="studio-btn primary"
            style={{ padding: '4px 10px', fontSize: '0.72rem' }}
            disabled={status !== 'ready'}
            onClick={() => runQuery(queryText)}
          >
            <Play size={12} />
            <span>Run Query</span>
          </button>
        </div>
      </div>

      {status === 'loading' && (
        <div style={{ padding: 24, color: 'var(--text-secondary)', fontSize: '0.8rem' }}>
          Loading WebAssembly SQLite engine...
        </div>
      )}

      {status === 'error' && (
        <div style={{ padding: 24, color: 'var(--err)', fontSize: '0.8rem' }}>
          {initError}
        </div>
      )}

      {status === 'ready' && (
        <div className="playground-grid">
          {/* Schema & Sample Queries Column */}
          <div className="playground-schema">
            <div className="intel-card-title" style={{ marginBottom: 4 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <Database size={12} />
                <span>Sample Tables</span>
              </span>
            </div>

            {schemaTables.map((t) => (
              <div key={t.name} className="schema-table-box">
                <div style={{ fontWeight: 700, fontSize: '0.75rem', fontFamily: 'var(--font-mono)', display: 'flex', alignItems: 'center', gap: 5 }}>
                  <Table2 size={12} style={{ color: 'var(--accent)' }} />
                  <span>{t.name}</span>
                </div>
                <div style={{ fontSize: '0.67rem', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', marginTop: 3 }}>
                  {t.cols.join(', ')}
                </div>
              </div>
            ))}

            <div className="intel-card-title" style={{ marginTop: 8 }}>
              <span>Try Queries</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {PLAYGROUND_QUERIES.map((q) => (
                <button
                  key={q.label}
                  type="button"
                  className="nav-item"
                  style={{ border: '1px solid var(--border-subtle)' }}
                  onClick={() => {
                    setQueryText(q.sql);
                    runQuery(q.sql);
                  }}
                >
                  <span className="nav-item-label">{q.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Query Input + Live Results Grid */}
          <div className="playground-main">
            <textarea
              className="playground-textarea"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                  e.preventDefault();
                  runQuery(queryText);
                }
              }}
              spellCheck={false}
              aria-label="Playground SQL Query"
            />

            <div className="playground-results">
              <div className="pane-header" style={{ padding: '6px 10px' }}>
                <span style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
                  {execError
                    ? 'Execution Error'
                    : activeResult
                      ? `${activeResult.values.length} row${activeResult.values.length === 1 ? '' : 's'} returned`
                      : 'Statement executed successfully (0 rows)'}
                </span>
                {activeResult && (
                  <button type="button" className="mini-btn" onClick={handleExportCsv}>
                    <Download size={12} />
                    <span>CSV</span>
                  </button>
                )}
              </div>

              {execError ? (
                <div style={{ padding: 12, color: 'var(--err)', fontFamily: 'var(--font-mono)', fontSize: '0.76rem' }}>
                  {execError}
                </div>
              ) : activeResult ? (
                <div className="results-table-scroll">
                  <table className="results-table">
                    <thead>
                      <tr>
                        {activeResult.columns.map((col, idx) => (
                          <th key={idx}>{col}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {activeResult.values.map((row, rIdx) => (
                        <tr key={rIdx}>
                          {row.map((cell, cIdx) => (
                            <td key={cIdx}>
                              {cell === null ? <span style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>NULL</span> : String(cell)}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div style={{ padding: 16, color: 'var(--text-muted)', fontSize: '0.75rem' }}>
                  Query executed. Run a SELECT statement to view result rows.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
