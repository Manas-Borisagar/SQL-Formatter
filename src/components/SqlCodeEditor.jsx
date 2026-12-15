import { useEffect, useMemo, useRef, useState } from 'react';
import {
  MSSQL,
  MySQL,
  PLSQL,
  PostgreSQL,
  SQLite,
  StandardSQL,
  sql as sqlExtension,
} from '@codemirror/lang-sql';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { lintGutter, setDiagnostics } from '@codemirror/lint';
import { Compartment, EditorState } from '@codemirror/state';
import {
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
  placeholder as cmPlaceholder,
} from '@codemirror/view';
import { tags } from '@lezer/highlight';
import { motion, useAnimationControls } from 'framer-motion';
import {
  ArrowLeftRight,
  Check,
  ClipboardPaste,
  Copy,
  Download,
  FileUp,
  Trash2,
  WrapText,
} from 'lucide-react';
import { validateAndReadSqlFile } from '../engine/storageSecurity.js';

function getCmDialect(dialectId) {
  switch (dialectId) {
    case 'postgresql':
    case 'redshift':
    case 'duckdb':
    case 'snowflake':
      return PostgreSQL;
    case 'mysql':
      return MySQL;
    case 'tsql':
      return MSSQL;
    case 'sqlite':
      return SQLite;
    case 'oracle':
      return PLSQL;
    default:
      return StandardSQL;
  }
}

const sqlHighlightStyle = HighlightStyle.define([
  { tag: tags.keyword, color: 'var(--tok-keyword)', fontWeight: '600' },
  { tag: tags.standard(tags.name), color: 'var(--tok-function)' },
  { tag: tags.function(tags.variableName), color: 'var(--tok-function)' },
  { tag: tags.typeName, color: 'var(--tok-type)' },
  { tag: tags.string, color: 'var(--tok-string)' },
  { tag: tags.number, color: 'var(--tok-number)' },
  { tag: tags.bool, color: 'var(--tok-boolean)', fontWeight: '600' },
  { tag: tags.null, color: 'var(--tok-boolean)', fontWeight: '600' },
  { tag: tags.operator, color: 'var(--tok-operator)' },
  { tag: tags.comment, color: 'var(--tok-comment)', fontStyle: 'italic' },
  { tag: tags.variableName, color: 'var(--tok-ident)' },
  { tag: tags.special(tags.string), color: 'var(--tok-quoted)' },
]);

const studioEditorTheme = EditorView.theme({
  '&': {
    height: '100%',
    width: '100%',
    backgroundColor: 'var(--bg-elevated)',
    color: 'var(--tok-ident)',
    fontFamily: 'var(--font-mono)',
    fontSize: '12.5px',
  },
  '.cm-scroller': {
    overflow: 'auto',
    fontFamily: 'var(--font-mono)',
    lineHeight: '1.65',
  },
  '.cm-content': {
    padding: '10px 0',
    caretColor: 'var(--caret-color)',
  },
  '.cm-line': {
    padding: '0 12px',
  },
  '.cm-gutters': {
    backgroundColor: 'var(--bg-panel)',
    color: 'var(--text-muted)',
    borderRight: '1px solid var(--border-subtle)',
    fontFamily: 'var(--font-mono)',
    fontSize: '12px',
  },
  '.cm-activeLine': {
    backgroundColor: 'var(--active-line-bg)',
  },
  '.cm-activeLineGutter': {
    backgroundColor: 'var(--active-line-bg)',
    color: 'var(--text-primary)',
    fontWeight: '600',
  },
  '.cm-selectionBackground, ::selection': {
    backgroundColor: 'var(--selection-bg) !important',
  },
  '&.cm-focused .cm-cursor': {
    borderLeftColor: 'var(--caret-color)',
  },
  '.cm-tooltip': {
    backgroundColor: 'var(--bg-panel)',
    color: 'var(--text-primary)',
    border: '1px solid var(--border-strong)',
    borderRadius: '7px',
    fontSize: '12px',
  },
});

/**
 * CodeMirror 6 SQL Editor / Read-only Output Card with live inline lint diagnostics,
 * soft word wrap, drag-and-drop upload, jump-to-line, and Framer Motion format pulse.
 */
