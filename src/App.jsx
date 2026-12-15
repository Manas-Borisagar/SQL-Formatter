import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  BookOpen,
  Columns2,
  Command,
  Database,
  FileCode2,
  GitCompare,
  HelpCircle,
  Maximize2,
  Minimize2,
  Monitor,
  PanelRightClose,
  PanelRightOpen,
  Play,
  Share2,
  ShieldCheck,
  Sparkles,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import './App.css';
import { AnimatedQueryPlan } from './components/AnimatedQueryPlan.jsx';
import { CommandPalette } from './components/CommandPalette.jsx';
import { DialectCheatSheetModal } from './components/DialectCheatSheetModal.jsx';
import { DiffViewer } from './components/DiffViewer.jsx';
import { OnboardingModals } from './components/OnboardingModals.jsx';
import { QueryGeneratorModal } from './components/QueryGeneratorModal.jsx';
import { QueryInspectorPanel } from './components/QueryInspectorPanel.jsx';
import { SqlCodeEditor } from './components/SqlCodeEditor.jsx';
import { SqlPlayground } from './components/SqlPlayground.jsx';
import { analyzeSql } from './engine/sqlAnalyzer.js';
import {
  DEFAULT_FORMAT_OPTIONS,
  formatSql,
  minifySql,
  sanitizeFormatOptions,
} from './engine/sqlFormatter.js';
import { DIALECT_MAP, DIALECTS } from './engine/sqlKeywords.js';
import { SQL_PRESETS } from './engine/sqlPresets.js';
import {
  SHARE_BASE_URL,
  decodeShareHash,
  downloadTextFile,
  encodeShareHash,
  loadStorageJson,
  sanitizeSqlText,
  saveStorageJson,
} from './engine/storageSecurity.js';

const THEMES = [
  { id: 'graphite', label: 'Graphite' },
  { id: 'espresso', label: 'Espresso' },
  { id: 'paper', label: 'Paper' },
];

const DEFAULT_PANELS = {
  leftWidth: 244,
  rightWidth: 356,
  splitRatio: 50,
};

function clampNum(val, min, max, fallback) {
  return typeof val === 'number' && Number.isFinite(val)
    ? Math.max(min, Math.min(max, val))
    : fallback;
}

