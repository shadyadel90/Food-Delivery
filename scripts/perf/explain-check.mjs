#!/usr/bin/env node
/**
 * perf:explain — run every query in queries.mjs under
 * `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)` against the fixture database and
 * assert BOTH:
 *   1. plan shape  — no seq scan on guarded tables / a required index is used
 *   2. time budget — median server execution time stays under budgetMs
 *
 * Run protocol: 2 warmup runs (discarded) + 5 measured runs, median compared.
 * Time metric is Postgres' "Execution Time" (server-side, excludes network).
 * Plan shape is checked on every measured run; all must pass.
 *
 * Exit code: 0 all green · 1 any failure · 2 cannot run (no fixture/db).
 *
 * --json prints a machine-readable result block instead of the table
 * (consumed by scripts/perf/breakpoint-run.mjs); exit codes are unchanged.
 *
 * --plans [id ...] captures the DIAGNOSIS artifact instead: for each query id
 * (default: every query) it runs one warmup + one EXPLAIN (ANALYZE, BUFFERS),
 * prints the text plan and writes it to scripts/perf/plans/<orders>-<id>.txt.
 * Used by the diagnose step of the loop below; see scripts/perf/diagnosis.md.
 *
 * Failure loop (see README "Query performance tests"):
 *   detect (this script) -> diagnose (--plans, record in diagnosis.md) ->
 *   fix (index via TypeORM migration) -> verify (re-run) -> guard (CI/local).
 */
import 'dotenv/config';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { meta, queries } from './queries.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PLANS_DIR = path.join(HERE, 'plans');
const DB_NAME = process.env.PERF_DATABASE_NAME ?? 'food_delivery_perf';
const JSON_OUTPUT = process.argv.includes('--json');

/** Query ids requested by `--plans [id ...]`, or null when the flag is absent. */
function plansRequest() {
  const index = process.argv.indexOf('--plans');
  if (index === -1) return null;
  const ids = [];
  for (const arg of process.argv.slice(index + 1)) {
    if (arg.startsWith('--')) break;
    ids.push(arg);
  }
  return ids.length > 0 ? ids : queries.map((query) => query.id);
}
const PLANS_IDS = plansRequest();

function resolveParam(param) {
  if (param !== null && typeof param === 'object') {
    if (typeof param.daysAgo === 'number') {
      return new Date(Date.now() - param.daysAgo * 86_400_000).toISOString();
    }
    if (param.now === true) {
      return new Date().toISOString();
    }
  }
  return param;
}

/** Depth-first walk of the EXPLAIN JSON tree, collecting shape facts. */
function collectPlanFacts(root) {
  const seqTables = new Set();
  const indexes = new Set();
  const stack = [root];
  while (stack.length > 0) {
    const node = stack.pop();
    if (node['Node Type'] === 'Seq Scan' && node['Relation Name']) {
      seqTables.add(node['Relation Name']);
    }
    if (node['Index Name']) {
      indexes.add(node['Index Name']);
    }
    for (const child of node.Plans ?? []) {
      stack.push(child);
    }
  }
  return { seqTables: [...seqTables], indexes: [...indexes] };
}