export function SqlCodeEditor({
  mode = 'input',
  title,
  value,
  onChange,
  dialect,
  diagnostics = [],
  jumpToLineRequest = null,
  onFormatShortcut,
  onMinifyShortcut,
  onApplyOutputToInput,
  onDownload,
  onNotify,
  statsLabel,
  formatPulseKey = 0,
}) {
  const [cursorMeta, setCursorMeta] = useState({ line: 1, col: 1 });
  const [copied, setCopied] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [wordWrap, setWordWrap] = useState(true);

  const hostRef = useRef(null);
  const viewRef = useRef(null);
  const fileInputRef = useRef(null);

  const dialectCompartment = useMemo(() => new Compartment(), []);
  const wrapCompartment = useMemo(() => new Compartment(), []);
  const pulseControls = useAnimationControls();

  const callbacksRef = useRef({ onChange, onFormatShortcut, onMinifyShortcut });
  useEffect(() => {
    callbacksRef.current = { onChange, onFormatShortcut, onMinifyShortcut };
  }, [onChange, onFormatShortcut, onMinifyShortcut]);

  const lineCount = useMemo(() => (value ? value.split('\n').length : 1), [value]);

  // Mount CodeMirror 6 once
  useEffect(() => {
    if (!hostRef.current) return undefined;

    const isReadOnly = mode === 'output';

    const shortcutMap = keymap.of([
      {
        key: 'Mod-Enter',
        run: () => {
          callbacksRef.current.onFormatShortcut?.();
          return true;
        },
      },
      {
        key: 'Mod-Shift-m',
        run: () => {
          callbacksRef.current.onMinifyShortcut?.();
          return true;
        },
      },
      indentWithTab,
      ...defaultKeymap,
      ...historyKeymap,
    ]);

    const state = EditorState.create({
      doc: value || '',
      extensions: [
        lineNumbers(),
        highlightActiveLineGutter(),
        highlightActiveLine(),
        history(),
        lintGutter(),
        syntaxHighlighting(sqlHighlightStyle),
        studioEditorTheme,
        dialectCompartment.of(sqlExtension({ dialect: getCmDialect(dialect) })),
        wrapCompartment.of(wordWrap ? EditorView.lineWrapping : []),
        shortcutMap,
        EditorState.tabSize.of(2),
        EditorState.readOnly.of(isReadOnly),
        EditorView.editable.of(!isReadOnly),
        cmPlaceholder(
          isReadOnly
            ? 'Formatted SQL will appear here...'
            : '-- Paste, type, or drop a .sql file here...',
        ),
        EditorView.updateListener.of((update) => {
          if (update.docChanged && !isReadOnly) {
            const nextVal = update.state.doc.toString();
            callbacksRef.current.onChange?.(nextVal);
          }
          if (update.selectionSet || update.docChanged) {
            const head = update.state.selection.main.head;
            const ln = update.state.doc.lineAt(head);
            setCursorMeta({ line: ln.number, col: head - ln.from + 1 });
          }
        }),
      ],
    });

    const view = new EditorView({
      state,
      parent: hostRef.current,
    });
    viewRef.current = view;

    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // Intentionally mount once per pane mode; updates flow via transactions & compartments.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  // Sync external value changes into CodeMirror without resetting cursor unnecessarily
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current !== (value || '')) {
      view.dispatch({
        changes: { from: 0, to: current.length, insert: value || '' },
      });
    }
  }, [value]);

  // Reconfigure SQL dialect dynamically
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: dialectCompartment.reconfigure(sqlExtension({ dialect: getCmDialect(dialect) })),
    });
  }, [dialect, dialectCompartment]);

  // Reconfigure word wrapping dynamically
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: wrapCompartment.reconfigure(wordWrap ? EditorView.lineWrapping : []),
    });
  }, [wordWrap, wrapCompartment]);

  // Push live diagnostics (syntax + security + performance) into CodeMirror lint gutter & squiggles
  useEffect(() => {
    const view = viewRef.current;
    if (!view || mode !== 'input') return;
    const doc = view.state.doc;
    const cmDiags = [];
    for (const d of diagnostics) {
      if (!d.line || d.line > doc.lines) continue;
      const lineObj = doc.line(Math.max(1, d.line));
      const rawFrom = lineObj.from + Math.max(0, (d.col || 1) - 1);
      const from = Math.max(0, Math.min(doc.length, rawFrom));
      const to = Math.max(from, Math.min(doc.length, Math.min(lineObj.to, from + 14)));
      cmDiags.push({
        from,
        to,
        severity: d.severity === 'error' ? 'error' : d.severity === 'warning' ? 'warning' : 'info',
        message: d.fix ? `${d.message}\nFix: ${d.fix}` : d.message,
      });
    }
    view.dispatch(setDiagnostics(view.state, cmDiags));
  }, [diagnostics, mode, value]);

  // Animate output pane smoothly on format without remounting the CodeMirror DOM node
  useEffect(() => {
    if (mode !== 'output' || formatPulseKey === 0) return;
    pulseControls.start({
      opacity: [0.55, 1],
      y: [4, 0],
      transition: { duration: 0.28, ease: 'easeOut' },
    });
  }, [formatPulseKey, mode, pulseControls]);

  // Jump to line requested by Audit diagnostic
  useEffect(() => {
    const view = viewRef.current;
    if (mode !== 'input' || !view || !jumpToLineRequest?.line) return;
    const targetLine = Math.max(1, Math.min(view.state.doc.lines, jumpToLineRequest.line));
    const lineObj = view.state.doc.line(targetLine);
    view.focus();
    view.dispatch({
      selection: { anchor: lineObj.from, head: lineObj.to },
      effects: EditorView.scrollIntoView(lineObj.from, { y: 'center' }),
    });
  }, [jumpToLineRequest, mode]);

  const handleCopy = async () => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      onNotify?.('Copied SQL to clipboard');
      setTimeout(() => setCopied(false), 1600);
    } catch {
      onNotify?.('Clipboard access denied by browser', 'error');
    }
  };

  const handlePaste = async () => {
    if (mode !== 'input') return;
    try {
      const clip = await navigator.clipboard.readText();
      if (clip) {
        onChange?.(clip);
        onNotify?.('Pasted SQL from clipboard');
      }
    } catch {
      onNotify?.('Use Ctrl/Cmd+V directly in the editor', 'warning');
    }
  };

  const handleFilePicked = async (file) => {
    if (!file) return;
    try {
      const text = await validateAndReadSqlFile(file);
      onChange?.(text);
      onNotify?.(`Loaded ${file.name}`);
    } catch (err) {
      onNotify?.(err.message || 'Failed to read file', 'error');
    }
  };

  return (
    <section
      className={`editor-card ${dragActive ? 'drag-active' : ''}`}
      aria-label={title}
      onDragOver={(e) => {
        if (mode !== 'input') return;
        e.preventDefault();
        setDragActive(true);
      }}
      onDragLeave={() => setDragActive(false)}
      onDrop={(e) => {
        if (mode !== 'input') return;
        e.preventDefault();
        setDragActive(false);
        const file = e.dataTransfer?.files?.[0];
        if (file) handleFilePicked(file);
      }}
    >
      {dragActive && (
        <div className="drop-overlay">
          <FileUp size={26} />
          <span>Drop .sql / .ddl / .txt file (max 512 KB)</span>
        </div>
      )}

      <div className="pane-header">
        <div className="pane-title">
          <span className={`pane-dot ${mode === 'output' ? 'output' : ''}`} />
          <span>{title}</span>
          {statsLabel && (
            <span style={{ fontWeight: 400, color: 'var(--text-muted)', fontSize: '0.7rem' }}>
              · {statsLabel}
            </span>
          )}
        </div>

        <div className="pane-actions">
          <button
            type="button"
            className={`mini-btn ${wordWrap ? 'active' : ''}`}
            onClick={() => setWordWrap((w) => !w)}
            title="Toggle line wrapping"
          >
            <WrapText size={13} />
            <span>Wrap</span>
          </button>

          {mode === 'input' ? (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept=".sql,.txt,.ddl,.dml,.psql,.mysql"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleFilePicked(f);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                className="mini-btn"
                onClick={() => fileInputRef.current?.click()}
                title="Open .sql file"
              >
                <FileUp size={13} />
                <span>Open</span>
              </button>
              <button type="button" className="mini-btn" onClick={handlePaste} title="Paste from clipboard">
                <ClipboardPaste size={13} />
                <span>Paste</span>
              </button>
              <button type="button" className="mini-btn" onClick={() => onChange?.('')} title="Clear input">
                <Trash2 size={13} />
                <span>Clear</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="mini-btn"
                onClick={onApplyOutputToInput}
                title="Move formatted output back to input editor"
              >
                <ArrowLeftRight size={13} />
                <span>To Input</span>
              </button>
              <button type="button" className="mini-btn" onClick={onDownload} title="Save .sql file">
                <Download size={13} />
                <span>Save .sql</span>
              </button>
            </>
          )}

          <button
            type="button"
            className={`mini-btn ${copied ? 'success' : ''}`}
            onClick={handleCopy}
            title="Copy SQL"
          >
            {copied ? <Check size={13} /> : <Copy size={13} />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
      </div>

      {mode === 'output' ? (
        <motion.div
          animate={pulseControls}
          className="cm-host"
          ref={hostRef}
        />
      ) : (
        <div className="cm-host" ref={hostRef} />
      )}

      <div className="pane-footer">
        <span>
          {mode === 'input'
            ? `Ln ${cursorMeta.line}, Col ${cursorMeta.col}`
            : `${lineCount} lines · ${(value || '').length.toLocaleString()} chars`}
        </span>
        <span>
          {mode === 'input' ? 'CodeMirror 6 · Ctrl/Cmd + Enter to format' : 'Formatted via sql-formatter'}
        </span>
      </div>
    </section>
  );
}
