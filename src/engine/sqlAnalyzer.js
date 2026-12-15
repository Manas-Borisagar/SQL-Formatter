import { TOKEN_TYPES, tokenizeSql } from './sqlTokenizer.js';

const EXECUTION_ORDER_STEPS = [
  { key: 'FROM', order: 1, title: 'FROM & JOINs', desc: 'Loads source tables, CTEs, and evaluates join conditions.' },
  { key: 'WHERE', order: 2, title: 'WHERE Filter', desc: 'Filters individual rows before grouping or aggregation.' },
  { key: 'GROUP BY', order: 3, title: 'GROUP BY', desc: 'Buckets filtered rows into aggregate groups.' },
  { key: 'HAVING', order: 4, title: 'HAVING Filter', desc: 'Filters aggregated groups based on aggregate predicates.' },
  { key: 'WINDOW', order: 5, title: 'WINDOW Functions', desc: 'Evaluates OVER(...) analytic functions over partitions.' },
  { key: 'QUALIFY', order: 6, title: 'QUALIFY Filter', desc: 'Filters rows based on window function results.' },
  { key: 'SELECT', order: 7, title: 'SELECT Projection', desc: 'Computes output expressions, aliases, and DISTINCT.' },
  { key: 'ORDER BY', order: 8, title: 'ORDER BY Sort', desc: 'Sorts the final result set.' },
  { key: 'LIMIT', order: 9, title: 'LIMIT / OFFSET', desc: 'Slices the sorted output to the requested window.' },
];

function splitStatements(tokens) {
  const statements = [];
  let current = [];
  for (const tok of tokens) {
    if (
      tok.type === TOKEN_TYPES.WHITESPACE ||
      tok.type === TOKEN_TYPES.LINE_COMMENT ||
      tok.type === TOKEN_TYPES.BLOCK_COMMENT
    ) {
      continue;
    }
    if (tok.type === TOKEN_TYPES.SEMICOLON) {
      if (current.length > 0) {
        statements.push(current);
        current = [];
      }
    } else {
      current.push(tok);
    }
  }
  if (current.length > 0) {
    statements.push(current);
  }
  return statements;
}

/**
 * Extract slice of tokens between a starting keyword index and the next top-level clause keyword.
 */
function extractClauseSlice(stmt, startIdx, stopKeywords) {
  const out = [];
  let depth = 0;
  for (let i = startIdx; i < stmt.length; i += 1) {
    const t = stmt[i];
    if (t.type === TOKEN_TYPES.OPEN_PAREN) depth += 1;
    else if (t.type === TOKEN_TYPES.CLOSE_PAREN) depth = Math.max(0, depth - 1);
    else if (depth === 0 && stopKeywords.has(t.upper || '')) {
      break;
    }
    out.push(t);
  }
  return out;
}

function tokensToReadableText(toks) {
  let s = '';
  for (let i = 0; i < toks.length; i += 1) {
    const t = toks[i];
    const prev = toks[i - 1];
    if (
      prev &&
      t.type !== TOKEN_TYPES.COMMA &&
      t.type !== TOKEN_TYPES.DOT &&
      t.type !== TOKEN_TYPES.CLOSE_PAREN &&
      prev.type !== TOKEN_TYPES.OPEN_PAREN &&
      prev.type !== TOKEN_TYPES.DOT
    ) {
      s += ' ';
    }
    s += t.value;
  }
  return s.trim();
}

/**
 * Rule-based Plain-English Explainer: reads projections, tables, WHERE filters, GROUP BY, ORDER BY, LIMIT.
 */
