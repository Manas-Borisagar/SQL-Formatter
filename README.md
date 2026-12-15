# SQL Formatter

**Project by Manas Borisagar** · Live URL: [https://sql-formatter.pages.dev/](https://sql-formatter.pages.dev/)

A zero-backend, 100% client-side **SQL Formatter & Query Intelligence Studio** built with React 19, Vite, CodeMirror 6, `sql-formatter`, React Flow (`@xyflow/react`), Framer Motion, and `sql.js` (WebAssembly SQLite).

## Key Features

- **Multi-Dialect Formatting (`sql-formatter`):** Supports PostgreSQL, MySQL / MariaDB, MS SQL Server (T-SQL), SQLite, Google BigQuery, Snowflake, Oracle PL/SQL, Amazon Redshift, DuckDB, Spark / Hive SQL, IBM Db2, and ANSI Standard SQL.
- **CodeMirror 6 SQL Editors:** Dialect-aware syntax highlighting, line numbers, soft word wrapping, inline lint squiggles/gutter markers, `Ctrl/Cmd + Enter` formatting, and drag-and-drop `.sql` / `.ddl` / `.txt` upload (up to 512 KB).
- **Formatting Controls & Minifier:** Expanded, DBA River Align (`tabularRight`), and Compact layouts; UPPER/lower/Title/Preserve casing; 2/4-space/Tab indentation; trailing/leading commas; `AND/OR` newline placement; parenthesis spacing; comment stripping; and one-click SQL minification.
- **Optimized SQL Query Generator:** Guided modal to build single-table, multi-table `JOIN`, `GROUP BY`, Top-N Window CTE, `UPSERT`, `UPDATE`, and `DELETE` queries with explicit column lists, optional filters, and dialect-native bound parameters.
- **Animated Query Plan & X-Ray (`@xyflow/react` + Framer Motion):** Draws connecting SVG pipeline arrows on format and animates logical database execution order (`FROM` → `WHERE` → `GROUP BY` → `HAVING` → `WINDOW` → `SELECT` → `ORDER BY` → `LIMIT`) alongside a draggable React Flow table/CTE graph.
- **SQL Health Audit & Plain-English Explainer:** Scores query health (`0–100`), flags security hazards (`DELETE`/`UPDATE` without `WHERE`, `OR 1=1`, `SLEEP`) and performance issues (`SELECT *`, leading-wildcard `LIKE`, `NOT IN (SELECT ...)`, `ORDER BY RAND()`), provides concrete fix recommendations, and summarizes queries in plain English.
- **Interactive Diff Slider & Multi-Language Export:** Draggable Before/After Diff curtain + line diff, and safely escaped code export in JavaScript, TypeScript, Python, Java, PHP, Go, Rust, JSON, and Markdown.
- **In-Browser SQL Playground (`sql.js` WASM):** Execute SQL queries directly in the browser against preloaded sample tables (`users`, `products`, `orders`, `employees`) with execution timing and CSV export.
- **Productivity & Protection:** `Cmd/Ctrl + K` Command Palette, 3 themes (`Graphite`, `Espresso`, `Paper`), resizable split partitions, `localStorage` history/saved snippets, URL hash sharing (`#sf=...`), and 3-layer Refresh Guard (`beforeunload`, reload shortcut guard, auto-saved draft).

## Local Development

```bash
npm install
npm run dev
```

## Build & Lint

```bash
npm run lint
npm run build
```
