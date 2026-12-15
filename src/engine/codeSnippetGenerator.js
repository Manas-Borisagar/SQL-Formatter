/**
 * Safe Multi-Language Code Snippet Generator.
 * Escapes all string delimiters & interpolation markers to prevent code injection.
 */

export const SNIPPET_LANGUAGES = [
  { id: 'javascript', label: 'JavaScript', ext: 'js' },
  { id: 'typescript', label: 'TypeScript', ext: 'ts' },
  { id: 'python', label: 'Python', ext: 'py' },
  { id: 'java', label: 'Java', ext: 'java' },
  { id: 'php', label: 'PHP', ext: 'php' },
  { id: 'go', label: 'Go', ext: 'go' },
  { id: 'rust', label: 'Rust', ext: 'rs' },
  { id: 'json', label: 'JSON', ext: 'json' },
  { id: 'markdown', label: 'Markdown', ext: 'md' },
];

function escapeBackticksAndInterpolation(str) {
  return str.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${');
}

export function generateCodeSnippet(sql, language = 'javascript', dialect = 'postgresql') {
  const cleanSql = (sql || '').trim();
  if (!cleanSql) return '// Format a SQL query first to generate code snippets.';

  switch (language) {
    case 'javascript': {
      const escaped = escapeBackticksAndInterpolation(cleanSql);
      const indented = escaped
        .split('\n')
        .map((line) => `  ${line}`)
        .join('\n');
      return `// Dialect: ${dialect} — Always pass values as bound parameters\nconst sql = \`\n${indented}\n\`;\n\n// const result = await db.query(sql, params);`;
    }

    case 'typescript': {
      const escaped = escapeBackticksAndInterpolation(cleanSql);
      const indented = escaped
        .split('\n')
        .map((line) => `  ${line}`)
        .join('\n');
      return `// Dialect: ${dialect} — Always pass values via bound parameters\nconst query: string = /* sql */ \`\n${indented}\n\`;\n\n// const { rows } = await pool.query<Record<string, unknown>>(query, params);`;
    }

    case 'python': {
      const escaped = cleanSql.replace(/\\/g, '\\\\').replace(/"""/g, '\\"\\"\\"');
      const indented = escaped
        .split('\n')
        .map((line) => `    ${line}`)
        .join('\n');
      return `# Dialect: ${dialect} — Use parameterized execution (never f-strings!)\nQUERY = """\n${indented}\n"""\n\n# cursor.execute(QUERY, params)\n# rows = cursor.fetchall()`;
    }

    case 'php': {
      // PHP Nowdoc (<<<'SQL') does not interpolate $variables or backslashes!
      // Guard against accidental closing marker inside SQL text.
      let marker = 'SQL';
      while (cleanSql.includes(marker)) {
        marker += '_Q';
      }
      return `<?php\n// Dialect: ${dialect} — Execute via prepared statements\n$sql = <<<'${marker}'\n${cleanSql}\n${marker};\n\n// $stmt = $pdo->prepare($sql);\n// $stmt->execute($params);`;
    }

    case 'go': {
      const safeRaw = cleanSql.replace(/`/g, '` + "`" + `');
      return `package repository\n\n// Dialect: ${dialect}\nconst query = \`\n${safeRaw}\n\`\n\n// rows, err := db.QueryContext(ctx, query, args...)`;
    }

    case 'rust': {
      let hashes = '#';
      while (cleanSql.includes(`"${hashes}`)) {
        hashes += '#';
      }
      return `// Dialect: ${dialect}\nlet query = r${hashes}"\n${cleanSql}\n"${hashes};\n\n// let rows = sqlx::query(query).fetch_all(&pool).await?;`;
    }

    case 'java': {
      const escaped = cleanSql.replace(/"""/g, '\\"\\"\\"');
      const indented = escaped
        .split('\n')
        .map((line) => `        ${line}`)
        .join('\n');
      return `// Dialect: ${dialect}\nString sql = """\n${indented}\n        """;\n\n// try (PreparedStatement stmt = conn.prepareStatement(sql)) { ... }`;
    }

    case 'json':
      return JSON.stringify(
        {
          dialect,
          lineCount: cleanSql.split('\n').length,
          query: cleanSql,
        },
        null,
        2,
      );

    case 'markdown':
      return `### SQL Query (${dialect})\n\n\`\`\`sql\n${cleanSql.replace(/```/g, '`\\`\\`')}\n\`\`\`\n`;

    default:
      return cleanSql;
  }
}
