#!/usr/bin/env node
/**
 * breakpoint-run — grow the perf fixture level by level and re-run
 * explain-check.mjs --json at each level to find WHERE each query breaks.
 *
 * "Broken" means exactly what perf:explain reports as FAIL: query error,
 * plan-shape violation (seq scan / missing required index), or median server
 * execution time over the query's budget.
 *
 * Ladder: PERF_SCALE = 1, 2, 4, ..., 320  ->  100k ... 32M orders.
 * fixture.mjs grows customers + orders (restaurants stay fixed, so
 * rows-per-restaurant grows too). A calibrated disk floor aborts the ladder
 * before the machine runs out of space.
 *
 * Output: scripts/perf/breakpoint-report.txt — per-level result matrix, the
 * first seed level at which each query broke, and survivors (queries that
 * structurally cannot break from seed growth) with the reason why.
 *
 * Prerequisites: same as pnpm perf:explain —
 *   docker compose up -d postgres
 *   $env:DATABASE_NAME='food_delivery_perf'; pnpm migration:run
 *
 * Usage: node scripts/perf/breakpoint-run.mjs   (roughly 1-3 hours)
 */
import 'dotenv/config';
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { meta, queries } from './queries.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE_SCRIPT = path.join(HERE, 'fixture.mjs');
const EXPLAIN_SCRIPT = path.join(HERE, 'explain-check.mjs');
const REPORT_PATH = path.join(HERE, 'breakpoint-report.txt');

const ORDERS_BASE = 100_000;
const SCALES = [1, 2, 4, 8, 16, 32, 64, 128, 256, 320];
const DISK_FLOOR_BYTES = 15 * 1024 ** 3;
const FALLBACK_BYTES_PER_ORDER = 1.5 * 1024;

/**
 * Why a query cannot break from seed growth alone — used for the survivors
 * section of the report (indexed point/paged reads stay O(rows-returned)).
 */
const SURVIVOR_REASON = {
  'order.findByRestaurantId':
    "reads one restaurant's rows and sorts them by COALESCE(placed_at, created_at) " +
    '(not index-served) — cost grows with orders-per-restaurant, so it only breaks ' +
    'near the top of the ladder',
  'order.getOrdersByCustomerId':
    'indexed (customer_id, created_at) range read stopped by LIMIT 15 — constant ' +
    'work at any volume',
  'dashboard.countOrdersPlacedInPeriod':
    'seq scan over the 30-day window (12.5% of the order table) — grows with total volume',
  'dashboard.countCancelledOrdersInPeriod':
    'seq scan over the 30-day window filtered on status — grows with total volume',
  'dashboard.aggregateOrderTotalsInPeriod':
    'COUNT+SUM over the 30-day window — reads every matching row, grows with total volume',
  'dashboard.findOrdersForTransactionReport':
    'fetches and sorts every row in the 30-day window (no LIMIT) — grows with total volume',
  'order.customerHasInProgressOrder':
    "indexed count over the fixture's fixed 2-day in-progress slice — bounded per " +
    'customer at any volume',
  'dashboard.countNotDeliveredOrdersPlacedInPeriod':
    'highly selective indexed count (restaurant_id + 30-day window + status) — the ' +
    'restaurant row lookup stays tiny at any volume',
  'cart.getCartWithItemsByCustomerId':
    'point lookup: one cart plus its items via UQ_cart_item_cart_id_item_id — constant work',
};

function fmtBytes(bytes) {
  return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
}

function fmtNum(value) {
  return value.toLocaleString('en-US');
}

function fmtMs(value) {
  return value == null ? '-' : `${value.toFixed(1)}ms`;
}

function truncate(text, max) {
  return text.length > max ? `${text.slice(0, max - 3)}...` : text;
}

function tail(text, lines = 6) {
  return String(text)
    .trim()
    .split('\n')
    .slice(-lines)
    .join(' | ');
}

