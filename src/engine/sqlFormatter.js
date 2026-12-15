import { format as libFormat } from 'sql-formatter';
import { TOKEN_TYPES, tokenizeSql } from './sqlTokenizer.js';

export const DEFAULT_FORMAT_OPTIONS = {
  dialect: 'postgresql',
  layoutMode: 'expanded', // 'expanded' | 'river' | 'compact'
  keywordCase: 'upper', // 'upper' | 'lower' | 'capitalize' | 'preserve'
  functionCase: 'upper', // 'upper' | 'lower' | 'preserve'
  identifierCase: 'preserve', // 'preserve' | 'lower' | 'upper'
  indentStyle: '2spaces', // '2spaces' | '4spaces' | 'tab'
  commaStyle: 'trailing', // 'trailing' | 'leading'
  logicalOperatorNewline: 'before', // 'before' | 'after'
  parenthesisSpacing: false,
  denseOperators: false,
  stripComments: false,
  lineWidth: 80,
  statementSpacing: 2,
};

const LIB_DIALECT_MAP = {
  postgresql: 'postgresql',
  mysql: 'mysql',
  tsql: 'transactsql',
  sqlite: 'sqlite',
  bigquery: 'bigquery',
  snowflake: 'snowflake',
  oracle: 'plsql',
  redshift: 'redshift',
  duckdb: 'duckdb',
  spark: 'spark',
  db2: 'db2',
  sql: 'sql',
};

const VALID_KEYWORD_CASES = new Set(['upper', 'lower', 'capitalize', 'preserve']);
const VALID_LAYOUTS = new Set(['expanded', 'river', 'compact']);
const VALID_INDENTS = new Set(['2spaces', '4spaces', 'tab']);
const VALID_COMMAS = new Set(['trailing', 'leading']);
const VALID_LOGICAL = new Set(['before', 'after']);

export function sanitizeFormatOptions(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    ...DEFAULT_FORMAT_OPTIONS,
    dialect: LIB_DIALECT_MAP[src.dialect] ? src.dialect : DEFAULT_FORMAT_OPTIONS.dialect,
    layoutMode: VALID_LAYOUTS.has(src.layoutMode) ? src.layoutMode : DEFAULT_FORMAT_OPTIONS.layoutMode,
    keywordCase: VALID_KEYWORD_CASES.has(src.keywordCase) ? src.keywordCase : DEFAULT_FORMAT_OPTIONS.keywordCase,
    indentStyle: VALID_INDENTS.has(src.indentStyle) ? src.indentStyle : DEFAULT_FORMAT_OPTIONS.indentStyle,
    commaStyle: VALID_COMMAS.has(src.commaStyle) ? src.commaStyle : DEFAULT_FORMAT_OPTIONS.commaStyle,
    logicalOperatorNewline: VALID_LOGICAL.has(src.logicalOperatorNewline)
      ? src.logicalOperatorNewline
      : DEFAULT_FORMAT_OPTIONS.logicalOperatorNewline,
    parenthesisSpacing: Boolean(src.parenthesisSpacing),
    stripComments: Boolean(src.stripComments),
  };
}

function stripCommentsFromSql(sql, dialect) {
  const { tokens } = tokenizeSql(sql, dialect);
  return tokens
    .filter(
      (t) =>
        t.type !== TOKEN_TYPES.LINE_COMMENT && t.type !== TOKEN_TYPES.BLOCK_COMMENT,
    )
    .map((t) => t.value)
    .join('');
}

/**
 * Token-safe trailing-to-leading comma conversion:
 * Only moves actual SQL COMMA tokens that sit at the end of a line,
 * never touching commas inside string literals or comments.
 */
function convertTrailingToLeadingCommas(formatted, dialect) {
  const { tokens } = tokenizeSql(formatted, dialect);
  const out = [];

  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i];
    const next = tokens[i + 1];
    const afterNext = tokens[i + 2];

    if (
      tok.type === TOKEN_TYPES.COMMA &&
      next &&
      next.type === TOKEN_TYPES.WHITESPACE &&
      next.value.includes('\n')
    ) {
      // Split whitespace around newline: keep indentation on the next line, move ", " after indent
      const nlIdx = next.value.lastIndexOf('\n');
      const trailingSpace = next.value.slice(0, nlIdx + 1);
      const nextLineIndent = next.value.slice(nlIdx + 1);
      // Avoid moving comma if the next token is a closing paren or EOF
      if (afterNext && afterNext.type !== TOKEN_TYPES.CLOSE_PAREN) {
        out.push(trailingSpace);
        out.push(nextLineIndent);
        out.push(', ');
        i += 1; // consumed next whitespace token
        continue;
      }
    }

    out.push(tok.value);
  }

  return out.join('');
}

