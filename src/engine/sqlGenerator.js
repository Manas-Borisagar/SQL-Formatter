import { formatSql } from './sqlFormatter.js';

function sanitizeIdent(raw, fallback) {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^A-Za-z0-9_.[\]`"]/g, '');
  return cleaned || fallback;
}

function sanitizeColumnList(raw) {
  const cols = String(raw || '')
    .split(',')
    .map((c) => sanitizeIdent(c, ''))
    .filter(Boolean);
  const filtered = cols.filter((c) => c !== '*');
  return filtered.length > 0 ? filtered : ['id', 'created_at'];
}

function getParamPlaceholder(dialect, index = 1) {
  if (dialect === 'postgresql' || dialect === 'duckdb' || dialect === 'redshift') {
    return `$${index}`;
  }
  if (dialect === 'tsql') return `@p${index}`;
  if (dialect === 'oracle') return `:p${index}`;
  return '?';
}

function formatLiteral(val, operator) {
  const s = String(val ?? '').trim();
  if (!s) return `'value'`;
  if (operator === 'IN') {
    const parts = s
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean)
      .map((x) => (/^-?\d+(\.\d+)?$/.test(x) ? x : `'${x.replace(/'/g, "''")}'`));
    return `(${parts.join(', ') || `'value'`})`;
  }
  if (operator === 'PREFIX LIKE') {
    const clean = s.replace(/^['"]|['"]$/g, '').replace(/%+$/g, '');
    return `'${clean.replace(/'/g, "''")}%'`;
  }
  if (/^-?\d+(\.\d+)?$/.test(s)) return s;
  return `'${s.replace(/'/g, "''")}'`;
}

function buildLimitClause(dialect, limitNum) {
  const n = Math.max(1, Math.min(10000, Number(limitNum) || 50));
  if (dialect === 'tsql') return { topPrefix: `TOP (${n}) `, tailLimit: '' };
  if (dialect === 'oracle' || dialect === 'db2') {
    return { topPrefix: '', tailLimit: `FETCH FIRST ${n} ROWS ONLY` };
  }
  return { topPrefix: '', tailLimit: `LIMIT ${n}` };
}

/**
 * Generates an optimized, dialect-aware SQL query from user specifications,
 * supporting optional JOINs, optional WHERE filters, and optional sorting/limits.
 */
export function generateOptimizedSql(spec, formatOptions = {}) {
  const dialect = spec.dialect || formatOptions.dialect || 'postgresql';
  const intent = spec.intent || 'select';
  const includeJoin =
    intent === 'join' || (Boolean(spec.includeJoin) && (intent === 'select' || intent === 'aggregate' || intent === 'window'));
  const includeFilter =
    intent === 'update' || intent === 'delete' || spec.includeFilter !== false;
  const includeSortLimit = spec.includeSortLimit !== false;

  const table = sanitizeIdent(spec.table, 'orders');
  const alias = sanitizeIdent(spec.alias, table.charAt(0).toLowerCase() || 't').replace(/[^A-Za-z0-9_]/g, '');
  const joinTable = sanitizeIdent(spec.joinTable, 'users');
  const joinAlias = sanitizeIdent(spec.joinAlias, 'u').replace(/[^A-Za-z0-9_]/g, '');
  const joinType = ['INNER JOIN', 'LEFT JOIN', 'RIGHT JOIN'].includes(spec.joinType)
    ? spec.joinType
    : 'INNER JOIN';
  const joinLeftCol = sanitizeIdent(spec.joinLeftCol, 'user_id');
  const joinRightCol = sanitizeIdent(spec.joinRightCol, 'id');

  const cols = sanitizeColumnList(spec.columns);
  const qualifiedCols = includeJoin
    ? cols.map((c) => (c.includes('.') ? c : `${alias}.${c}`))
    : cols;

  const filterCol = sanitizeIdent(spec.filterCol, 'status');
  const filterOp = spec.filterOp || '=';
  const useParam = Boolean(spec.useParameterized);
  const qualifyFilterCol =
    includeJoin && !filterCol.includes('.')
      ? `${alias}.${filterCol}`
      : filterCol;

  let wherePredicate = '';
  if (includeFilter && filterCol) {
    if (filterOp === 'IS NOT NULL') {
      wherePredicate = `${qualifyFilterCol} IS NOT NULL`;
    } else if (filterOp === 'PREFIX LIKE') {
      const rhs = useParam ? getParamPlaceholder(dialect, 1) : formatLiteral(spec.filterVal || 'active', 'PREFIX LIKE');
      wherePredicate = `${qualifyFilterCol} LIKE ${rhs}`;
    } else if (filterOp === 'IN') {
      const rhs = formatLiteral(spec.filterVal || 'active, pending', 'IN');
      wherePredicate = `${qualifyFilterCol} IN ${rhs}`;
    } else {
      const rhs = useParam ? getParamPlaceholder(dialect, 1) : formatLiteral(spec.filterVal || 'active', filterOp);
      wherePredicate = `${qualifyFilterCol} ${filterOp} ${rhs}`;
    }
  }

  const orderCol = sanitizeIdent(spec.orderCol, 'created_at');
  const orderDir = spec.orderDir === 'ASC' ? 'ASC' : 'DESC';
  const qualifiedOrderCol =
    includeJoin && !orderCol.includes('.')
      ? `${alias}.${orderCol}`
      : orderCol;

  const { topPrefix, tailLimit } = includeSortLimit
    ? buildLimitClause(dialect, spec.limit || 50)
    : { topPrefix: '', tailLimit: '' };

  const optimizations = [
    'Explicit column projection (avoids SELECT * I/O overhead)',
  ];
  if (includeFilter) {
    optimizations.push(
      useParam
        ? `Bound parameter (${getParamPlaceholder(dialect, 1)}) prevents SQL injection & enables plan caching`
        : 'Sargable WHERE predicate avoids wrapping indexed columns in functions',
    );
  }

  let rawSql = '';
  const joinSql = includeJoin
    ? ` ${joinType} ${joinTable} ${joinAlias} ON ${joinAlias}.${joinRightCol} = ${alias}.${joinLeftCol}`
    : '';
  const orderSql = includeSortLimit ? ` ORDER BY ${qualifiedOrderCol} ${orderDir}` : '';
  const limitSql = tailLimit ? ` ${tailLimit}` : '';

  if (intent === 'select' || intent === 'join') {
    const selectCols = includeJoin
      ? `${qualifiedCols.join(', ')}, ${joinAlias}.id AS ${joinTable}_ref_id`
      : qualifiedCols.join(', ');
    rawSql = `SELECT ${topPrefix}${selectCols} FROM ${table} ${alias}${joinSql}${
      wherePredicate ? ` WHERE ${wherePredicate}` : ''
    }${orderSql}${limitSql};`;
    if (includeJoin) {
      optimizations.push(`Explicit ${joinType} ... ON condition (prevents Cartesian cross joins)`);
    }
    if (includeSortLimit) {
      optimizations.push(`Bounded result set (${topPrefix ? `TOP ${spec.limit || 50}` : tailLimit})`);
    }
  } else if (intent === 'aggregate') {
    const aggFn = ['SUM', 'COUNT', 'AVG', 'MAX', 'MIN'].includes(spec.aggFn) ? spec.aggFn : 'SUM';
    const aggCol = sanitizeIdent(spec.aggCol, 'total_cents');
    const groupCols = sanitizeColumnList(spec.groupByCols || cols[0]).map((c) =>
      includeJoin && !c.includes('.') ? `${alias}.${c}` : c,
    );
    const qualifiedAgg = includeJoin && !aggCol.includes('.') ? `${alias}.${aggCol}` : aggCol;
    rawSql = `SELECT ${topPrefix}${groupCols.join(', ')}, ${aggFn}(${qualifiedAgg}) AS metric_value, COUNT(*) AS row_count FROM ${table} ${alias}${joinSql}${
      wherePredicate ? ` WHERE ${wherePredicate}` : ''
    } GROUP BY ${groupCols.join(', ')} HAVING ${aggFn}(${qualifiedAgg}) > 0${
      includeSortLimit ? ` ORDER BY metric_value DESC${limitSql}` : ''
    };`;
    optimizations.push('Filters rows in WHERE before GROUP BY aggregation (reduces memory sort)');
  } else if (intent === 'window') {
    const partCol = sanitizeIdent(spec.partitionCol || joinLeftCol, 'user_id');
    const topN = Math.max(1, Math.min(20, Number(spec.topN) || 3));
    rawSql = `WITH ranked_rows AS (SELECT ${qualifiedCols.join(', ')}, ROW_NUMBER() OVER (PARTITION BY ${alias}.${partCol} ORDER BY ${qualifiedOrderCol} ${orderDir}) AS rn FROM ${table} ${alias}${joinSql}${
      wherePredicate ? ` WHERE ${wherePredicate}` : ''
    }) SELECT ${cols.join(', ')}, rn FROM ranked_rows WHERE rn <= ${topN} ORDER BY ${partCol}, rn ASC;`;
    optimizations.push(`CTE + ROW_NUMBER() top-${topN} pushdown avoids correlated subqueries`);
  } else if (intent === 'upsert') {
    const p1 = useParam ? getParamPlaceholder(dialect, 1) : `'sample_val'`;
    const p2 = useParam ? getParamPlaceholder(dialect, 2) : `100`;
    if (dialect === 'postgresql' || dialect === 'sqlite' || dialect === 'duckdb') {
      rawSql = `INSERT INTO ${table} (${cols.slice(0, 2).join(', ')}) VALUES (${p1}, ${p2}) ON CONFLICT (${cols[0]}) DO UPDATE SET ${cols[1] || cols[0]} = EXCLUDED.${cols[1] || cols[0]};`;
    } else if (dialect === 'mysql') {
      rawSql = `INSERT INTO ${table} (${cols.slice(0, 2).join(', ')}) VALUES (${p1}, ${p2}) ON DUPLICATE KEY UPDATE ${cols[1] || cols[0]} = VALUES(${cols[1] || cols[0]});`;
    } else {
      rawSql = `INSERT INTO ${table} (${cols.slice(0, 2).join(', ')}) VALUES (${p1}, ${p2});`;
    }
    optimizations.push('Atomic upsert avoids race conditions from separate SELECT + INSERT');
  } else if (intent === 'update') {
    const targetCol = cols[0] || 'status';
    const setVal = useParam ? getParamPlaceholder(dialect, 2) : `'updated'`;
    rawSql = `UPDATE ${table} SET ${targetCol} = ${setVal} WHERE ${wherePredicate || `${filterCol} = ${getParamPlaceholder(dialect, 1)}`};`;
    optimizations.push('Enforces mandatory WHERE clause to prevent full-table mutation');
  } else if (intent === 'delete') {
    rawSql = `DELETE FROM ${table} WHERE ${wherePredicate || `${filterCol} = ${getParamPlaceholder(dialect, 1)}`};`;
    optimizations.push('Enforces mandatory WHERE guard to prevent accidental table wipe');
  }

  const formattedResult = formatSql(rawSql, { ...formatOptions, dialect });
  return {
    sql: formattedResult.formatted || rawSql,
    rawSql,
    dialect,
    optimizations,
  };
}
