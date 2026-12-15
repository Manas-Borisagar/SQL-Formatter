import {
  DIALECT_MAP,
  SQL_BOOLEANS_AND_NULL,
  SQL_DATA_TYPES,
  SQL_FUNCTIONS,
  getKeywordSet,
} from './sqlKeywords.js';

export const MAX_INPUT_CHARS = 500_000;

export const TOKEN_TYPES = {
  WHITESPACE: 'whitespace',
  LINE_COMMENT: 'line_comment',
  BLOCK_COMMENT: 'block_comment',
  STRING: 'string',
  QUOTED_IDENT: 'quoted_ident',
  DOLLAR_STRING: 'dollar_string',
  NUMBER: 'number',
  PARAMETER: 'parameter',
  KEYWORD: 'keyword',
  FUNCTION: 'function',
  DATA_TYPE: 'data_type',
  BOOLEAN: 'boolean',
  IDENTIFIER: 'identifier',
  OPERATOR: 'operator',
  OPEN_PAREN: 'open_paren',
  CLOSE_PAREN: 'close_paren',
  COMMA: 'comma',
  SEMICOLON: 'semicolon',
  DOT: 'dot',
  UNKNOWN: 'unknown',
};

const MULTI_CHAR_OPERATORS = [
  '->>',
  '#>>',
  '<<=',
  '>>=',
  '<=>',
  '!==',
  '===',
  '->',
  '#>',
  '::',
  '<>',
  '!=',
  '<=',
  '>=',
  '||',
  '&&',
  '@>',
  '<@',
  '?|',
  '?&',
  ':=',
  '+=',
  '-=',
  '*=',
  '/=',
  '%=',
  '<<',
  '>>',
  '**',
  '~*',
  '!~*',
  '!~',
];

const SINGLE_CHAR_OPERATORS = new Set([
  '=', '<', '>', '+', '-', '*', '/', '%', '^', '&', '|', '~', '!', '@', '?', ':',
]);

function isIdentStart(ch) {
  return (
    (ch >= 'a' && ch <= 'z') ||
    (ch >= 'A' && ch <= 'Z') ||
    ch === '_'
  );
}

function isIdentPart(ch) {
  return isIdentStart(ch) || (ch >= '0' && ch <= '9') || ch === '$';
}

function isDigit(ch) {
  return ch >= '0' && ch <= '9';
}

function isHexDigit(ch) {
  return (
    (ch >= '0' && ch <= '9') ||
    (ch >= 'a' && ch <= 'f') ||
    (ch >= 'A' && ch <= 'F')
  );
}

/**
 * Deterministic SQL Lexer with exact line/column tracking and unclosed-construct metadata.
 * Guarded against oversized inputs for UI responsiveness and Zero-Trust stability.
 */