export default function App() {
  const initialShare = useMemo(() => decodeShareHash(window.location.hash), []);

  const [theme, setTheme] = useState(() => {
    const saved = loadStorageJson('theme', 'graphite');
    return THEMES.some((t) => t.id === saved) ? saved : 'graphite';
  });

  const [options, setOptions] = useState(() => {
    const saved = loadStorageJson('options', DEFAULT_FORMAT_OPTIONS);
    return sanitizeFormatOptions({
      ...(typeof saved === 'object' && saved ? saved : {}),
      ...(initialShare ? { dialect: initialShare.dialect } : {}),
    });
  });

  const [rawSql, setRawSql] = useState(() => {
    if (initialShare) return initialShare.sql;
    const savedDraft = loadStorageJson('draft_sql', null);
    return typeof savedDraft === 'string' && savedDraft.length > 0
      ? sanitizeSqlText(savedDraft)
      : SQL_PRESETS[0].sql;
  });
  const [activePresetId, setActivePresetId] = useState(() => {
    if (initialShare) return null;
    const savedDraft = loadStorageJson('draft_sql', null);
    return typeof savedDraft === 'string' && savedDraft.length > 0 ? null : SQL_PRESETS[0].id;
  });
  const [refreshGuard, setRefreshGuard] = useState(() =>
    Boolean(loadStorageJson('refresh_guard', true)),
  );
  const [liveAutoFormat, setLiveAutoFormat] = useState(true);
  const [manualOutput, setManualOutput] = useState('');
  const [isMinifiedOutput, setIsMinifiedOutput] = useState(false);

  const [viewMode, setViewMode] = useState('split'); // 'split' | 'diff' | 'playground' | 'zen'
  const [showInspector, setShowInspector] = useState(true);
  const [inspectorTab, setInspectorTab] = useState('doctor'); // 'doctor' | 'flow' | 'anatomy' | 'export' | 'vault'
  const [xrayTriggerNonce, setXrayTriggerNonce] = useState(0);
  const [coachDismissed, setCoachDismissed] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [generatorOpen, setGeneratorOpen] = useState(false);
  const [planCollapsed, setPlanCollapsed] = useState(false);
  const [guideTab, setGuideTab] = useState(null); // 'guide' | 'dialects' | null
  const [onboardingStep, setOnboardingStep] = useState(() =>
    loadStorageJson('onboarding_seen', false) ? 0 : 1,
  );
  const [mobileBannerDismissed, setMobileBannerDismissed] = useState(false);
  const [jumpRequest, setJumpRequest] = useState(null);
  const [formatPulseKey, setFormatPulseKey] = useState(0);
  const [toasts, setToasts] = useState([]);

  const [historyItems, setHistoryItems] = useState(() => {
    const list = loadStorageJson('history', []);
    return Array.isArray(list) ? list : [];
  });

  const [savedSnippets, setSavedSnippets] = useState(() => {
    const list = loadStorageJson('snippets', []);
    return Array.isArray(list) ? list : [];
  });

  const [panelSizes, setPanelSizes] = useState(() => {
    const saved = loadStorageJson('panelSizes', DEFAULT_PANELS);
    return {
      leftWidth: clampNum(saved?.leftWidth, 190, 380, DEFAULT_PANELS.leftWidth),
      rightWidth: clampNum(saved?.rightWidth, 260, 580, DEFAULT_PANELS.rightWidth),
      splitRatio: clampNum(saved?.splitRatio, 20, 80, DEFAULT_PANELS.splitRatio),
    };
  });
  const [activeResizer, setActiveResizer] = useState(null); // 'left' | 'split' | 'right' | null

  const workbenchRef = useRef(null);
  const splitContainerRef = useRef(null);

  useEffect(() => {
    saveStorageJson('panelSizes', panelSizes);
  }, [panelSizes]);

  const startResize = useCallback(
    (which, e) => {
      e.preventDefault();
      setActiveResizer(which);
      const startX = e.clientX;
      const startSizes = { ...panelSizes };
      const splitRect = splitContainerRef.current?.getBoundingClientRect();
      const workbenchRect = workbenchRef.current?.getBoundingClientRect();

      const onPointerMove = (moveEvt) => {
        const dx = moveEvt.clientX - startX;
        if (which === 'left') {
          const maxLeft = workbenchRect
            ? Math.min(400, workbenchRect.width - (showInspector ? startSizes.rightWidth : 0) - 320)
            : 380;
          setPanelSizes((prev) => ({
            ...prev,
            leftWidth: Math.round(clampNum(startSizes.leftWidth + dx, 180, Math.max(200, maxLeft), DEFAULT_PANELS.leftWidth)),
          }));
        } else if (which === 'right') {
          const maxRight = workbenchRect
            ? Math.min(600, workbenchRect.width - startSizes.leftWidth - 320)
            : 580;
          setPanelSizes((prev) => ({
            ...prev,
            rightWidth: Math.round(clampNum(startSizes.rightWidth - dx, 250, Math.max(260, maxRight), DEFAULT_PANELS.rightWidth)),
          }));
        } else if (which === 'split' && splitRect && splitRect.width > 0) {
          const deltaPct = (dx / splitRect.width) * 100;
          setPanelSizes((prev) => ({
            ...prev,
            splitRatio: Number(clampNum(startSizes.splitRatio + deltaPct, 20, 80, 50).toFixed(1)),
          }));
        }
      };

      const onPointerUp = () => {
        setActiveResizer(null);
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('pointercancel', onPointerUp);
      };

      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('pointercancel', onPointerUp);
    },
    [panelSizes, showInspector],
  );

  const handleResizerKeyDown = useCallback((which, e) => {
    const stepPx = 16;
    const stepPct = 2.5;
    if (e.key === 'Home') {
      e.preventDefault();
      setPanelSizes((prev) => ({
        ...prev,
        ...(which === 'left' ? { leftWidth: DEFAULT_PANELS.leftWidth } : {}),
        ...(which === 'right' ? { rightWidth: DEFAULT_PANELS.rightWidth } : {}),
        ...(which === 'split' ? { splitRatio: DEFAULT_PANELS.splitRatio } : {}),
      }));
      return;
    }
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const dir = e.key === 'ArrowRight' ? 1 : -1;
    setPanelSizes((prev) => {
      if (which === 'left') {
        return { ...prev, leftWidth: clampNum(prev.leftWidth + dir * stepPx, 180, 400, prev.leftWidth) };
      }
      if (which === 'right') {
        return { ...prev, rightWidth: clampNum(prev.rightWidth - dir * stepPx, 250, 600, prev.rightWidth) };
      }
      return { ...prev, splitRatio: Number(clampNum(prev.splitRatio + dir * stepPct, 20, 80, prev.splitRatio).toFixed(1)) };
    });
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    saveStorageJson('theme', theme);
  }, [theme]);

  const notify = useCallback((message, tone = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 2600);
  }, []);

  useEffect(() => {
    saveStorageJson('options', options);
  }, [options]);

  // Auto-save current SQL draft locally so changes are never lost on reload
  useEffect(() => {
    saveStorageJson('draft_sql', rawSql);
  }, [rawSql]);

  useEffect(() => {
    saveStorageJson('refresh_guard', refreshGuard);
  }, [refreshGuard]);

  // Prevent accidental page refresh / tab close when Refresh Guard is active
  useEffect(() => {
    if (!refreshGuard || !rawSql.trim()) return undefined;

    const handleBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };

    const handleRefreshKey = (e) => {
      const isReloadShortcut =
        e.key === 'F5' || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'r');
      if (isReloadShortcut) {
        e.preventDefault();
        notify('Refresh blocked (Refresh Guard ON) — your SQL is auto-saved', 'warning');
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('keydown', handleRefreshKey);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('keydown', handleRefreshKey);
    };
  }, [refreshGuard, rawSql, notify]);

  const liveResult = useMemo(() => formatSql(rawSql, options), [rawSql, options]);

  const formattedSql = useMemo(() => {
    if (isMinifiedOutput) return manualOutput;
    return liveAutoFormat ? liveResult.formatted : manualOutput || liveResult.formatted;
  }, [isMinifiedOutput, manualOutput, liveAutoFormat, liveResult.formatted]);

  const analysis = useMemo(() => {
    const base = analyzeSql(rawSql, options.dialect);
    if (liveResult.formatError) {
      const already = base.diagnostics.some(
        (d) => d.line === liveResult.formatError.line && d.severity === 'error',
      );
      if (!already) {
        return {
          ...base,
          healthScore: Math.max(0, base.healthScore - 24),
          diagnostics: [liveResult.formatError, ...base.diagnostics],
        };
      }
    }
    return base;
  }, [rawSql, options.dialect, liveResult.formatError]);

  const recordHistory = useCallback((sqlText, dialectId) => {
    const trimmed = sqlText.trim();
    if (!trimmed) return;
    setHistoryItems((prev) => {
      if (prev[0]?.sql === trimmed) return prev;
      const next = [
        {
          id: `${Date.now()}`,
          sql: trimmed,
          dialect: dialectId,
          createdAt: Date.now(),
        },
        ...prev.filter((item) => item.sql !== trimmed),
      ].slice(0, 15);
      saveStorageJson('history', next);
      return next;
    });
  }, []);

  const handleFormatNow = useCallback(() => {
    if (!rawSql.trim()) {
      notify('Enter some SQL to format', 'warning');
      return;
    }
    setIsMinifiedOutput(false);
    if (viewMode === 'playground') {
      setViewMode('split');
    }
    const res = formatSql(rawSql, options);
    setManualOutput(res.formatted);
    setFormatPulseKey((k) => k + 1);
    if (res.formatError) {
      setJumpRequest({ line: res.formatError.line || 1, nonce: Date.now() });
      notify(`Syntax error (Ln ${res.formatError.line}): ${res.formatError.message}`, 'error');
      return;
    }
    recordHistory(rawSql, options.dialect);
    notify(`Formatted (${options.layoutMode})`);
  }, [rawSql, options, viewMode, recordHistory, notify]);

  const handleMinifyNow = useCallback(() => {
    if (!rawSql.trim()) {
      notify('Enter some SQL to minify', 'warning');
      return;
    }
    if (viewMode === 'playground') {
      setViewMode('split');
    }
    const min = minifySql(rawSql, options.dialect);
    setManualOutput(min);
    setIsMinifiedOutput(true);
    setFormatPulseKey((k) => k + 1);
    recordHistory(rawSql, options.dialect);
    const pct =
      rawSql.length > 0 ? Math.max(0, Math.round((1 - min.length / rawSql.length) * 100)) : 0;
    notify(`Minified SQL (${pct}% smaller)`);
  }, [rawSql, options.dialect, viewMode, recordHistory, notify]);

  const handleRawChange = useCallback((nextText) => {
    const clean = sanitizeSqlText(nextText);
    setIsMinifiedOutput(false);
    setActivePresetId(null);
    if (!clean.trim()) {
      setManualOutput('');
    }
    setRawSql(clean);
  }, []);

  const updateOption = useCallback((key, value) => {
    setIsMinifiedOutput(false);
    setOptions((prev) => ({ ...prev, [key]: value }));
    setFormatPulseKey((k) => k + 1);
  }, []);

  const openInspectorTab = useCallback((tabId, startXray = false) => {
    setShowInspector(true);
    setInspectorTab(tabId);
    if (startXray) {
      setXrayTriggerNonce((n) => n + 1);
    }
  }, []);

  const handleLoadPreset = useCallback(
    (preset) => {
      setIsMinifiedOutput(false);
      setActivePresetId(preset.id);
      setRawSql(preset.sql);
      setOptions((prev) => ({ ...prev, dialect: preset.dialect }));
      setFormatPulseKey((k) => k + 1);
      recordHistory(preset.sql, preset.dialect);
      if (preset.id === 'security-nightmare') {
        openInspectorTab('doctor');
      } else if (preset.id === 'recursive-org') {
        openInspectorTab('flow', true);
      }
      notify(`Loaded: ${preset.name.replace(' (Try Beautify!)', '')}`);
    },
    [recordHistory, openInspectorTab, notify],
  );

  const handleShareUrl = useCallback(async () => {
    try {
      const hash = encodeShareHash(rawSql, options.dialect);
      window.history.replaceState(null, '', hash);
      const shareUrl = `${SHARE_BASE_URL}${hash}`;
      await navigator.clipboard.writeText(shareUrl);
      notify(`Copied share link: ${SHARE_BASE_URL}#sf=...`);
    } catch (err) {
      notify(err.message || 'Unable to copy share URL', 'error');
    }
  }, [rawSql, options.dialect, notify]);

  const handleDownloadSql = useCallback(() => {
    downloadTextFile(formattedSql || rawSql, `formatted-${options.dialect}.sql`);
    notify('Downloaded .sql file');
  }, [formattedSql, rawSql, options.dialect, notify]);

  const handleSaveSnippet = useCallback(
    (title) => {
      const snippet = {
        id: `${Date.now()}`,
        title,
        sql: formattedSql || rawSql,
        dialect: options.dialect,
        createdAt: Date.now(),
      };
      setSavedSnippets((prev) => {
        const next = [snippet, ...prev].slice(0, 30);
        saveStorageJson('snippets', next);
        return next;
      });
      notify(`Saved "${title}"`);
    },
    [formattedSql, rawSql, options.dialect, notify],
  );

  const handleDeleteSnippet = useCallback((id) => {
    setSavedSnippets((prev) => {
      const next = prev.filter((item) => item.id !== id);
      saveStorageJson('snippets', next);
      return next;
    });
  }, []);

  const handleClearHistory = useCallback(() => {
    setHistoryItems([]);
    saveStorageJson('history', []);
    notify('History cleared');
  }, [notify]);

  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    const onHashChange = () => {
      const decoded = decodeShareHash(window.location.hash);
      if (decoded) {
        setIsMinifiedOutput(false);
        setActivePresetId(null);
        setRawSql(decoded.sql);
        setOptions((prev) => sanitizeFormatOptions({ ...prev, dialect: decoded.dialect }));
        setFormatPulseKey((k) => k + 1);
        notify('Loaded query from shared URL');
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('hashchange', onHashChange);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('hashchange', onHashChange);
    };
  }, [notify]);

  const commands = useMemo(
    () => [
      { id: 'act-format', label: 'Format SQL Now', group: 'Action', action: handleFormatNow },
      { id: 'act-generate', label: 'Generate Optimized SQL Query...', group: 'Action', action: () => setGeneratorOpen(true) },
      { id: 'act-minify', label: 'Minify SQL to Single Line', group: 'Action', action: handleMinifyNow },
      { id: 'act-tour', label: 'Open Welcome Tour (Why Different & How It Works)', group: 'Help', action: () => setOnboardingStep(1) },
      { id: 'act-guide', label: 'Open How It Works & Feature Guide', group: 'Help', action: () => setGuideTab('guide') },
      { id: 'act-dialects', label: 'Open SQL Dialects Matrix', group: 'Help', action: () => setGuideTab('dialects') },
      { id: 'act-share', label: 'Copy Shareable URL', group: 'Action', action: handleShareUrl },
      { id: 'act-download', label: 'Download Formatted .sql', group: 'Action', action: handleDownloadSql },
      { id: 'view-split', label: 'View: Split Editor', group: 'View', action: () => setViewMode('split') },
      { id: 'view-diff', label: 'View: Before / After Diff', group: 'View', action: () => setViewMode('diff') },
      { id: 'view-playground', label: 'View: SQL Playground (sql.js)', group: 'View', action: () => setViewMode('playground') },
      { id: 'view-zen', label: 'View: Zen Output', group: 'View', action: () => setViewMode('zen') },
      { id: 'layout-exp', label: 'Style: Expanded', group: 'Format', action: () => updateOption('layoutMode', 'expanded') },
      { id: 'layout-river', label: 'Style: River Align', group: 'Format', action: () => updateOption('layoutMode', 'river') },
      { id: 'layout-compact', label: 'Style: Compact', group: 'Format', action: () => updateOption('layoutMode', 'compact') },
      ...DIALECTS.map((d) => ({
        id: `dialect-${d.id}`,
        label: `Dialect: ${d.label}`,
        group: 'Dialect',
        action: () => {
          updateOption('dialect', d.id);
          notify(`Dialect: ${d.label}`);
        },
      })),
      ...SQL_PRESETS.map((p) => ({
        id: `preset-${p.id}`,
        label: `Sample: ${p.name}`,
        group: 'Preset',
        action: () => handleLoadPreset(p),
      })),
      ...THEMES.map((t) => ({
        id: `theme-${t.id}`,
        label: `Theme: ${t.label}`,
        group: 'Theme',
        action: () => setTheme(t.id),
      })),
    ],
    [handleFormatNow, handleMinifyNow, handleShareUrl, handleDownloadSql, updateOption, handleLoadPreset, notify],
  );

  const compressionPct = useMemo(() => {
    if (!rawSql.length || !formattedSql.length) return null;
    const diff = formattedSql.length - rawSql.length;
    if (diff === 0) return '0 chars';
    return diff > 0 ? `+${diff} chars` : `${diff} chars`;
  }, [rawSql.length, formattedSql.length]);

  const activeDialectInfo = DIALECT_MAP[options.dialect] || DIALECTS[0];

  const coachSuggestion = useMemo(() => {
    if (analysis.healthScore < 85) {
      return {
        text: `Audit found ${analysis.diagnostics.length} issue(s) (Health ${analysis.healthScore}/100). Click to inspect reasons & fixes.`,
        cta: 'Open Health Audit',
        action: () => openInspectorTab('doctor'),
      };
    }
    if (viewMode === 'diff') {
      return {
        text: 'Drag the vertical slider left/right to compare Raw vs Formatted SQL, or jump to SQL Playground to run it.',
        cta: 'Try SQL Playground',
        action: () => setViewMode('playground'),
      };
    }
    if (viewMode === 'playground') {
      return {
        text: 'Running live SQLite WebAssembly in browser. Edit any query or click "Send To Formatter" to beautify & map it.',
        cta: 'Back to Split Formatter',
        action: () => setViewMode('split'),
      };
    }
    if (formatPulseKey > 0) {
      return {
        text: 'Formatted & Query Plan animated! Next: click X-Ray Map to see interactive React Flow nodes, or Diff Slider.',
        cta: 'Animate X-Ray Map',
        action: () => openInspectorTab('flow', true),
      };
    }
    return {
      text: 'Start by clicking "Generate SQL" to build an optimized query, or click "Format SQL" to animate the Query Plan.',
      cta: 'Generate Optimized SQL',
      action: () => setGeneratorOpen(true),
    };
  }, [analysis.healthScore, analysis.diagnostics.length, viewMode, formatPulseKey, openInspectorTab]);

  return (
    <motion.div
      className="studio-shell"
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: 'easeOut' }}
    >
      {/* SINGLE CLEAN TOP BAR */}
      <header className="studio-header">
        <div className="header-left">
          <div className="brand-mark" aria-hidden="true">
            <Database size={15} />
          </div>
          <div className="brand-name-wrap">
            <span className="brand-name">SQL Formatter</span>
            <span className="brand-credit">Project by Manas Borisagar</span>
          </div>
          <a
            href="https://sql-formatter.pages.dev/"
            target="_blank"
            rel="noopener noreferrer"
            className="live-top-link"
            title="This project is live on https://sql-formatter.pages.dev/"
          >
            <span className="coach-pulse-dot" aria-hidden="true" />
            <span>Live: sql-formatter.pages.dev</span>
          </a>
          <div className="header-status">
            <span className="status-badge">
              <span
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: 999,
                  background: activeDialectInfo.badgeColor,
                }}
              />
              {activeDialectInfo.shortLabel}
            </span>
            <span className="status-badge">
              Health {analysis.healthScore}/100
            </span>
          </div>
        </div>

        <div className="header-actions">
          <button
            type="button"
            className="studio-btn active"
            onClick={() => setGeneratorOpen(true)}
            title="Generate Optimized SQL Query"
          >
            <Wand2 size={13} />
            <span>Generate SQL</span>
          </button>

          <button
            type="button"
            className="studio-btn"
            onClick={() => setOnboardingStep(1)}
            title="Why SQL Formatter is Different & Tour"
          >
            <Sparkles size={13} />
            <span>Why Different</span>
          </button>

          <button
            type="button"
            className="studio-btn"
            onClick={() => setGuideTab('guide')}
            title="Features & How Everything Works"
          >
            <HelpCircle size={13} />
            <span>How It Works</span>
          </button>

          <button
            type="button"
            className="studio-btn"
            onClick={() => setPaletteOpen(true)}
            title="Command Palette (Cmd/Ctrl + K)"
          >
            <Command size={13} />
            <span>Commands</span>
            <span className="kbd-hint">⌘K</span>
          </button>

          <button type="button" className="studio-btn" onClick={handleShareUrl}>
            <Share2 size={13} />
            <span>Share</span>
          </button>

          <button type="button" className="studio-btn" onClick={handleMinifyNow}>
            <Minimize2 size={13} />
            <span>Minify</span>
          </button>

          <button type="button" className="studio-btn primary" onClick={handleFormatNow}>
            <Sparkles size={13} />
            <span>Format SQL</span>
          </button>

          <button
            type="button"
            className={`studio-btn ${showInspector ? 'active' : ''}`}
            onClick={() => setShowInspector((v) => !v)}
          >
            {showInspector ? <PanelRightClose size={13} /> : <PanelRightOpen size={13} />}
            <span>Inspector</span>
          </button>
        </div>
      </header>

      {/* MOBILE RECOMMENDATION BANNER (VISIBLE ONLY ON SCREENS <= 960px) */}
      {!mobileBannerDismissed && (
        <div className="mobile-banner" role="note">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Monitor size={16} style={{ color: 'var(--accent)', flexShrink: 0 }} />
            <span>
              For the best experience with side-by-side editing, resizable partitions, and the full Query Map, please use this on a <strong>laptop, desktop, or bigger screen</strong>.
            </span>
          </div>
          <button
            type="button"
            className="mini-btn"
            onClick={() => setMobileBannerDismissed(true)}
            aria-label="Dismiss desktop recommendation"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* 3-COLUMN WORKBENCH: LEFT CONTROLS + CENTER EDITORS + RIGHT INSPECTOR */}
      <main
        ref={workbenchRef}
        className={`workbench-body ${activeResizer ? 'is-resizing' : ''}`}
      >
        <aside
          className="left-sidebar"
          style={{ width: `${panelSizes.leftWidth}px` }}
          aria-label="Workspace Controls and Rules"
        >
          {/* 1. Dialect */}
          <div className="sidebar-section">
            <div className="sidebar-heading">
              <span>SQL Dialect</span>
              <button
                type="button"
                className="mini-btn"
                style={{ padding: '2px 5px', fontSize: '0.67rem' }}
                onClick={() => setGuideTab('dialects')}
              >
                <BookOpen size={11} />
                <span>Dialects</span>
              </button>
            </div>
            <select
              className="sidebar-select"
              value={options.dialect}
              onChange={(e) => updateOption('dialect', e.target.value)}
              aria-label="SQL Dialect"
            >
              {DIALECTS.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </select>
          </div>

          {/* 2. Workspace View */}
          <div className="sidebar-section">
            <div className="sidebar-heading">Workspace View</div>
            <div className="nav-list" role="group" aria-label="Workspace View">
              <button
                type="button"
                className={`nav-item ${viewMode === 'split' ? 'active' : ''}`}
                onClick={() => setViewMode('split')}
              >
                <span className="nav-item-left">
                  <Columns2 size={14} />
                  <span>Split Editor</span>
                </span>
              </button>
              <button
                type="button"
                className={`nav-item ${viewMode === 'diff' ? 'active' : ''}`}
                onClick={() => setViewMode('diff')}
              >
                <span className="nav-item-left">
                  <GitCompare size={14} />
                  <span>Diff Compare</span>
                </span>
              </button>
              <button
                type="button"
                className={`nav-item ${viewMode === 'playground' ? 'active' : ''}`}
                onClick={() => setViewMode('playground')}
              >
                <span className="nav-item-left">
                  <Play size={14} />
                  <span>SQL Playground</span>
                </span>
                <span className="sample-tag">WASM</span>
              </button>
              <button
                type="button"
                className={`nav-item ${viewMode === 'zen' ? 'active' : ''}`}
                onClick={() => setViewMode('zen')}
              >
                <span className="nav-item-left">
                  <Maximize2 size={14} />
                  <span>Zen Output</span>
                </span>
              </button>
            </div>
          </div>

          {/* 3. Sample Queries */}
          <div className="sidebar-section">
            <div className="sidebar-heading">Sample Queries</div>
            <div className="nav-list">
              {SQL_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`nav-item ${activePresetId === p.id ? 'active' : ''}`}
                  onClick={() => handleLoadPreset(p)}
                  title={p.description}
                >
                  <span className="nav-item-left">
                    <FileCode2 size={13} style={{ flexShrink: 0 }} />
                    <span className="nav-item-label">
                      {p.name.replace(' (Try Beautify!)', '')}
                    </span>
                  </span>
                  <span className="sample-tag">{p.tag.split(' ')[0]}</span>
                </button>
              ))}
            </div>
          </div>

          {/* 4. Formatting Rules */}
          <div className="sidebar-section">
            <div className="sidebar-heading">Formatting Rules</div>

            <div className="rule-row">
              <span className="rule-label">Layout Style</span>
              <div className="segmented-group">
                {[
                  { id: 'expanded', label: 'Expanded' },
                  { id: 'river', label: 'River' },
                  { id: 'compact', label: 'Compact' },
                ].map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`seg-btn ${options.layoutMode === item.id ? 'active' : ''}`}
                    onClick={() => updateOption('layoutMode', item.id)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="rule-row">
              <span className="rule-label">Keyword Case</span>
              <div className="segmented-group">
                {[
                  { id: 'upper', label: 'UPPER' },
                  { id: 'lower', label: 'lower' },
                  { id: 'capitalize', label: 'Title' },
                  { id: 'preserve', label: 'Keep' },
                ].map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`seg-btn ${options.keywordCase === item.id ? 'active' : ''}`}
                    onClick={() => updateOption('keywordCase', item.id)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="rule-row">
              <span className="rule-label">Indentation</span>
              <div className="segmented-group">
                {[
                  { id: '2spaces', label: '2 spaces' },
                  { id: '4spaces', label: '4 spaces' },
                  { id: 'tab', label: 'Tab' },
                ].map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`seg-btn ${options.indentStyle === item.id ? 'active' : ''}`}
                    onClick={() => updateOption('indentStyle', item.id)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="rule-row">
              <span className="rule-label">Commas</span>
              <div className="segmented-group">
                {[
                  { id: 'trailing', label: 'Trailing (,)' },
                  { id: 'leading', label: 'Leading (, x)' },
                ].map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`seg-btn ${options.commaStyle === item.id ? 'active' : ''}`}
                    onClick={() => updateOption('commaStyle', item.id)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="rule-row">
              <span className="rule-label">AND / OR Placement</span>
              <div className="segmented-group">
                {[
                  { id: 'before', label: 'Before line' },
                  { id: 'after', label: 'After line' },
                ].map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`seg-btn ${options.logicalOperatorNewline === item.id ? 'active' : ''}`}
                    onClick={() => updateOption('logicalOperatorNewline', item.id)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="toggle-grid">
              <button
                type="button"
                className={`toggle-pill ${options.parenthesisSpacing ? 'on' : ''}`}
                onClick={() => updateOption('parenthesisSpacing', !options.parenthesisSpacing)}
              >
                ( Spaces )
              </button>
              <button
                type="button"
                className={`toggle-pill ${options.stripComments ? 'on' : ''}`}
                onClick={() => updateOption('stripComments', !options.stripComments)}
              >
                No Comments
              </button>
              <button
                type="button"
                style={{ gridColumn: '1 / -1' }}
                className={`toggle-pill ${liveAutoFormat ? 'on' : ''}`}
                onClick={() => {
                  setIsMinifiedOutput(false);
                  if (liveAutoFormat) {
                    setManualOutput(liveResult.formatted);
                  }
                  setLiveAutoFormat((v) => !v);
                }}
              >
                <Zap size={12} />
                <span>{liveAutoFormat ? 'Live Auto-Format: ON' : 'Manual Format Mode'}</span>
              </button>
              <button
                type="button"
                style={{ gridColumn: '1 / -1' }}
                className={`toggle-pill ${refreshGuard ? 'on' : ''}`}
                onClick={() => {
                  const next = !refreshGuard;
                  setRefreshGuard(next);
                  notify(next ? 'Refresh Guard ON (unsaved work protected)' : 'Refresh Guard OFF');
                }}
                title="Prevents accidental page refresh and auto-saves your SQL draft"
              >
                <ShieldCheck size={12} />
                <span>{refreshGuard ? 'Refresh Guard: ON' : 'Refresh Guard: OFF'}</span>
              </button>
            </div>
          </div>

          {/* 5. Theme */}
          <div className="sidebar-section" style={{ marginTop: 'auto' }}>
            <div className="sidebar-heading">Theme</div>
            <div className="segmented-group" role="group" aria-label="Theme">
              {THEMES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className={`seg-btn ${theme === t.id ? 'active' : ''}`}
                  onClick={() => setTheme(t.id)}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>
        </aside>

        <div
          role="separator"
          tabIndex={0}
          aria-orientation="vertical"
          aria-label="Resize left sidebar"
          aria-valuenow={panelSizes.leftWidth}
          aria-valuemin={180}
          aria-valuemax={400}
          className={`resize-handle ${activeResizer === 'left' ? 'active' : ''}`}
          title="Drag to resize · Double-click to reset"
          onPointerDown={(e) => startResize('left', e)}
          onDoubleClick={() =>
            setPanelSizes((prev) => ({ ...prev, leftWidth: DEFAULT_PANELS.leftWidth }))
          }
          onKeyDown={(e) => handleResizerKeyDown('left', e)}
        />

        <div className="editors-stage">
          {!coachDismissed && (
            <div className="coach-bar">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                <span className="coach-pulse-dot" aria-hidden="true" />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {coachSuggestion.text}
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                <button
                  type="button"
                  className="mini-btn active"
                  onClick={coachSuggestion.action}
                >
                  <span>{coachSuggestion.cta}</span>
                  <ArrowRight size={11} />
                </button>
                <button
                  type="button"
                  className="mini-btn"
                  onClick={() => setCoachDismissed(true)}
                  aria-label="Hide guidance tip"
                >
                  <X size={12} />
                </button>
              </div>
            </div>
          )}

          <AnimatePresence mode="wait">
            <motion.div
              key={viewMode}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: 'easeOut' }}
              style={{ flex: '1 1 0', minHeight: 0, display: 'flex', flexDirection: 'column', gap: 10 }}
            >
              {viewMode === 'diff' ? (
                <DiffViewer rawSql={rawSql} formattedSql={formattedSql} dialect={options.dialect} />
              ) : viewMode === 'playground' ? (
                <SqlPlayground
                  externalSql={formattedSql || rawSql}
                  onUseQueryInFormatter={(q) => {
                    setRawSql(sanitizeSqlText(q));
                    updateOption('dialect', 'sqlite');
                    setViewMode('split');
                    openInspectorTab('doctor');
                    notify('Loaded Playground query into Formatter');
                  }}
                  onNotify={notify}
                />
              ) : (
                <div
                  ref={splitContainerRef}
                  className={`split-panes ${viewMode === 'zen' ? 'single-pane' : ''}`}
                >
                  {viewMode !== 'zen' && (
                    <>
                      <div
                        className="pane-slot"
                        style={{ flex: `0 0 calc(${panelSizes.splitRatio}% - 5px)` }}
                      >
                        <SqlCodeEditor
                          mode="input"
                          title="Raw SQL Input"
                          value={rawSql}
                          onChange={handleRawChange}
                          dialect={options.dialect}
                          diagnostics={analysis.diagnostics}
                          jumpToLineRequest={jumpRequest}
                          onFormatShortcut={handleFormatNow}
                          onMinifyShortcut={handleMinifyNow}
                          onNotify={notify}
                          statsLabel={`${analysis.metrics.tokens} tokens`}
                        />
                      </div>

                      <div
                        role="separator"
                        tabIndex={0}
                        aria-orientation="vertical"
                        aria-label="Resize input and output panes"
                        aria-valuenow={Math.round(panelSizes.splitRatio)}
                        aria-valuemin={20}
                        aria-valuemax={80}
                        className={`resize-handle pane-handle ${activeResizer === 'split' ? 'active' : ''}`}
                        title="Drag to resize split · Double-click for 50/50"
                        onPointerDown={(e) => startResize('split', e)}
                        onDoubleClick={() =>
                          setPanelSizes((prev) => ({ ...prev, splitRatio: DEFAULT_PANELS.splitRatio }))
                        }
                        onKeyDown={(e) => handleResizerKeyDown('split', e)}
                      />
                    </>
                  )}

                  <div className="pane-slot" style={{ flex: '1 1 0' }}>
                    <SqlCodeEditor
                      mode="output"
                      title={isMinifiedOutput ? 'Minified SQL' : `Formatted SQL (${options.layoutMode})`}
                      value={formattedSql}
                      dialect={options.dialect}
                      formatPulseKey={formatPulseKey}
                      onMinifyShortcut={handleMinifyNow}
                      onApplyOutputToInput={() => {
                        setRawSql(formattedSql);
                        setIsMinifiedOutput(false);
                        notify('Moved formatted SQL to input');
                      }}
                      onDownload={handleDownloadSql}
                      onNotify={notify}
                      statsLabel={compressionPct}
                    />
                  </div>
                </div>
              )}

              {(viewMode === 'split' || viewMode === 'zen') && (
                <AnimatedQueryPlan
                  anatomy={analysis.anatomy}
                  pulseKey={formatPulseKey}
                  collapsed={planCollapsed}
                  onToggleCollapse={() => setPlanCollapsed((c) => !c)}
                  onSelectStage={() => openInspectorTab('flow', true)}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </div>

        {showInspector && (
          <>
            <div
              role="separator"
              tabIndex={0}
              aria-orientation="vertical"
              aria-label="Resize right inspector panel"
              aria-valuenow={panelSizes.rightWidth}
              aria-valuemin={250}
              aria-valuemax={600}
              className={`resize-handle ${activeResizer === 'right' ? 'active' : ''}`}
              title="Drag to resize · Double-click to reset"
              onPointerDown={(e) => startResize('right', e)}
              onDoubleClick={() =>
                setPanelSizes((prev) => ({ ...prev, rightWidth: DEFAULT_PANELS.rightWidth }))
              }
              onKeyDown={(e) => handleResizerKeyDown('right', e)}
            />

            <QueryInspectorPanel
              width={panelSizes.rightWidth}
              activeTab={inspectorTab}
              onTabChange={setInspectorTab}
              xrayTriggerNonce={xrayTriggerNonce}
              analysis={analysis}
              formattedSql={formattedSql}
              dialect={options.dialect}
              onJumpToLine={(line) => {
                if (viewMode === 'zen' || viewMode === 'diff' || viewMode === 'playground') {
                  setViewMode('split');
                }
                setJumpRequest({ line, nonce: Date.now() });
              }}
              onApplyAutoFix={(diag) => {
                if (diag.autoFixType === 'APPEND_SEMICOLON') {
                  setRawSql((prev) => `${prev.trimEnd()};`);
                  notify('Applied quick fix: appended ";"');
                }
              }}
              historyItems={historyItems}
              savedSnippets={savedSnippets}
              onLoadSnippet={(item) => {
                setIsMinifiedOutput(false);
                setActivePresetId(null);
                setRawSql(item.sql);
                if (item.dialect) updateOption('dialect', item.dialect);
                notify('Loaded query from Saved');
              }}
              onSaveCurrentSnippet={handleSaveSnippet}
              onDeleteSavedSnippet={handleDeleteSnippet}
              onClearHistory={handleClearHistory}
              onNotify={notify}
            />
          </>
        )}
      </main>

      {paletteOpen && (
        <CommandPalette
          isOpen={paletteOpen}
          onClose={() => setPaletteOpen(false)}
          commands={commands}
        />
      )}

      {generatorOpen && (
        <QueryGeneratorModal
          isOpen
          onClose={() => setGeneratorOpen(false)}
          activeDialect={options.dialect}
          formatOptions={options}
          onInsertSql={(sqlText, targetDialect) => {
            setIsMinifiedOutput(false);
            setActivePresetId(null);
            setOptions((prev) => ({ ...prev, dialect: targetDialect }));
            setRawSql(sqlText);
            setManualOutput(sqlText);
            setPlanCollapsed(false);
            setViewMode('split');
            setFormatPulseKey((k) => k + 1);
            recordHistory(sqlText, targetDialect);
            notify(`Generated optimized ${targetDialect} query`);
          }}
        />
      )}

      {guideTab && (
        <DialectCheatSheetModal
          isOpen
          onClose={() => setGuideTab(null)}
          activeDialect={options.dialect}
          initialTab={guideTab}
        />
      )}

      {onboardingStep > 0 && (
        <OnboardingModals
          step={onboardingStep}
          onNext={() => setOnboardingStep(2)}
          onBack={() => setOnboardingStep(1)}
          onClose={() => {
            saveStorageJson('onboarding_seen', true);
            setOnboardingStep(0);
          }}
        />
      )}

      <div className="toast-stack" aria-live="polite" aria-atomic="true">
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, y: 10, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.96 }}
              transition={{ duration: 0.16 }}
              className="toast-pill"
              style={{
                borderColor:
                  t.tone === 'error'
                    ? 'var(--err)'
                    : t.tone === 'warning'
                      ? 'var(--warn)'
                      : 'var(--border-strong)',
              }}
            >
              <span>{t.message}</span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}