function planViolations(rule, facts) {
  const violations = [];
  if (!rule.allowSeqScan && Array.isArray(rule.noSeqScan)) {
    const bad = facts.seqTables.filter((table) => rule.noSeqScan.includes(table));
    if (bad.length > 0) {
      violations.push(`seq scan on ${bad.join(', ')}`);
    }
  }
  if (rule.requireIndex && !facts.indexes.includes(rule.requireIndex)) {
    const used = facts.indexes.length > 0 ? facts.indexes.join(', ') : 'none';
    violations.push(
      `required index ${rule.requireIndex} not in plan (indexes used: ${used})`,
    );
  }
  return violations;
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function fmtMs(value) {
  return `${value.toFixed(1)}ms`;
}

/**
 * Diagnosis mode: one warmup + one EXPLAIN (ANALYZE, BUFFERS) per requested
 * query, printed in full and saved under scripts/perf/plans/ as the evidence
 * artifact referenced by scripts/perf/diagnosis.md.
 * Returns the number of queries that could not be captured (exit 1 signal).
 */
async function capturePlans(client, ids, orders) {
  let failed = 0;
  const selected = [];

  for (const id of ids) {
    const query = queries.find((candidate) => candidate.id === id);
    if (query === undefined) {
      console.error(`Unknown query id "${id}".`);
      failed += 1;
      continue;
    }
    selected.push(query);
  }
  if (failed > 0) {
    console.error(`Valid ids:\n  ${queries.map((q) => q.id).join('\n  ')}`);
  }

  mkdirSync(PLANS_DIR, { recursive: true });

  for (const query of selected) {
    const params = query.params.map(resolveParam);
    let rows = null;

    try {
      await client.query(`EXPLAIN (ANALYZE, BUFFERS) ${query.sql}`, params); // warmup
      const capture = await client.query(`EXPLAIN (ANALYZE, BUFFERS) ${query.sql}`, params);
      rows = capture.rows;
    } catch (queryError) {
      console.error(`[${query.id}] EXPLAIN failed: ${queryError.message}`);
      failed += 1;
      continue;
    }

    const plan = rows.map((row) => row['QUERY PLAN']).join('\n');
    const fileName = `${orders}-${query.id}.txt`;
    const document = [
      `${query.id} — EXPLAIN (ANALYZE, BUFFERS)`,
      `source:     ${query.source}`,
      `budget:     ${query.budgetMs}ms`,
      `why:        ${query.why}`,
      `captured:   ${new Date().toISOString()}`,
      `database:   ${DB_NAME} (${orders.toLocaleString('en-US')} orders)`,
      '',
      plan,
      '',
    ].join('\n');

    writeFileSync(path.join(PLANS_DIR, fileName), document, 'utf8');
    console.log(`\n${'-'.repeat(72)}\n${document}saved: scripts/perf/plans/${fileName}`);
  }

  return failed;
}

async function main() {
  const client = new pg.Client({
    host: process.env.DATABASE_HOST ?? 'localhost',
    port: Number(process.env.DATABASE_PORT ?? 5433),
    user: process.env.DATABASE_USER ?? 'food_delivery',
    password: process.env.DATABASE_PASSWORD ?? 'food_delivery',
    database: DB_NAME,
  });

  try {
    await client.connect();
  } catch (error) {
    console.error(
      `Cannot connect to database "${DB_NAME}".\n` +
        'Is Docker Postgres up and the fixture built?\n' +
        '  docker compose up -d postgres\n' +
        '  pnpm perf:fixture',
    );
    console.error(error.message);
    process.exit(2);
  }

  // --- guard: refuse to "pass" against an unfilled fixture -------------------
  const { rows: volumeRows } = await client.query(
    'SELECT count(*)::int AS orders FROM "order"',
  );
  const orders = volumeRows[0].orders;
  if (orders < meta.minOrders) {
    console.error(
      `Refusing to run: only ${orders} orders in "${DB_NAME}" ` +
        `(need >= ${meta.minOrders}).\nBuild the fixture first:  pnpm perf:fixture`,
    );
    await client.end();
    process.exit(2);
  }

  // Fresh statistics so the planner sees current volume (cheap, ~1s).
  await client.query('ANALYZE');

  // --- diagnosis mode: capture text plans as the diagnose-step artifact -----
  if (PLANS_IDS !== null) {
    console.log(
      `Plan capture — ${DB_NAME} (${orders.toLocaleString('en-US')} orders), ` +
        `${PLANS_IDS.length} quer${PLANS_IDS.length === 1 ? 'y' : 'ies'} requested.\n`,
    );
    const failed = await capturePlans(client, PLANS_IDS, orders);
    await client.end();
    if (failed > 0) {
      console.error(`\n${failed} quer${failed === 1 ? 'y' : 'ies'} could not be captured.`);
      process.exit(1);
    }
    console.log('\nPlan capture complete.');
    process.exit(0);
  }

  // Index-existence hints used in the diagnosis section below.
  const { rows: indexRows } = await client.query(
    `SELECT indexname FROM pg_indexes WHERE schemaname = 'public'`,
  );
  const existingIndexes = new Set(indexRows.map((row) => row.indexname));

  if (!JSON_OUTPUT) {
    console.log(
      `Query performance report — ${DB_NAME} (${orders.toLocaleString('en-US')} orders)\n` +
        `Protocol: ${meta.warmupRuns} warmup + ${meta.measuredRuns} measured, ` +
        'median of server Execution Time; plan shape checked on every measured run.\n',
    );
  }

  const results = [];

  for (const query of queries) {
    const params = query.params.map(resolveParam);
    const times = [];
    const violations = new Set();
    let lastDoc = null;
    let error = null;

    try {
      for (let run = 0; run < meta.warmupRuns + meta.measuredRuns; run++) {
        const explain = `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${query.sql}`;
        const { rows } = await client.query(explain, params);
        const doc = rows[0]['QUERY PLAN'][0];
        lastDoc = doc;
        if (run >= meta.warmupRuns) {
          times.push(doc['Execution Time']);
          const facts = collectPlanFacts(doc.Plan);
          for (const violation of planViolations(query.plan, facts)) {
            violations.add(violation);
          }
        }
      }
    } catch (queryError) {
      error = queryError.message;
    }

    const rootPlan = lastDoc?.Plan ?? {};
    results.push({
      query,
      error,
      medianMs: times.length > 0 ? median(times) : null,
      violations: [...violations],
      buffers: {
        hit: rootPlan['Shared Hit Blocks'] ?? 0,
        read: rootPlan['Shared Read Blocks'] ?? 0,
      },
      overBudget:
        times.length > 0 && median(times) > query.budgetMs,
    });
  }

  await client.end();

  const isFailed = (result) =>
    result.error !== null ||
    result.violations.length > 0 ||
    result.overBudget ||
    result.medianMs === null;
  const failed = results.filter(isFailed);

  // --- machine-readable output (breakpoint-run.mjs) --------------------------
  if (JSON_OUTPUT) {
    console.log(
      JSON.stringify(
        {
          database: DB_NAME,
          orders,
          protocol: { warmupRuns: meta.warmupRuns, measuredRuns: meta.measuredRuns },
          results: results.map((result) => ({
            id: result.query.id,
            source: result.query.source,
            status: isFailed(result) ? 'FAIL' : 'ok',
            medianMs: result.medianMs,
            budgetMs: result.query.budgetMs,
            overBudget: result.overBudget,
            violations: result.violations,
            error: result.error,
          })),
          failed: failed.length,
          total: results.length,
        },
        null,
        2,
      ),
    );
    process.exit(failed.length === 0 ? 0 : 1);
  }

  // --- report ----------------------------------------------------------------
  const header = ['status', 'median', 'budget', 'plan', 'buffers', 'query'];
  const rows = results.map((result) => {
    const failedResult = isFailed(result);
    return [
      failedResult ? 'FAIL' : 'ok',
      result.error !== null ? 'error' : fmtMs(result.medianMs ?? NaN),
      `${result.query.budgetMs}ms`,
      result.error !== null
        ? '-'
        : result.violations.length > 0
          ? 'VIOLATED'
          : 'ok',
      `h${result.buffers.hit}/r${result.buffers.read}`,
      result.query.id,
    ];
  });

  const widths = header.map((title, col) =>
    Math.max(title.length, ...rows.map((row) => row[row.length - 1].length && row[col].length)),
  );
  const line = (cells) =>
    cells.map((cell, col) => cell.padEnd(widths[col])).join('  ');

  console.log(line(header));
  console.log(widths.map((width) => '-'.repeat(width)).join('  '));
  for (const row of rows) {
    console.log(line(row));
  }

  if (failed.length === 0) {
    console.log(`\nAll ${results.length} queries pass plan-shape and time budgets.`);
    process.exit(0);
  }

  console.log(`\n${failed.length}/${results.length} queries FAILED.`);
  console.log('Failure loop: detect -> diagnose -> fix -> verify -> guard (README).\n');

  for (const result of failed) {
    console.log(`[${result.query.id}]  ${result.query.source}`);
    console.log(`  why this query is risky: ${result.query.why}`);
    if (result.error !== null) {
      console.log(`  ERROR: ${result.error}`);
    }
    if (result.medianMs !== null) {
      const verdict = result.overBudget ? 'OVER BUDGET' : 'within budget';
      console.log(
        `  time: median ${fmtMs(result.medianMs)} vs budget ` +
          `${result.query.budgetMs}ms — ${verdict}`,
      );
    }
    for (const violation of result.violations) {
      console.log(`  plan: ${violation}`);
      if (
        result.query.plan.requireIndex &&
        !existingIndexes.has(result.query.plan.requireIndex)
      ) {
        console.log(
          `  hint: index ${result.query.plan.requireIndex} does not exist in ` +
            'the schema — add it with a TypeORM migration (same PR as the entity @Index).',
        );
      }
    }
    console.log('');
  }

  process.exit(1);
}

main().catch((error) => {
  console.error(error);
  process.exit(2);
});