/** Free bytes on the Windows system drive, or null when unavailable. */
function freeBytes() {
  if (process.platform !== 'win32') return null;
  const res = spawnSync(
    'powershell',
    ['-NoProfile', '-Command', '(Get-PSDrive C).Free'],
    { encoding: 'utf8' },
  );
  const value = Number(String(res.stdout ?? '').trim());
  return Number.isFinite(value) && value > 0 ? value : null;
}

function runNode(script, args = [], extraEnv = {}) {
  return spawnSync(process.execPath, [script, ...args], {
    env: { ...process.env, ...extraEnv },
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
}

function isCellFailed(cell) {
  return (
    cell.error !== null ||
    cell.violations.length > 0 ||
    cell.overBudget ||
    cell.medianMs === null
  );
}

function breakReason(cell) {
  if (cell.error !== null) return `query error: ${cell.error}`;
  const parts = [];
  if (cell.violations.length > 0) parts.push(`plan: ${cell.violations.join('; ')}`);
  if (cell.overBudget) {
    parts.push(`over budget: median ${fmtMs(cell.medianMs)} > ${cell.budgetMs}ms`);
  }
  return parts.join(' · ') || 'failed';
}

function cellDetail(cell) {
  if (cell.error !== null) return `error: ${cell.error}`;
  if (cell.violations.length > 0) return cell.violations.join('; ');
  if (cell.overBudget) return `over budget ${fmtMs(cell.medianMs)} > ${cell.budgetMs}ms`;
  return '-';
}

function buildReport(ctx) {
  const {
    levels,
    firstBreak,
    worst,
    stopReason,
    freeStart,
    freeEnd,
    skipped,
    startedAt,
    diskChecksAvailable,
    bytesPerOrder,
  } = ctx;

  const ids = queries.map((query) => query.id);
  const idWidth = Math.max(...ids.map((id) => id.length));
  const top = levels.length > 0 ? levels[levels.length - 1] : null;
  const survivors = queries.filter((query) => !firstBreak.has(query.id));
  const lines = [];
  const push = (line = '') => lines.push(line);

  push('QUERY BREAKPOINT REPORT');
  push('=======================');
  push(`Generated:      ${new Date().toISOString()}`);
  push(`Started:        ${startedAt.toISOString()}`);
  push('Driver:         scripts/perf/breakpoint-run.mjs');
  push(`Report file:    scripts/perf/${path.basename(REPORT_PATH)}`);
  push(`Database:       ${process.env.PERF_DATABASE_NAME ?? 'food_delivery_perf'}`);
  push(
    `Protocol:       ${meta.warmupRuns} warmup + ${meta.measuredRuns} measured runs per query, ` +
      'median server',
  );
  push(
    '                Execution Time from EXPLAIN (ANALYZE, BUFFERS); plan shape ' +
      'checked on every measured run.',
  );
  push(
    'Broken =        perf:explain FAIL: query error, plan-shape violation, or median over budget.',
  );
  push(
    `Ladder:         PERF_SCALE ${SCALES.join(', ')} -> ` +
      `${fmtNum(ORDERS_BASE)} ... ${fmtNum(ORDERS_BASE * SCALES[SCALES.length - 1])} orders`,
  );
  push(
    '                (customers + orders scale, restaurants fixed at 500, menus/carts ' +
      'scale with customers)',
  );
  push(`Stop reason:    ${stopReason}`);
  if (top !== null) {
    push(`Top level:      ${fmtNum(top.orders)} orders (PERF_SCALE=${top.scale})`);
  }
  push(
    `Result:         ${firstBreak.size} of ${queries.length} queries broke; ` +
      `${survivors.length} survived every level`,
  );
  if (freeStart !== null && freeEnd !== null) {
    push(
      `Free disk (C:): ${fmtBytes(freeStart)} -> ${fmtBytes(freeEnd)} ` +
        `(floor ${fmtBytes(DISK_FLOOR_BYTES)}, calibrated ${bytesPerOrder.toFixed(0)} B/order)`,
    );
  } else if (!diskChecksAvailable) {
    push('Free disk:      checks unavailable on this platform — ladder ran without a floor');
  }

  push();
  push('FIRST BREAK PER QUERY');
  push('=====================');
  if (firstBreak.size === 0) {
    push('  (no query broke at any level)');
  }
  for (const query of queries) {
    const entry = firstBreak.get(query.id);
    if (entry === undefined) continue;
    push();
    push(`  ${query.id}`);
    push(`    source:      ${query.source}`);
    push(`    budget:      ${query.budgetMs}ms`);
    push(
      `    first broke: ${fmtNum(entry.orders)} orders (PERF_SCALE=${entry.scale}) ` +
        `at ${entry.at}`,
    );
    push(
      `    last passed: ${
        entry.lastPassed !== null && entry.lastPassed !== undefined
          ? `${fmtNum(entry.lastPassed)} orders`
          : 'never — already broken at the baseline level'
      }`,
    );
    push(`    reason:      ${entry.reason}`);
  }

  push();
  push(
    `SURVIVORS — never broke through the top of the ladder ` +
      `(${top !== null ? `${fmtNum(top.orders)} orders` : 'n/a'})`,
  );
  push('='.repeat(72));
  if (survivors.length === 0) {
    push('  none — every query broke');
  }
  for (const query of survivors) {
    const observed = worst.get(query.id);
    push();
    push(`  ${query.id}  (budget ${query.budgetMs}ms)`);
    push(`    ${SURVIVOR_REASON[query.id] ?? 'no structural analysis recorded'}`);
    if (observed !== undefined) {
      push(
        `    worst observed median: ${fmtMs(observed.ms)} at ` +
          `${fmtNum(observed.orders)} orders`,
      );
    }
  }

  push();
  push('PER-LEVEL RESULTS');
  push('=================');
  for (const level of levels) {
    push();
    push(`PERF_SCALE=${level.scale} — ${fmtNum(level.orders)} orders (${level.at})`);
    push(
      `  fixture build ${level.buildSec.toFixed(1)}s` +
        (level.explainSec != null ? ` · checks ${level.explainSec.toFixed(1)}s` : '') +
        (level.freeBefore != null && level.freeAfter != null
          ? ` · disk ${fmtBytes(level.freeBefore)} -> ${fmtBytes(level.freeAfter)}`
          : ''),
    );
    if (level.fixtureError) {
      push(`  FIXTURE BUILD FAILED: ${level.fixtureError}`);
      continue;
    }
    if (level.explainError) {
      push(`  EXPLAIN COULD NOT RUN: ${level.explainError}`);
      continue;
    }
    push(
      `  ${'query'.padEnd(idWidth)}  ${'status'.padEnd(4)}  ${'median'.padEnd(9)}  ` +
        `${'budget'.padEnd(7)}  detail`,
    );
    push(
      `  ${'-'.repeat(idWidth)}  ${'-'.repeat(4)}  ${'-'.repeat(9)}  ` +
        `${'-'.repeat(7)}  ${'-'.repeat(30)}`,
    );
    for (const id of ids) {
      const cell = level.cells[id];
      const status = isCellFailed(cell) ? 'FAIL' : 'ok';
      push(
        `  ${id.padEnd(idWidth)}  ${status.padEnd(4)}  ${fmtMs(cell.medianMs).padEnd(9)}  ` +
          `${`${cell.budgetMs}ms`.padEnd(7)}  ${truncate(cellDetail(cell), 110)}`,
      );
    }
  }

  push();
  push('NOTES');
  push('=====');
  push(
    levels.length > 0
      ? `  levels attempted: ${levels.map((level) => fmtNum(level.orders)).join(', ')} orders`
      : '  levels attempted: none (failed before the first level completed)',
  );
  if (skipped.length > 0) {
    push(
      `  levels skipped:   ${skipped
        .map((scale) => fmtNum(ORDERS_BASE * scale))
        .join(', ')} orders (disk floor)`,
    );
  } else {
    push('  levels skipped:   none');
  }
  push('  fixture.mjs truncates in its own transaction, so peak disk = new data only.');
  push('  PERF_SCALE grows customers + orders; restaurants/menus stay fixed.');
  push(
    '  Medians come from a shared desktop — treat close calls (within ~20% of a ' +
      'budget) as indicative.',
  );
  push();
  push('End of report.');

  return `${lines.join('\n')}\n`;
}

function main() {
  const startedAt = new Date();
  const levels = [];
  const firstBreak = new Map();
  const lastPassed = new Map();
  const worst = new Map();
  let stopReason = 'ladder completed — every level attempted';
  let bytesPerOrder = FALLBACK_BYTES_PER_ORDER;
  const diskChecksAvailable = process.platform === 'win32';
  const freeStart = freeBytes();

  console.log(
    `Query breakpoint ladder — PERF_SCALE levels: ${SCALES.join(', ')} ` +
      `(100k -> ${fmtNum(ORDERS_BASE * SCALES[SCALES.length - 1])} orders)`,
  );

  try {
    for (const scale of SCALES) {
      const orders = ORDERS_BASE * scale;
      const freeBefore = freeBytes();

      // Disk floor: the previous level's data is released by the fixture's
      // truncate before the new data is written, so the level only needs the
      // DELTA between levels plus the floor to stay free afterwards.
      if (freeBefore !== null && levels.length > 0) {
        const prev = levels[levels.length - 1];
        const deltaOrders = orders - prev.orders;
        const needed = bytesPerOrder * deltaOrders + DISK_FLOOR_BYTES;
        if (freeBefore < needed) {
          stopReason =
            `disk floor: ${fmtNum(orders)} orders needs ~` +
            `${fmtBytes(bytesPerOrder * deltaOrders)} + ${fmtBytes(DISK_FLOOR_BYTES)} floor, ` +
            `only ${fmtBytes(freeBefore)} free — ladder stopped at ` +
            `${fmtNum(prev.orders)} orders`;
          console.log(`\nSTOP: ${stopReason}`);
          break;
        }
      }

      console.log(`\n=== PERF_SCALE=${scale} — ${fmtNum(orders)} orders ===`);

      const buildStart = Date.now();
      const fixture = runNode(FIXTURE_SCRIPT, [], { PERF_SCALE: String(scale) });
      const buildSec = (Date.now() - buildStart) / 1000;

      if (fixture.status !== 0) {
        const message = tail(fixture.stderr || fixture.stdout || 'unknown fixture failure');
        stopReason = `fixture build failed at PERF_SCALE=${scale} (${fmtNum(orders)} orders)`;
        levels.push({
          scale,
          orders,
          at: new Date().toISOString(),
          buildSec,
          explainSec: null,
          freeBefore,
          freeAfter: freeBytes(),
          cells: null,
          fixtureError: message,
          explainError: null,
        });
        console.log(`STOP: ${stopReason}: ${message}`);
        break;
      }
      console.log(`fixture built in ${buildSec.toFixed(1)}s`);

      const freeAfter = freeBytes();

      const explainStart = Date.now();
      const explain = runNode(EXPLAIN_SCRIPT, ['--json']);
      const explainSec = (Date.now() - explainStart) / 1000;

      if (explain.status === 2) {
        const message = tail(explain.stderr || explain.stdout || 'explain-check exit 2');
        stopReason = `explain-check cannot run at PERF_SCALE=${scale}`;
        levels.push({
          scale,
          orders,
          at: new Date().toISOString(),
          buildSec,
          explainSec,
          freeBefore,
          freeAfter,
          cells: null,
          fixtureError: null,
          explainError: message,
        });
        console.log(`STOP: ${stopReason}: ${message}`);
        break;
      }

      let data;
      try {
        data = JSON.parse(explain.stdout);
      } catch {
        const message = tail(
          explain.stderr || explain.stdout || `no output (exit ${explain.status})`,
        );
        stopReason = `explain-check produced no parseable JSON at PERF_SCALE=${scale}`;
        levels.push({
          scale,
          orders,
          at: new Date().toISOString(),
          buildSec,
          explainSec,
          freeBefore,
          freeAfter,
          cells: null,
          fixtureError: null,
          explainError: message,
        });
        console.log(`STOP: ${stopReason}: ${message}`);
        break;
      }

      const cells = {};
      const newlyBroken = [];
      for (const result of data.results) {
        const cell = {
          error: result.error,
          medianMs: result.medianMs,
          budgetMs: result.budgetMs,
          overBudget: result.overBudget,
          violations: result.violations,
        };
        cells[result.id] = cell;

        if (result.medianMs != null) {
          const observed = worst.get(result.id);
          if (observed === undefined || result.medianMs > observed.ms) {
            worst.set(result.id, { ms: result.medianMs, orders });
          }
        }

        if (result.status === 'FAIL') {
          if (!firstBreak.has(result.id)) {
            firstBreak.set(result.id, {
              orders,
              scale,
              at: new Date().toISOString(),
              reason: breakReason(cell),
              lastPassed: lastPassed.get(result.id) ?? null,
            });
            newlyBroken.push(result.id);
          }
        } else {
          lastPassed.set(result.id, orders);
        }
      }

      // Calibrate bytes/order from the delta between levels (cancels the fixed
      // menu/user overhead). Only trust deltas of >= 1M orders — smaller ones
      // are noise-dominated.
      if (freeBefore !== null && freeAfter !== null && levels.length > 0) {
        const deltaOrders = orders - levels[levels.length - 1].orders;
        const deltaBytes = freeBefore - freeAfter;
        if (deltaOrders >= 1_000_000 && deltaBytes > 0) {
          bytesPerOrder = Math.min(
            Math.max(deltaBytes / deltaOrders, 512),
            16 * 1024,
          );
        }
      }

      levels.push({
        scale,
        orders,
        at: new Date().toISOString(),
        buildSec,
        explainSec,
        freeBefore,
        freeAfter,
        cells,
        fixtureError: null,
        explainError: null,
      });

      console.log(
        `checks: ${data.failed}/${data.total} FAIL in ${explainSec.toFixed(1)}s` +
          (freeBefore != null && freeAfter != null
            ? ` · disk ${fmtBytes(freeBefore)} -> ${fmtBytes(freeAfter)}`
            : ''),
      );
      for (const id of newlyBroken) {
        console.log(`  first break: ${id} — ${firstBreak.get(id).reason}`);
      }

      if (data.failed === data.total) {
        stopReason = `all ${data.total} queries broke`;
        console.log(`\nSTOP: ${stopReason}`);
        break;
      }
    }
  } catch (error) {
    stopReason = `driver error: ${error.stack ?? error.message}`;
    console.error(error);
  }

  const freeEnd = freeBytes();
  const skipped = SCALES.filter(
    (scale) => !levels.some((level) => level.scale === scale),
  );

  const report = buildReport({
    levels,
    firstBreak,
    worst,
    stopReason,
    freeStart,
    freeEnd,
    skipped,
    startedAt,
    diskChecksAvailable,
    bytesPerOrder,
  });
  writeFileSync(REPORT_PATH, report, 'utf8');

  console.log(`\nReport written: ${REPORT_PATH}`);
  console.log(`Stop reason: ${stopReason}`);
  console.log(
    `First breaks: ${firstBreak.size}/${queries.length} queries · ` +
      `survivors: ${queries.length - firstBreak.size}`,
  );
}

main();