function applyTitleCaseKeywords(formatted, dialect) {
  const { tokens } = tokenizeSql(formatted, dialect);
  return tokens
    .map((t) => {
      if (
        t.type === TOKEN_TYPES.KEYWORD ||
        t.type === TOKEN_TYPES.BOOLEAN ||
        t.type === TOKEN_TYPES.DATA_TYPE
      ) {
        return t.value.charAt(0).toUpperCase() + t.value.slice(1).toLowerCase();
      }
      return t.value;
    })
    .join('');
}

function applyParenthesisSpacing(formatted, dialect) {
  const { tokens } = tokenizeSql(formatted, dialect);
  let out = '';
  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i];
    const prev = tokens[i - 1];
    const next = tokens[i + 1];
    if (tok.type === TOKEN_TYPES.OPEN_PAREN) {
      out += '(';
      if (next && next.type !== TOKEN_TYPES.WHITESPACE && next.type !== TOKEN_TYPES.CLOSE_PAREN) {
        out += ' ';
      }
    } else if (tok.type === TOKEN_TYPES.CLOSE_PAREN) {
      if (prev && prev.type !== TOKEN_TYPES.WHITESPACE && prev.type !== TOKEN_TYPES.OPEN_PAREN) {
        out += ' ';
      }
      out += ')';
    } else {
      out += tok.value;
    }
  }
  return out;
}

const COMPACT_BREAK_CLAUSE_RE =
  /^(?:SELECT|WITH|FROM|WHERE|GROUP BY|HAVING|ORDER BY|LIMIT|OFFSET|FETCH|QUALIFY|WINDOW|JOIN|LEFT|RIGHT|INNER|FULL|CROSS|OUTER|UNION|INTERSECT|EXCEPT|VALUES|SET|INSERT|UPDATE|DELETE|CREATE|ALTER|DROP|ON CONFLICT|DO UPDATE|DO NOTHING|RETURNING)\b/i;

/**
 * Safely compact formatted SQL without merging lines onto a `--` / `#` line comment.
 */
function compactFormattedSql(formatted, dialect) {
  const { tokens } = tokenizeSql(formatted, dialect);
  const lines = [];
  let current = '';
  let endsWithLineComment = false;

  const pushCurrent = (hasLineComment) => {
    lines.push({ text: current, endsWithLineComment: hasLineComment });
    current = '';
    endsWithLineComment = false;
  };

  for (const tok of tokens) {
    if (tok.type === TOKEN_TYPES.LINE_COMMENT) {
      current += tok.value;
      endsWithLineComment = true;
    } else if (tok.type === TOKEN_TYPES.WHITESPACE && tok.value.includes('\n')) {
      const parts = tok.value.split('\n');
      current += parts[0];
      pushCurrent(endsWithLineComment);
      for (let p = 1; p < parts.length - 1; p += 1) {
        current = parts[p];
        pushCurrent(false);
      }
      current = parts[parts.length - 1];
    } else {
      current += tok.value;
    }
  }
  if (current.length > 0) {
    pushCurrent(endsWithLineComment);
  }

  let out = '';
  for (let i = 0; i < lines.length; i += 1) {
    const lineObj = lines[i];
    const trimmed = lineObj.text.trim();
    if (i === 0) {
      out = lineObj.text.replace(/[ \t]+$/g, '');
      continue;
    }
    const prev = lines[i - 1];
    const shouldBreak =
      prev.endsWithLineComment ||
      !trimmed ||
      !prev.text.trim() ||
      COMPACT_BREAK_CLAUSE_RE.test(trimmed) ||
      trimmed.startsWith('--') ||
      trimmed.startsWith('/*');

    if (shouldBreak) {
      out += '\n' + lineObj.text.replace(/[ \t]+$/g, '');
    } else {
      out += ' ' + trimmed;
    }
  }
  return out;
}

function extractErrorLocation(errMsg) {
  const match = String(errMsg).match(/line\s+(\d+)\s+column\s+(\d+)/i);
  if (match) {
    return { line: Number(match[1]), col: Number(match[2]) };
  }
  return { line: 1, col: 1 };
}

/**
 * Format SQL using the official `sql-formatter` npm library,
 * with dialect mapping, River (tabularRight), Compact, Leading Commas, and Title-case support.
 */
