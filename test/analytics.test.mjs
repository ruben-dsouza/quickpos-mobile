import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const testState = {
  sqlite: null,
  queries: [],
};

globalThis.__quickposSqliteMock = {
  openDatabaseSync() {
    return {
      execSync(sql) {
        testState.sqlite.exec(sql);
      },
      runSync(sql, params = []) {
        return testState.sqlite.prepare(sql).run(...params);
      },
      getFirstSync(sql, params = []) {
        testState.queries.push({ method: "getFirstSync", sql });
        return testState.sqlite.prepare(sql).get(...params) ?? null;
      },
      getAllSync(sql, params = []) {
        testState.queries.push({ method: "getAllSync", sql });
        return testState.sqlite.prepare(sql).all(...params);
      },
    };
  },
};

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "expo-sqlite") {
      return { url: "mock:expo-sqlite", shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === "mock:expo-sqlite") {
      return {
        format: "module",
        shortCircuit: true,
        source: `export const openDatabaseSync = (...args) => globalThis.__quickposSqliteMock.openDatabaseSync(...args);`,
      };
    }
    if (url.endsWith("/lib/db.ts")) {
      return {
        format: "module-typescript",
        shortCircuit: true,
        source: readFileSync(fileURLToPath(url), "utf8"),
      };
    }
    return nextLoad(url, context);
  },
});

const { getTodayAnalytics, initDatabase } = await import("../lib/db.ts");

function runLegacyTodayAnalytics(sqlite) {
  const rawSummary = sqlite
    .prepare(
      "SELECT COALESCE(SUM(total), 0) as revenue, COUNT(*) as orders FROM orders WHERE date(created_at) = date('now', 'localtime')"
    )
    .get();
  const rawSplit = sqlite
    .prepare(
      "SELECT payment_mode, COALESCE(SUM(total), 0) as total FROM orders WHERE date(created_at) = date('now', 'localtime') GROUP BY payment_mode"
    )
    .all();

  return {
    summary: { revenue: rawSummary.revenue, orders: rawSummary.orders },
    split: rawSplit.map((row) => ({
      payment_mode: row.payment_mode,
      total: row.total,
    })),
  };
}

function getLocalDateStrings(sqlite) {
  return sqlite
    .prepare(
      `SELECT
        date('now', 'localtime', '-1 day') AS yesterday,
        date('now', 'localtime') AS today,
        date('now', 'localtime', '+1 day') AS tomorrow`
    )
    .get();
}

function insertOrder(sqlite, { table = "T1", total, paymentMode = "UPI", createdAt }) {
  sqlite
    .prepare(
      `INSERT INTO orders (table_label, subtotal, gst_amount, total, payment_mode, created_at)
       VALUES (?, ?, 0, ?, ?, ?)`
    )
    .run(table, total, total, paymentMode, createdAt);
}