function buildPlainEnglishSummary(primaryStmt, tablesArr, ctesArr, joinsList, hasWindowFunction, functionsSet) {
  if (!primaryStmt || primaryStmt.length === 0) {
    return 'Enter or paste a SQL query to inspect its plain-English explanation.';
  }

  const firstVerb = primaryStmt[0]?.upper || 'QUERY';
  const stopSet = new Set(['FROM', 'WHERE', 'GROUP', 'HAVING', 'WINDOW', 'QUALIFY', 'ORDER', 'LIMIT', 'OFFSET', 'FETCH', 'UNION', 'INTERSECT', 'EXCEPT', 'RETURNING']);

  if (firstVerb === 'DELETE') {
    const target = tablesArr[0]?.name || 'the target table';
    const whereIdx = primaryStmt.findIndex((t) => t.upper === 'WHERE');
    if (whereIdx === -1) return `Deletes ALL rows from ${target} (no WHERE filter!).`;
    const cond = tokensToReadableText(extractClauseSlice(primaryStmt, whereIdx + 1, stopSet));
    return `Deletes rows from ${target} where ${cond}.`;
  }

  if (firstVerb === 'UPDATE') {
    const target = tablesArr[0]?.name || 'the target table';
    const whereIdx = primaryStmt.findIndex((t) => t.upper === 'WHERE');
    if (whereIdx === -1) return `Updates EVERY row in ${target} (no WHERE filter!).`;
    const cond = tokensToReadableText(extractClauseSlice(primaryStmt, whereIdx + 1, stopSet));
    return `Updates rows in ${target} where ${cond}.`;
  }

  if (firstVerb === 'INSERT') {
    const target = tablesArr[0]?.name || 'a table';
    return `Inserts new record(s) into ${target}.`;
  }

  if (firstVerb === 'CREATE' || firstVerb === 'ALTER' || firstVerb === 'DROP') {
    return `Executes a ${firstVerb} schema DDL statement${tablesArr[0] ? ` on ${tablesArr[0].name}` : ''}.`;
  }

  // SELECT / WITH query
  const selectIdx = primaryStmt.findIndex((t) => t.upper === 'SELECT' && t.line === primaryStmt.filter((x) => x.upper === 'SELECT').slice(-1)[0]?.line) !== -1
    ? (() => {
        // Find outermost SELECT (depth 0)
        let d = 0;
        for (let i = 0; i < primaryStmt.length; i += 1) {
          if (primaryStmt[i].type === TOKEN_TYPES.OPEN_PAREN) d += 1;
          else if (primaryStmt[i].type === TOKEN_TYPES.CLOSE_PAREN) d = Math.max(0, d - 1);
          else if (d === 0 && primaryStmt[i].upper === 'SELECT') return i;
        }
        return -1;
      })()
    : -1;

  const chunks = [];
  if (ctesArr.length > 0) {
    chunks.push(`Prepares ${ctesArr.length} helper CTE${ctesArr.length > 1 ? 's' : ''} (${ctesArr.map((c) => c.name).join(', ')}), then`);
  }

  if (selectIdx !== -1) {
    const projToks = extractClauseSlice(primaryStmt, selectIdx + 1, stopSet);
    const projText = tokensToReadableText(projToks);
    const shortProj = projText === '*' ? 'all columns' : projText.length > 52 ? `${projText.slice(0, 49)}...` : projText;
    chunks.push(`${ctesArr.length > 0 ? 'gets' : 'Gets'} ${shortProj || 'columns'}`);
  } else {
    chunks.push('Queries data');
  }

  const physicalTables = tablesArr.filter((t) => !t.isCte);
  if (physicalTables.length > 0) {
    chunks.push(`from ${physicalTables.map((t) => t.name).slice(0, 3).join(', ')}${physicalTables.length > 3 ? ` (+${physicalTables.length - 3} more)` : ''}`);
  } else if (tablesArr.length > 0) {
    chunks.push(`from ${tablesArr.map((t) => t.name).slice(0, 3).join(', ')}`);
  }

  if (joinsList.length > 0) {
    chunks.push(`across ${joinsList.length} join${joinsList.length > 1 ? 's' : ''}`);
  }

  // Outermost WHERE
  let depth = 0;
  let outerWhereIdx = -1;
  let outerOrderIdx = -1;
  let outerLimitIdx = -1;
  let outerGroupIdx = -1;
  for (let i = Math.max(0, selectIdx); i < primaryStmt.length; i += 1) {
    const t = primaryStmt[i];
    if (t.type === TOKEN_TYPES.OPEN_PAREN) depth += 1;
    else if (t.type === TOKEN_TYPES.CLOSE_PAREN) depth = Math.max(0, depth - 1);
    else if (depth === 0) {
      if (t.upper === 'WHERE' && outerWhereIdx === -1) outerWhereIdx = i;
      if (t.upper === 'GROUP' && primaryStmt[i + 1]?.upper === 'BY' && outerGroupIdx === -1) outerGroupIdx = i;
      if (t.upper === 'ORDER' && primaryStmt[i + 1]?.upper === 'BY' && outerOrderIdx === -1) outerOrderIdx = i;
      if (t.upper === 'LIMIT' && outerLimitIdx === -1) outerLimitIdx = i;
    }
  }

  if (outerWhereIdx !== -1) {
    const whereText = tokensToReadableText(extractClauseSlice(primaryStmt, outerWhereIdx + 1, stopSet));
    if (whereText) {
      chunks.push(`where ${whereText.length > 56 ? `${whereText.slice(0, 53)}...` : whereText}`);
    }
  }

  if (outerGroupIdx !== -1) {
    const grpText = tokensToReadableText(extractClauseSlice(primaryStmt, outerGroupIdx + 2, stopSet));
    if (grpText) chunks.push(`grouped by ${grpText.length > 40 ? `${grpText.slice(0, 37)}...` : grpText}`);
  }

  if (hasWindowFunction) {
    chunks.push('with window rankings/metrics');
  }

  if (outerOrderIdx !== -1) {
    const ordText = tokensToReadableText(extractClauseSlice(primaryStmt, outerOrderIdx + 2, stopSet));
    if (ordText) {
      if (/created_at\s+desc|billed_at\s+desc|date\s+desc/i.test(ordText)) {
        chunks.push('newest first');
      } else {
        chunks.push(`sorted by ${ordText.length > 40 ? `${ordText.slice(0, 37)}...` : ordText}`);
      }
    }
  }

  if (outerLimitIdx !== -1 && primaryStmt[outerLimitIdx + 1]) {
    chunks.push(`limited to ${primaryStmt[outerLimitIdx + 1].value} rows`);
  } else if (functionsSet.size > 0 && outerGroupIdx === -1 && !hasWindowFunction) {
    chunks.push(`using ${functionsSet.size} function${functionsSet.size > 1 ? 's' : ''}`);
  }

  return chunks.join(' ') + '.';
}

