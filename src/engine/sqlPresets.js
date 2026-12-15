/**
 * Curated SQL Presets showcasing Multi-Dialect Formatting, CTEs, Window Functions, DDL,
 * Messy Minified Queries, and a Security Audit sample for Query Doctor.
 */

export const SQL_PRESETS = [
  {
    id: 'messy-ecommerce',
    name: 'Messy Minified Cohort (Try Beautify!)',
    dialect: 'postgresql',
    tag: 'Beautify Demo',
    description: 'Compressed, unreadable analytics query with CTEs, window functions, and JSONB.',
    sql: `with active_orgs as (select o.id as org_id, o.name, o.plan_tier, o.created_at from organizations o where o.status = 'active' and o.deleted_at is null), monthly_revenue as (select s.org_id, date_trunc('month', s.billed_at) as billing_month, sum(s.amount_cents)/100.0 as revenue_usd, count(distinct s.invoice_id) as invoice_count from subscriptions s inner join active_orgs ao on ao.org_id = s.org_id where s.billed_at >= current_date - interval '12 months' and s.refunded = false group by s.org_id, date_trunc('month', s.billed_at)) select ao.org_id, ao.name, ao.plan_tier, mr.billing_month, mr.revenue_usd, lag(mr.revenue_usd) over (partition by ao.org_id order by mr.billing_month) as prev_month_usd, case when mr.revenue_usd >= 5000 then 'enterprise' when mr.revenue_usd >= 1000 then 'growth' else 'starter' end as revenue_segment from active_orgs ao left join monthly_revenue mr on mr.org_id = ao.org_id where mr.revenue_usd > 0 order by mr.billing_month desc, mr.revenue_usd desc limit 50;`,
  },
  {
    id: 'recursive-org',
    name: 'Recursive CTE Hierarchy',
    dialect: 'postgresql',
    tag: 'CTE Graph',
    description: 'Multi-level employee reporting tree using WITH RECURSIVE and path arrays.',
    sql: `WITH RECURSIVE org_tree AS (
SELECT e.employee_id, e.full_name, e.manager_id, 1 AS depth, ARRAY[e.employee_id] AS path_ids
FROM employees e WHERE e.manager_id IS NULL
UNION ALL
SELECT child.employee_id, child.full_name, child.manager_id, parent.depth + 1, parent.path_ids || child.employee_id
FROM employees child INNER JOIN org_tree parent ON child.manager_id = parent.employee_id WHERE NOT (child.employee_id = ANY(parent.path_ids)) AND parent.depth < 10
)
SELECT t.employee_id, t.full_name, t.depth, d.department_name FROM org_tree t LEFT JOIN departments d ON d.manager_id = t.employee_id ORDER BY t.depth ASC, t.full_name ASC;`,
  },
  {
    id: 'security-nightmare',
    name: 'Query Doctor Audit Demo',
    dialect: 'mysql',
    tag: 'Security & Perf',
    description: 'Intentional anti-patterns & security hazards so you can see Query Doctor catch them live.',
    sql: `-- Warning: contains intentional anti-patterns for Query Doctor inspection
SELECT * FROM users u, orders o WHERE u.email LIKE '%@gmail.com' OR 1 = 1 AND u.id NOT IN (SELECT user_id FROM banned_accounts) ORDER BY RAND();
DELETE FROM audit_logs;`,
  },
  {
    id: 'ddl-schema',
    name: 'Production DDL & Constraints',
    dialect: 'postgresql',
    tag: 'Schema DDL',
    description: 'Multi-statement PostgreSQL schema migration with UUIDs, JSONB, and foreign keys.',
    sql: `CREATE TABLE IF NOT EXISTS ledger_entries (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), account_id BIGINT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, entry_type VARCHAR(24) NOT NULL, amount_minor BIGINT NOT NULL CHECK (amount_minor <> 0), metadata JSONB NOT NULL DEFAULT '{}'::jsonb, created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP);
INSERT INTO ledger_entries (account_id, entry_type, amount_minor, metadata) VALUES (1042, 'CREDIT', 25000, '{"source":"stripe"}') ON CONFLICT (id) DO NOTHING RETURNING id, created_at;`,
  },
  {
    id: 'tsql-window',
    name: 'MS SQL Server Window & TOP',
    dialect: 'tsql',
    tag: 'MS SQL',
    description: 'MS SQL Server pipeline using [brackets], TOP (N), COALESCE, and window ranking.',
    sql: `SELECT TOP (25) c.[CustomerId], c.[CompanyName], COUNT(o.[OrderId]) AS TotalOrders, COALESCE(SUM(o.[Subtotal]), 0) AS LifetimeValue, DENSE_RANK() OVER (PARTITION BY c.[Region] ORDER BY SUM(o.[Subtotal]) DESC) AS RegionRank FROM [dbo].[Customers] c WITH (NOLOCK) LEFT OUTER JOIN [dbo].[Orders] o WITH (NOLOCK) ON o.[CustomerId] = c.[CustomerId] AND o.[Status] <> 'CANCELLED' WHERE c.[IsActive] = 1 GROUP BY c.[CustomerId], c.[CompanyName], c.[Region] HAVING SUM(o.[Subtotal]) > 1000 ORDER BY LifetimeValue DESC;`,
  },
];