describe("orders covering index and getTodayAnalytics", () => {
  beforeEach(() => {
    testState.sqlite = new DatabaseSync(":memory:");
    testState.queries = [];
  });

  afterEach(() => {
    testState.sqlite.close();
    testState.sqlite = null;
  });

  it("uses covering index idx_orders_created_at_mode_total in a single query without SCAN orders", () => {
    initDatabase();
    const { yesterday, today } = getLocalDateStrings(testState.sqlite);
    insertOrder(testState.sqlite, { total: 100, paymentMode: "UPI", createdAt: `${yesterday} 14:00:00` });
    insertOrder(testState.sqlite, { total: 250, paymentMode: "UPI", createdAt: `${today} 11:30:00` });
    insertOrder(testState.sqlite, { total: 75, paymentMode: "CASH", createdAt: `${today} 12:15:00` });

    testState.queries = [];
    getTodayAnalytics();

    assert.equal(testState.queries.length, 1, "getTodayAnalytics should execute exactly one SQL query");
    assert.equal(testState.queries[0].method, "getAllSync");

    const planRows = testState.sqlite
      .prepare(`EXPLAIN QUERY PLAN ${testState.queries[0].sql}`)
      .all();
    const planText = planRows.map((row) => row.detail).join("\n");

    assert.match(
      planText,
      /SEARCH orders USING COVERING INDEX idx_orders_created_at_mode_total/,
      `Expected covering index search in query plan, got:\n${planText}`
    );
    assert.doesNotMatch(
      planText,
      /SCAN orders\b/,
      `Expected no full-table scan in query plan, got:\n${planText}`
    );
  });

  it("returns empty summary and split parity on empty days", () => {
    initDatabase();

    const emptyResult = getTodayAnalytics();
    const legacyEmpty = runLegacyTodayAnalytics(testState.sqlite);
    assert.deepStrictEqual(emptyResult, {
      summary: { revenue: 0, orders: 0 },
      split: [],
    });
    assert.deepStrictEqual(emptyResult, legacyEmpty);

    const { yesterday, tomorrow } = getLocalDateStrings(testState.sqlite);
    insertOrder(testState.sqlite, { total: 150, paymentMode: "UPI", createdAt: `${yesterday} 20:00:00` });
    insertOrder(testState.sqlite, { total: 300, paymentMode: "CASH", createdAt: `${tomorrow} 09:00:00` });

    const nonTodayResult = getTodayAnalytics();
    const legacyNonToday = runLegacyTodayAnalytics(testState.sqlite);
    assert.deepStrictEqual(nonTodayResult, {
      summary: { revenue: 0, orders: 0 },
      split: [],
    });
    assert.deepStrictEqual(nonTodayResult, legacyNonToday);
  });

  it("matches legacy analytics output for mixed payment modes", () => {
    initDatabase();
    const { yesterday, today } = getLocalDateStrings(testState.sqlite);

    insertOrder(testState.sqlite, { total: 500, paymentMode: "UPI", createdAt: `${yesterday} 18:45:00` });
    insertOrder(testState.sqlite, { total: 120.5, paymentMode: "UPI", createdAt: `${today} 09:15:00` });
    insertOrder(testState.sqlite, { total: 80.25, paymentMode: "CASH", createdAt: `${today} 10:30:00` });
    insertOrder(testState.sqlite, { total: 210.5, paymentMode: "UPI", createdAt: `${today} 13:05:00` });
    insertOrder(testState.sqlite, { total: 45.75, paymentMode: "CASH", createdAt: `${today} 15:20:00` });
    insertOrder(testState.sqlite, { total: 300, paymentMode: "CARD", createdAt: `${today} 16:40:00` });

    const actual = getTodayAnalytics();
    const legacy = runLegacyTodayAnalytics(testState.sqlite);

    assert.deepStrictEqual(actual, legacy);
    assert.deepStrictEqual(actual.summary, { revenue: 757, orders: 5 });
    assert.deepStrictEqual(actual.split, [
      { payment_mode: "CARD", total: 300 },
      { payment_mode: "CASH", total: 126 },
      { payment_mode: "UPI", total: 331 },
    ]);
  });

  it("matches legacy analytics output at midnight boundary timestamps", () => {
    initDatabase();
    const { yesterday, today, tomorrow } = getLocalDateStrings(testState.sqlite);

    insertOrder(testState.sqlite, { total: 999, paymentMode: "UPI", createdAt: `${yesterday} 23:59:59` });
    insertOrder(testState.sqlite, { total: 40, paymentMode: "CASH", createdAt: `${today} 00:00:00` });
    insertOrder(testState.sqlite, { total: 60, paymentMode: "UPI", createdAt: `${today} 12:00:00` });
    insertOrder(testState.sqlite, { total: 100, paymentMode: "UPI", createdAt: `${today} 23:59:59` });
    insertOrder(testState.sqlite, { total: 888, paymentMode: "CASH", createdAt: `${tomorrow} 00:00:00` });

    const actual = getTodayAnalytics();
    const legacy = runLegacyTodayAnalytics(testState.sqlite);

    assert.deepStrictEqual(actual, legacy);
    assert.deepStrictEqual(actual.summary, { revenue: 200, orders: 3 });
    assert.deepStrictEqual(actual.split, [
      { payment_mode: "CASH", total: 40 },
      { payment_mode: "UPI", total: 160 },
    ]);
  });

  it("adds the covering index automatically for existing databases on initDatabase", () => {
    testState.sqlite.exec(`
      CREATE TABLE orders (
        id INTEGER PRIMARY KEY AUTOINCREMENT, table_label TEXT NOT NULL, subtotal REAL NOT NULL,
        gst_amount REAL DEFAULT 0, total REAL NOT NULL, payment_mode TEXT DEFAULT 'UPI',
        status TEXT DEFAULT 'PAID', created_at TEXT DEFAULT (datetime('now', 'localtime'))
      );
    `);
    const { today } = getLocalDateStrings(testState.sqlite);
    insertOrder(testState.sqlite, { total: 55, paymentMode: "UPI", createdAt: `${today} 08:00:00` });

    initDatabase();

    const idx = testState.sqlite
      .prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'idx_orders_created_at_mode_total'")
      .get();
    assert.equal(idx?.name, "idx_orders_created_at_mode_total");

    testState.queries = [];
    const actual = getTodayAnalytics();
    assert.deepStrictEqual(actual, {
      summary: { revenue: 55, orders: 1 },
      split: [{ payment_mode: "UPI", total: 55 }],
    });

    const planRows = testState.sqlite
      .prepare(`EXPLAIN QUERY PLAN ${testState.queries[0].sql}`)
      .all();
    const planText = planRows.map((row) => row.detail).join("\n");
    assert.match(planText, /SEARCH orders USING COVERING INDEX idx_orders_created_at_mode_total/);
  });
});