/**
 * Analyze SQL for syntax, security, performance, style diagnostics (with Fix hints) AND structural anatomy.
 */
export function analyzeSql(input, dialect = 'postgresql') {
  const { tokens: rawTokens, issues: lexerIssues, truncated } = tokenizeSql(input, dialect);
  const diagnostics = lexerIssues.map((d) => ({
    ...d,
    fix: d.fix || 'Close the matching quote or comment delimiter.',
  }));

  const nonWs = rawTokens.filter(
    (t) =>
      t.type !== TOKEN_TYPES.WHITESPACE &&
      t.type !== TOKEN_TYPES.LINE_COMMENT &&
      t.type !== TOKEN_TYPES.BLOCK_COMMENT,
  );

  if (nonWs.length === 0) {
    return {
      healthScore: 100,
      diagnostics: [],
      truncated,
      metrics: {
        lines: input ? input.split('\n').length : 0,
        chars: input ? input.length : 0,
        tokens: 0,
        statements: 0,
        maxDepth: 0,
        joins: 0,
        ctes: 0,
        subqueries: 0,
        complexityScore: 0,
        complexityLabel: 'Empty',
      },
      anatomy: {
        statementTypes: [],
        ctes: [],
        tables: [],
        joins: [],
        functions: [],
        parameters: [],
        executionPipeline: [],
        plainEnglish: 'Enter or paste a SQL query to inspect its plain-English explanation, health score, and execution flow.',
      },
    };
  }

  // 1. Parenthesis balance & nesting depth
  const parenStack = [];
  let maxDepth = 0;
  for (const tok of nonWs) {
    if (tok.type === TOKEN_TYPES.OPEN_PAREN) {
      parenStack.push(tok);
      if (parenStack.length > maxDepth) maxDepth = parenStack.length;
    } else if (tok.type === TOKEN_TYPES.CLOSE_PAREN) {
      if (parenStack.length === 0) {
        diagnostics.push({
          severity: 'error',
          category: 'syntax',
          code: 'UNMATCHED_CLOSE_PAREN',
          message: 'Unexpected closing parenthesis ")" without a matching opening "(".',
          fix: 'Remove this extra ")" or add the missing opening "(" earlier in the expression.',
          line: tok.line,
          col: tok.col,
        });
      } else {
        parenStack.pop();
      }
    }
  }
  for (const unclosed of parenStack) {
    diagnostics.push({
      severity: 'error',
      category: 'syntax',
      code: 'UNCLOSED_OPEN_PAREN',
      message: 'Unclosed opening parenthesis "(" — missing matching ")".',
      fix: 'Add a closing ")" at the end of the expression or subquery.',
      line: unclosed.line,
      col: unclosed.col,
    });
  }

  if (maxDepth >= 5) {
    diagnostics.push({
      severity: 'info',
      category: 'style',
      code: 'DEEP_NESTING',
      message: `Deep parenthesis/subquery nesting detected (depth ${maxDepth}).`,
      fix: 'Refactor deeply nested subqueries into named CTEs (WITH step AS (...)) for clarity.',
      line: 1,
      col: 1,
    });
  }

  const statements = splitStatements(rawTokens);
  const statementTypes = [];
  const cteSet = new Map();
  const tableMap = new Map();
  const joinsList = [];
  const functionsSet = new Set();
  const parametersSet = new Set();
  let subqueryCount = 0;
  let hasWindowFunction = false;

  const lastNonWs = nonWs[nonWs.length - 1];
  if (lastNonWs && lastNonWs.type !== TOKEN_TYPES.SEMICOLON) {
    diagnostics.push({
      severity: 'info',
      category: 'style',
      code: 'MISSING_SEMICOLON',
      message: 'Statement does not end with a semicolon (;).',
      fix: 'Append ";" at the end of the statement to prevent ambiguity in multi-query scripts.',
      autoFixType: 'APPEND_SEMICOLON',
      line: lastNonWs.line,
      col: lastNonWs.col,
    });
  }

  for (let i = 0; i < nonWs.length; i += 1) {
    const tok = nonWs[i];
    if (tok.type === TOKEN_TYPES.FUNCTION) functionsSet.add(tok.value.toUpperCase());
    if (tok.type === TOKEN_TYPES.PARAMETER) parametersSet.add(tok.value);
    if (tok.type === TOKEN_TYPES.KEYWORD && (tok.upper === 'OVER' || tok.upper === 'WINDOW')) {
      hasWindowFunction = true;
    }
    if (tok.type === TOKEN_TYPES.OPEN_PAREN && nonWs[i + 1]?.upper === 'SELECT') {
      subqueryCount += 1;
    }
  }

  for (const stmt of statements) {
    const first = stmt[0];
    const firstUpper = first.upper || first.value.toUpperCase();
    statementTypes.push(firstUpper);

    if (firstUpper === 'DELETE' || firstUpper === 'UPDATE') {
      const hasWhere = stmt.some((t) => t.upper === 'WHERE');
      if (!hasWhere) {
        diagnostics.push({
          severity: 'error',
          category: 'security',
          code: firstUpper === 'DELETE' ? 'DELETE_NO_WHERE' : 'UPDATE_NO_WHERE',
          message: `${firstUpper} statement has no WHERE clause — this will mutate or wipe EVERY row in the table!`,
          fix: `Add an explicit WHERE predicate (e.g., WHERE id = :target_id) before executing ${firstUpper}.`,
          line: first.line,
          col: first.col,
        });
      }
    }

    if (firstUpper === 'DROP' || firstUpper === 'TRUNCATE') {
      diagnostics.push({
        severity: 'warning',
        category: 'security',
        code: 'DESTRUCTIVE_DDL',
        message: `Destructive ${firstUpper} statement detected.`,
        fix: `Verify target schema/environment and wrap schema migrations in a transaction or backup snapshot.`,
        line: first.line,
        col: first.col,
      });
    }

    for (let i = 0; i < stmt.length - 1; i += 1) {
      if (stmt[i].upper === 'SELECT' && stmt[i + 1].value === '*') {
        const prev = stmt[i - 1];
        if (!prev || prev.type !== TOKEN_TYPES.OPEN_PAREN) {
          diagnostics.push({
            severity: 'warning',
            category: 'performance',
            code: 'SELECT_STAR',
            message: 'Avoid SELECT * in production queries — causes unnecessary I/O and breaks on schema changes.',
            fix: 'Replace "*" with the explicit column list you need (e.g., SELECT id, name, created_at).',
            line: stmt[i].line,
            col: stmt[i].col,
          });
        }
      }
    }

    for (let i = 0; i < stmt.length - 1; i += 1) {
      if (
        (stmt[i].upper === 'LIKE' || stmt[i].upper === 'ILIKE') &&
        stmt[i + 1].type === TOKEN_TYPES.STRING &&
        /^['"]%/.test(stmt[i + 1].value)
      ) {
        diagnostics.push({
          severity: 'warning',
          category: 'performance',
          code: 'LEADING_WILDCARD_LIKE',
          message: `Leading wildcard in ${stmt[i].upper} ${stmt[i + 1].value} prevents B-Tree index usage (full table scan).`,
          fix: 'Use a prefix pattern ("abc%"), a trigram/GIN index, or full-text search (tsvector / FTS5) instead.',
          line: stmt[i].line,
          col: stmt[i].col,
        });
      }
    }

    for (let i = 0; i < stmt.length - 3; i += 1) {
      if (
        stmt[i].upper === 'NOT' &&
        stmt[i + 1].upper === 'IN' &&
        stmt[i + 2].type === TOKEN_TYPES.OPEN_PAREN &&
        stmt[i + 3].upper === 'SELECT'
      ) {
        diagnostics.push({
          severity: 'warning',
          category: 'performance',
          code: 'NOT_IN_SUBQUERY',
          message: 'NOT IN (SELECT ...) returns 0 rows if the subquery yields any NULL.',
          fix: 'Rewrite using NOT EXISTS (SELECT 1 FROM ...) or a LEFT JOIN ... WHERE right.id IS NULL.',
          line: stmt[i].line,
          col: stmt[i].col,
        });
      }
    }

    for (let i = 0; i < stmt.length - 2; i += 1) {
      if (
        stmt[i].upper === 'ORDER' &&
        stmt[i + 1].upper === 'BY' &&
        (stmt[i + 2].upper === 'RAND' || stmt[i + 2].upper === 'RANDOM' || stmt[i + 2].upper === 'NEWID')
      ) {
        diagnostics.push({
          severity: 'warning',
          category: 'performance',
          code: 'ORDER_BY_RANDOM',
          message: `Sorting by ${stmt[i + 2].value}() forces a full table scan and O(N log N) random sort.`,
          fix: 'Sample by indexed primary key range (TABLESAMPLE or WHERE id >= random_offset LIMIT N).',
          line: stmt[i].line,
          col: stmt[i].col,
        });
      }
    }

    for (let i = 0; i < stmt.length - 2; i += 1) {
      const a = stmt[i];
      const op = stmt[i + 1];
      const b = stmt[i + 2];
      if (
        op.value === '=' &&
        ((a.type === TOKEN_TYPES.NUMBER && b.type === TOKEN_TYPES.NUMBER && a.value === b.value) ||
          (a.type === TOKEN_TYPES.STRING && b.type === TOKEN_TYPES.STRING && a.value === b.value))
      ) {
        const prevWord = stmt[i - 1]?.upper;
        diagnostics.push({
          severity: prevWord === 'OR' ? 'error' : 'info',
          category: 'security',
          code: 'TAUTOLOGY_PREDICATE',
          message:
            prevWord === 'OR'
              ? `Suspicious tautology "OR ${a.value} = ${b.value}" — classic SQL injection bypass pattern!`
              : `Constant tautology "${a.value} = ${b.value}" detected.`,
          fix: 'Remove the tautology predicate and enforce parameterized queries ($1 / ?) for all user inputs.',
          line: a.line,
          col: a.col,
        });
      }
    }

    for (const tok of stmt) {
      if (
        tok.type === TOKEN_TYPES.FUNCTION &&
        (tok.upper === 'SLEEP' || tok.upper === 'PG_SLEEP' || tok.upper === 'BENCHMARK')
      ) {
        diagnostics.push({
          severity: 'error',
          category: 'security',
          code: 'TIME_DELAY_FUNCTION',
          message: `Time-delay function ${tok.value}() detected — common blind SQL injection probe.`,
          fix: `Remove ${tok.value}() from application queries and audit query origin.`,
          line: tok.line,
          col: tok.col,
        });
      }
    }

    for (let i = 0; i < stmt.length; i += 1) {
      if (stmt[i].upper === 'FROM') {
        let depth = 0;
        for (let j = i + 1; j < stmt.length; j += 1) {
          const t = stmt[j];
          if (t.type === TOKEN_TYPES.OPEN_PAREN) depth += 1;
          else if (t.type === TOKEN_TYPES.CLOSE_PAREN) {
            if (depth === 0) break;
            depth -= 1;
          } else if (
            depth === 0 &&
            t.type === TOKEN_TYPES.KEYWORD &&
            ['WHERE', 'GROUP', 'HAVING', 'ORDER', 'LIMIT', 'UNION', 'INTERSECT', 'EXCEPT', 'WINDOW', 'QUALIFY', 'RETURNING'].includes(t.upper || '')
          ) {
            break;
          } else if (depth === 0 && t.type === TOKEN_TYPES.COMMA) {
            diagnostics.push({
              severity: 'info',
              category: 'style',
              code: 'IMPLICIT_CROSS_JOIN',
              message: 'Comma-separated table list in FROM (implicit join).',
              fix: 'Replace ", table" with an explicit INNER JOIN ... ON ... or CROSS JOIN.',
              line: t.line,
              col: t.col,
            });
            break;
          }
        }
      }
    }

    if (firstUpper === 'WITH') {
      let idx = 1;
      if (stmt[idx]?.upper === 'RECURSIVE') idx += 1;
      while (idx < stmt.length) {
        const nameTok = stmt[idx];
        if (
          nameTok &&
          (nameTok.type === TOKEN_TYPES.IDENTIFIER || nameTok.type === TOKEN_TYPES.QUOTED_IDENT) &&
          stmt[idx + 1]?.upper === 'AS' &&
          stmt[idx + 2]?.type === TOKEN_TYPES.OPEN_PAREN
        ) {
          const cteName = nameTok.value;
          let p = idx + 3;
          let d = 1;
          const cteRefs = new Set();
          while (p < stmt.length && d > 0) {
            if (stmt[p].type === TOKEN_TYPES.OPEN_PAREN) d += 1;
            else if (stmt[p].type === TOKEN_TYPES.CLOSE_PAREN) d -= 1;
            else if (
              (stmt[p].upper === 'FROM' || stmt[p].upper === 'JOIN') &&
              stmt[p + 1] &&
              (stmt[p + 1].type === TOKEN_TYPES.IDENTIFIER || stmt[p + 1].type === TOKEN_TYPES.QUOTED_IDENT)
            ) {
              cteRefs.add(stmt[p + 1].value);
            }
            p += 1;
          }
          cteSet.set(cteName.toLowerCase(), {
            name: cteName,
            line: nameTok.line,
            dependsOn: [...cteRefs],
          });
          if (stmt[p]?.type === TOKEN_TYPES.COMMA) {
            idx = p + 1;
            continue;
          }
        }
        break;
      }
    }

    for (let i = 0; i < stmt.length; i += 1) {
      const tok = stmt[i];
      const u = tok.upper || '';
      const isFromOrTarget =
        u === 'FROM' ||
        u === 'JOIN' ||
        u === 'INTO' ||
        u === 'UPDATE' ||
        (u === 'TABLE' && stmt[i - 1]?.upper !== 'DROP' ? false : u === 'TABLE');

      if (isFromOrTarget || u === 'JOIN') {
        const next = stmt[i + 1];
        if (!next || next.type === TOKEN_TYPES.OPEN_PAREN) continue;

        let tableName = next.value;
        let consumeIdx = i + 1;
        while (stmt[consumeIdx + 1]?.type === TOKEN_TYPES.DOT && stmt[consumeIdx + 2]) {
          tableName += '.' + stmt[consumeIdx + 2].value;
          consumeIdx += 2;
        }

        let alias = null;
        const afterTable = stmt[consumeIdx + 1];
        if (afterTable?.upper === 'AS' && stmt[consumeIdx + 2]) {
          alias = stmt[consumeIdx + 2].value;
        } else if (
          afterTable &&
          afterTable.type === TOKEN_TYPES.IDENTIFIER &&
          !['ON', 'USING', 'WHERE', 'SET', 'VALUES', 'GROUP', 'ORDER', 'HAVING', 'LIMIT', 'OFFSET', 'UNION', 'INNER', 'LEFT', 'RIGHT', 'FULL', 'CROSS', 'JOIN', 'NATURAL', 'WITH'].includes(afterTable.upper || '')
        ) {
          alias = afterTable.value;
        }

        const isCteRef = cteSet.has(tableName.toLowerCase());
        const key = tableName.toLowerCase();
        if (!tableMap.has(key)) {
          tableMap.set(key, {
            name: tableName,
            alias,
            isCte: isCteRef,
            line: next.line,
            role: u === 'INTO' || u === 'UPDATE' ? 'write' : 'read',
          });
        }

        if (u === 'FROM') {
          let scan = consumeIdx + (alias ? (afterTable?.upper === 'AS' ? 3 : 2) : 1);
          while (stmt[scan]?.type === TOKEN_TYPES.COMMA && stmt[scan + 1]) {
            const extraTok = stmt[scan + 1];
            if (extraTok.type === TOKEN_TYPES.IDENTIFIER || extraTok.type === TOKEN_TYPES.QUOTED_IDENT) {
              let extraName = extraTok.value;
              let extraIdx = scan + 1;
              while (stmt[extraIdx + 1]?.type === TOKEN_TYPES.DOT && stmt[extraIdx + 2]) {
                extraName += '.' + stmt[extraIdx + 2].value;
                extraIdx += 2;
              }
              let extraAlias = null;
              const afterExtra = stmt[extraIdx + 1];
              if (afterExtra?.upper === 'AS' && stmt[extraIdx + 2]) {
                extraAlias = stmt[extraIdx + 2].value;
                scan = extraIdx + 3;
              } else if (
                afterExtra &&
                afterExtra.type === TOKEN_TYPES.IDENTIFIER &&
                !['WHERE', 'GROUP', 'ORDER', 'HAVING', 'LIMIT', 'UNION', 'JOIN'].includes(afterExtra.upper || '')
              ) {
                extraAlias = afterExtra.value;
                scan = extraIdx + 2;
              } else {
                scan = extraIdx + 1;
              }
              const eKey = extraName.toLowerCase();
              if (!tableMap.has(eKey)) {
                tableMap.set(eKey, {
                  name: extraName,
                  alias: extraAlias,
                  isCte: cteSet.has(eKey),
                  line: extraTok.line,
                  role: 'read',
                });
              }
              continue;
            }
            break;
          }
        }

        if (u === 'JOIN') {
          const prev1 = stmt[i - 1]?.upper || '';
          const prev2 = stmt[i - 2]?.upper || '';
          let joinType = 'INNER JOIN';
          if (prev2 === 'LEFT' && prev1 === 'OUTER') joinType = 'LEFT OUTER JOIN';
          else if (prev2 === 'RIGHT' && prev1 === 'OUTER') joinType = 'RIGHT OUTER JOIN';
          else if (prev2 === 'FULL' && prev1 === 'OUTER') joinType = 'FULL OUTER JOIN';
          else if (['LEFT', 'RIGHT', 'FULL', 'INNER', 'CROSS', 'NATURAL'].includes(prev1)) {
            joinType = `${prev1} JOIN`;
          }

          joinsList.push({
            joinType,
            table: tableName,
            alias,
            line: tok.line,
          });
        }
      }
    }
  }

  const primaryStmt = statements[0] || [];
  const clauseSnippets = {};
  for (let i = 0; i < primaryStmt.length; i += 1) {
    const t = primaryStmt[i];
    const u = t.upper || '';
    const nextU = primaryStmt[i + 1]?.upper || '';
    const twoWord = `${u} ${nextU}`;

    let matchedClause = null;
    if (twoWord === 'GROUP BY' || twoWord === 'ORDER BY') matchedClause = twoWord;
    else if (['FROM', 'WHERE', 'HAVING', 'WINDOW', 'QUALIFY', 'SELECT', 'LIMIT', 'OFFSET'].includes(u)) {
      matchedClause = u === 'OFFSET' ? 'LIMIT' : u;
    }

    if (matchedClause && !clauseSnippets[matchedClause]) {
      const previewToks = [];
      for (let j = i; j < Math.min(primaryStmt.length, i + 12); j += 1) {
        if (j > i + 1 && ['FROM', 'WHERE', 'GROUP', 'HAVING', 'ORDER', 'LIMIT', 'UNION', 'WINDOW', 'QUALIFY'].includes(primaryStmt[j].upper || '')) {
          break;
        }
        previewToks.push(primaryStmt[j].value);
      }
      clauseSnippets[matchedClause] = previewToks.join(' ').slice(0, 68);
    }
  }

  if (hasWindowFunction && !clauseSnippets.WINDOW) {
    clauseSnippets.WINDOW = 'OVER (PARTITION BY / ORDER BY)';
  }

  const executionPipeline = EXECUTION_ORDER_STEPS.filter(
    (step) => Boolean(clauseSnippets[step.key]),
  ).map((step) => ({
    ...step,
    preview: clauseSnippets[step.key],
  }));

  let score = 100;
  for (const d of diagnostics) {
    if (d.severity === 'error') score -= 24;
    else if (d.severity === 'warning') score -= 11;
    else score -= 3;
  }
  const healthScore = Math.max(0, Math.min(100, score));

  const complexityScore =
    statements.length +
    joinsList.length * 3 +
    cteSet.size * 3 +
    subqueryCount * 4 +
    (hasWindowFunction ? 4 : 0) +
    Math.max(0, maxDepth - 1) * 2;

  let complexityLabel = 'Simple';
  if (complexityScore >= 20) complexityLabel = 'Enterprise / Complex';
  else if (complexityScore >= 10) complexityLabel = 'Analytical';
  else if (complexityScore >= 4) complexityLabel = 'Moderate';

  const tablesArr = [...tableMap.values()];
  const ctesArr = [...cteSet.values()];
  const plainEnglish = buildPlainEnglishSummary(
    primaryStmt,
    tablesArr,
    ctesArr,
    joinsList,
    hasWindowFunction,
    functionsSet,
  );

  return {
    healthScore,
    diagnostics,
    truncated,
    metrics: {
      lines: input.split('\n').length,
      chars: input.length,
      tokens: nonWs.length,
      statements: statements.length,
      maxDepth,
      joins: joinsList.length,
      ctes: ctesArr.length,
      subqueries: subqueryCount,
      complexityScore,
      complexityLabel,
    },
    anatomy: {
      statementTypes: [...new Set(statementTypes)],
      ctes: ctesArr,
      tables: tablesArr,
      joins: joinsList,
      functions: [...functionsSet].sort(),
      parameters: [...parametersSet],
      executionPipeline,
      plainEnglish,
    },
  };
}