export function tokenizeSql(input, dialect = 'postgresql') {
  if (typeof input !== 'string') {
    return { tokens: [], issues: [], truncated: false };
  }

  let source = input;
  let truncated = false;
  if (source.length > MAX_INPUT_CHARS) {
    source = source.slice(0, MAX_INPUT_CHARS);
    truncated = true;
  }

  const dialectCfg = DIALECT_MAP[dialect] || DIALECT_MAP.postgresql;
  const keywords = getKeywordSet(dialect);
  const tokens = [];
  const issues = [];

  let i = 0;
  let line = 1;
  let col = 1;
  const len = source.length;

  const advance = (count = 1) => {
    for (let step = 0; step < count && i < len; step += 1) {
      if (source[i] === '\n') {
        line += 1;
        col = 1;
      } else {
        col += 1;
      }
      i += 1;
    }
  };

  while (i < len) {
    const startIdx = i;
    const startLine = line;
    const startCol = col;
    const ch = source[i];
    const next = i + 1 < len ? source[i + 1] : '';

    // 1. Whitespace (spaces, tabs, newlines)
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
      while (
        i < len &&
        (source[i] === ' ' || source[i] === '\t' || source[i] === '\r' || source[i] === '\n')
      ) {
        advance(1);
      }
      tokens.push({
        type: TOKEN_TYPES.WHITESPACE,
        value: source.slice(startIdx, i),
        line: startLine,
        col: startCol,
        start: startIdx,
        end: i,
      });
      continue;
    }

    // 2. Single-line comments: -- or # (dialect-aware)
    if ((ch === '-' && next === '-') || (ch === '#' && dialectCfg.supportsHashComments)) {
      while (i < len && source[i] !== '\n') {
        advance(1);
      }
      tokens.push({
        type: TOKEN_TYPES.LINE_COMMENT,
        value: source.slice(startIdx, i),
        line: startLine,
        col: startCol,
        start: startIdx,
        end: i,
      });
      continue;
    }

    // 3. Multi-line block comments: /* ... */ (supports nesting for PG/TSQL/Snowflake)
    if (ch === '/' && next === '*') {
      advance(2);
      let depth = 1;
      while (i < len && depth > 0) {
        if (dialectCfg.supportsNestedBlockComments && source[i] === '/' && source[i + 1] === '*') {
          depth += 1;
          advance(2);
        } else if (source[i] === '*' && source[i + 1] === '/') {
          depth -= 1;
          advance(2);
        } else {
          advance(1);
        }
      }
      if (depth > 0) {
        issues.push({
          severity: 'error',
          category: 'syntax',
          code: 'UNCLOSED_COMMENT',
          message: 'Unclosed block comment (missing closing */).',
          line: startLine,
          col: startCol,
        });
      }
      tokens.push({
        type: TOKEN_TYPES.BLOCK_COMMENT,
        value: source.slice(startIdx, i),
        line: startLine,
        col: startCol,
        start: startIdx,
        end: i,
      });
      continue;
    }

    // 4. PostgreSQL / Snowflake dollar-quoted strings: $$...$$ or $tag$...$tag$
    if (ch === '$' && dialectCfg.supportsDollarQuotes) {
      const rest = source.slice(i);
      const tagMatch = rest.match(/^\$([A-Za-z_][A-Za-z0-9_]*)?\$/);
      if (tagMatch) {
        const tag = tagMatch[0];
        advance(tag.length);
        const closeIdx = source.indexOf(tag, i);
        if (closeIdx === -1) {
          advance(len - i);
          issues.push({
            severity: 'error',
            category: 'syntax',
            code: 'UNCLOSED_DOLLAR_STRING',
            message: `Unclosed dollar-quoted string (${tag}).`,
            line: startLine,
            col: startCol,
          });
        } else {
          advance(closeIdx - i + tag.length);
        }
        tokens.push({
          type: TOKEN_TYPES.DOLLAR_STRING,
          value: source.slice(startIdx, i),
          line: startLine,
          col: startCol,
          start: startIdx,
          end: i,
        });
        continue;
      }
    }

    // 5. Single-quoted strings: '...' (with '' or \' escapes)
    if (ch === "'") {
      advance(1);
      let closed = false;
      while (i < len) {
        if (source[i] === '\\' && dialect === 'mysql' && i + 1 < len) {
          advance(2);
        } else if (source[i] === "'") {
          if (i + 1 < len && source[i + 1] === "'") {
            advance(2);
          } else {
            advance(1);
            closed = true;
            break;
          }
        } else {
          advance(1);
        }
      }
      if (!closed) {
        issues.push({
          severity: 'error',
          category: 'syntax',
          code: 'UNCLOSED_STRING',
          message: "Unclosed string literal (missing closing ').",
          line: startLine,
          col: startCol,
        });
      }
      tokens.push({
        type: TOKEN_TYPES.STRING,
        value: source.slice(startIdx, i),
        line: startLine,
        col: startCol,
        start: startIdx,
        end: i,
      });
      continue;
    }

    // 6. Quoted identifiers: "...", `...`, [...]
    if (ch === '"' || ch === '`' || (ch === '[' && dialect === 'tsql')) {
      const closeChar = ch === '[' ? ']' : ch;
      advance(1);
      let closed = false;
      while (i < len) {
        if (source[i] === closeChar) {
          if (closeChar !== ']' && i + 1 < len && source[i + 1] === closeChar) {
            advance(2);
          } else {
            advance(1);
            closed = true;
            break;
          }
        } else {
          advance(1);
        }
      }
      if (!closed) {
        issues.push({
          severity: 'error',
          category: 'syntax',
          code: 'UNCLOSED_IDENTIFIER',
          message: `Unclosed quoted identifier (missing closing ${closeChar}).`,
          line: startLine,
          col: startCol,
        });
      }
      tokens.push({
        type: TOKEN_TYPES.QUOTED_IDENT,
        value: source.slice(startIdx, i),
        line: startLine,
        col: startCol,
        start: startIdx,
        end: i,
      });
      continue;
    }

    // 7. Parameters: $1, :name, @var, {{template}}, ?
    if (
      (ch === '$' && isDigit(next)) ||
      (ch === ':' && (isIdentStart(next) || isDigit(next)) && source[i - 1] !== ':') ||
      (ch === '@' && isIdentStart(next)) ||
      (ch === '{' && next === '{')
    ) {
      if (ch === '{' && next === '{') {
        advance(2);
        while (i < len && !(source[i] === '}' && source[i + 1] === '}')) {
          advance(1);
        }
        if (i < len) advance(2);
      } else {
        advance(1);
        while (i < len && (isIdentPart(source[i]) || isDigit(source[i]))) {
          advance(1);
        }
      }
      tokens.push({
        type: TOKEN_TYPES.PARAMETER,
        value: source.slice(startIdx, i),
        line: startLine,
        col: startCol,
        start: startIdx,
        end: i,
      });
      continue;
    }

    // 8. Numbers (hex, float, scientific)
    if (isDigit(ch) || (ch === '.' && isDigit(next))) {
      if (ch === '0' && (next === 'x' || next === 'X')) {
        advance(2);
        while (i < len && isHexDigit(source[i])) advance(1);
      } else {
        while (i < len && isDigit(source[i])) advance(1);
        if (i < len && source[i] === '.' && isDigit(source[i + 1] || '')) {
          advance(1);
          while (i < len && isDigit(source[i])) advance(1);
        }
        if (i < len && (source[i] === 'e' || source[i] === 'E')) {
          const expNext = source[i + 1] || '';
          const expAfter = source[i + 2] || '';
          if (isDigit(expNext) || ((expNext === '+' || expNext === '-') && isDigit(expAfter))) {
            advance(1);
            if (source[i] === '+' || source[i] === '-') advance(1);
            while (i < len && isDigit(source[i])) advance(1);
          }
        }
      }
      tokens.push({
        type: TOKEN_TYPES.NUMBER,
        value: source.slice(startIdx, i),
        line: startLine,
        col: startCol,
        start: startIdx,
        end: i,
      });
      continue;
    }

    // 9. Delimiters
    if (ch === '(') {
      advance(1);
      tokens.push({ type: TOKEN_TYPES.OPEN_PAREN, value: '(', line: startLine, col: startCol, start: startIdx, end: i });
      continue;
    }
    if (ch === ')') {
      advance(1);
      tokens.push({ type: TOKEN_TYPES.CLOSE_PAREN, value: ')', line: startLine, col: startCol, start: startIdx, end: i });
      continue;
    }
    if (ch === ',') {
      advance(1);
      tokens.push({ type: TOKEN_TYPES.COMMA, value: ',', line: startLine, col: startCol, start: startIdx, end: i });
      continue;
    }
    if (ch === ';') {
      advance(1);
      tokens.push({ type: TOKEN_TYPES.SEMICOLON, value: ';', line: startLine, col: startCol, start: startIdx, end: i });
      continue;
    }
    if (ch === '.') {
      advance(1);
      tokens.push({ type: TOKEN_TYPES.DOT, value: '.', line: startLine, col: startCol, start: startIdx, end: i });
      continue;
    }

    // 10. Words (keywords, functions, data types, booleans, identifiers)
    if (isIdentStart(ch)) {
      while (i < len && isIdentPart(source[i])) {
        advance(1);
      }
      const raw = source.slice(startIdx, i);
      const upper = raw.toUpperCase();

      // Look ahead (skipping whitespace) for '(' to classify function calls
      let look = i;
      while (look < len && (source[look] === ' ' || source[look] === '\t')) {
        look += 1;
      }
      const followedByParen = source[look] === '(';

      let type = TOKEN_TYPES.IDENTIFIER;
      if (SQL_BOOLEANS_AND_NULL.has(upper)) {
        type = TOKEN_TYPES.BOOLEAN;
      } else if (followedByParen && SQL_FUNCTIONS.has(upper) && !keywords.has(upper)) {
        type = TOKEN_TYPES.FUNCTION;
      } else if (followedByParen && SQL_FUNCTIONS.has(upper) && (upper === 'COUNT' || upper === 'SUM' || upper === 'AVG' || upper === 'MIN' || upper === 'MAX' || upper === 'COALESCE' || upper === 'NULLIF' || upper === 'CAST' || upper === 'EXTRACT' || upper === 'TRIM' || upper === 'LEFT' || upper === 'RIGHT' || upper === 'REPLACE' || upper === 'CONVERT' || upper === 'POSITION')) {
        type = TOKEN_TYPES.FUNCTION;
      } else if (keywords.has(upper)) {
        type = TOKEN_TYPES.KEYWORD;
      } else if (SQL_DATA_TYPES.has(upper)) {
        type = TOKEN_TYPES.DATA_TYPE;
      } else if (followedByParen && SQL_FUNCTIONS.has(upper)) {
        type = TOKEN_TYPES.FUNCTION;
      }

      tokens.push({
        type,
        value: raw,
        upper,
        line: startLine,
        col: startCol,
        start: startIdx,
        end: i,
      });
      continue;
    }

    // 11. Multi-character operators
    let matchedMultiOp = null;
    for (const op of MULTI_CHAR_OPERATORS) {
      if (source.startsWith(op, i)) {
        matchedMultiOp = op;
        break;
      }
    }
    if (matchedMultiOp) {
      advance(matchedMultiOp.length);
      tokens.push({
        type: TOKEN_TYPES.OPERATOR,
        value: matchedMultiOp,
        line: startLine,
        col: startCol,
        start: startIdx,
        end: i,
      });
      continue;
    }

    // 12. Single-character operators
    if (SINGLE_CHAR_OPERATORS.has(ch)) {
      advance(1);
      tokens.push({
        type: ch === '?' ? TOKEN_TYPES.PARAMETER : TOKEN_TYPES.OPERATOR,
        value: ch,
        line: startLine,
        col: startCol,
        start: startIdx,
        end: i,
      });
      continue;
    }

    // 13. Any remaining punctuation/character
    advance(1);
    tokens.push({
      type: TOKEN_TYPES.UNKNOWN,
      value: ch,
      line: startLine,
      col: startCol,
      start: startIdx,
      end: i,
    });
  }

  return { tokens, issues, truncated };
}