export function formatSql(input, userOptions = {}) {
  const opts = sanitizeFormatOptions({ ...DEFAULT_FORMAT_OPTIONS, ...userOptions });
  const sourceInput = opts.stripComments
    ? stripCommentsFromSql(input || '', opts.dialect)
    : input || '';

  const { tokens: rawTokens, issues, truncated } = tokenizeSql(sourceInput, opts.dialect);
  if (!sourceInput.trim()) {
    return { formatted: '', tokens: rawTokens, issues, truncated, formatError: null };
  }

  const language = LIB_DIALECT_MAP[opts.dialect] || 'sql';
  const tabWidth = opts.indentStyle === '4spaces' ? 4 : 2;
  const useTabs = opts.indentStyle === 'tab';
  const indentStyle = opts.layoutMode === 'river' ? 'tabularRight' : 'standard';
  const libKeywordCase =
    opts.keywordCase === 'capitalize' ? 'upper' : opts.keywordCase;

  try {
    let formatted = libFormat(sourceInput, {
      language,
      tabWidth,
      useTabs,
      keywordCase: libKeywordCase,
      functionCase: opts.functionCase,
      identifierCase: opts.identifierCase,
      indentStyle,
      logicalOperatorNewline: opts.logicalOperatorNewline,
      expressionWidth: opts.layoutMode === 'compact' ? 90 : 50,
      denseOperators: opts.denseOperators,
      linesBetweenQueries: opts.statementSpacing > 1 ? 2 : 1,
    });

    if (opts.keywordCase === 'capitalize') {
      formatted = applyTitleCaseKeywords(formatted, opts.dialect);
    }
    if (opts.layoutMode === 'compact') {
      formatted = compactFormattedSql(formatted, opts.dialect);
    }
    if (opts.commaStyle === 'leading' && opts.layoutMode !== 'compact') {
      formatted = convertTrailingToLeadingCommas(formatted, opts.dialect);
    }
    if (opts.parenthesisSpacing) {
      formatted = applyParenthesisSpacing(formatted, opts.dialect);
    }

    return {
      formatted,
      tokens: rawTokens,
      issues,
      truncated,
      formatError: null,
    };
  } catch (err) {
    const loc = extractErrorLocation(err?.message);
    const parseIssue = {
      severity: 'error',
      category: 'syntax',
      code: 'SQL_FORMAT_PARSE_ERROR',
      message: err?.message || 'SQL syntax error during formatting.',
      fix: 'Check for unclosed quotes, parentheses, or unsupported dialect tokens near this location.',
      line: loc.line,
      col: loc.col,
    };
    return {
      formatted: sourceInput,
      tokens: rawTokens,
      issues: [...issues, parseIssue],
      truncated,
      formatError: parseIssue,
    };
  }
}

function isWordLike(tok) {
  return (
    tok.type === TOKEN_TYPES.KEYWORD ||
    tok.type === TOKEN_TYPES.FUNCTION ||
    tok.type === TOKEN_TYPES.DATA_TYPE ||
    tok.type === TOKEN_TYPES.BOOLEAN ||
    tok.type === TOKEN_TYPES.IDENTIFIER ||
    tok.type === TOKEN_TYPES.QUOTED_IDENT ||
    tok.type === TOKEN_TYPES.NUMBER ||
    tok.type === TOKEN_TYPES.PARAMETER
  );
}

/**
 * Minify SQL safely into a compact single-line string (strips comments, collapses whitespace).
 */
export function minifySql(input, dialect = 'postgresql') {
  const { tokens: rawTokens } = tokenizeSql(input, dialect);
  const nonComment = rawTokens.filter(
    (t) =>
      t.type !== TOKEN_TYPES.WHITESPACE &&
      t.type !== TOKEN_TYPES.LINE_COMMENT &&
      t.type !== TOKEN_TYPES.BLOCK_COMMENT,
  );

  if (nonComment.length === 0) return '';

  let out = '';
  let prev = null;
  for (const tok of nonComment) {
    if (prev) {
      const bothWords = isWordLike(prev) && isWordLike(tok);
      const needsSpace =
        bothWords ||
        (prev.type === TOKEN_TYPES.CLOSE_PAREN && isWordLike(tok)) ||
        (isWordLike(prev) &&
          tok.type === TOKEN_TYPES.OPEN_PAREN &&
          prev.type === TOKEN_TYPES.KEYWORD &&
          prev.upper !== 'COUNT' &&
          prev.upper !== 'CAST');
      if (needsSpace) out += ' ';
    }
    out += tok.value;
    prev = tok;
  }
  return out;
}
