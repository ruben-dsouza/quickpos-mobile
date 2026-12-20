import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const babel = require("@babel/core");

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

function countSqlStatements(sql) {
  return sql
    .split(";")
    .map((s) => s.trim())
    .filter((s) => s.length > 0).length;
}

function createSpiedSqlite() {
  const nativeDb = new DatabaseSync(":memory:");
  let failNextExec = false;

  const stats = {
    bridgeCalls: 0,
    statements: 0,
    byMethod: { execSync: 0, runSync: 0, getFirstSync: 0, getAllSync: 0 },
    reset() {
      this.bridgeCalls = 0;
      this.statements = 0;
      this.byMethod = { execSync: 0, runSync: 0, getFirstSync: 0, getAllSync: 0 };
    },
  };

  const db = {
    execSync(sql) {
      stats.bridgeCalls += 1;
      stats.byMethod.execSync += 1;
      stats.statements += countSqlStatements(sql);
      if (failNextExec) {
        failNextExec = false;
        throw new Error("Simulated SQLite execSync failure");
      }
      nativeDb.exec(sql);
    },
    runSync(sql, params = []) {
      stats.bridgeCalls += 1;
      stats.byMethod.runSync += 1;
      stats.statements += 1;
      const stmt = nativeDb.prepare(sql);
      const res = stmt.run(...params);
      return {
        changes: res.changes,
        lastInsertRowId: Number(res.lastInsertRowid),
      };
    },
    getFirstSync(sql, params = []) {
      stats.bridgeCalls += 1;
      stats.byMethod.getFirstSync += 1;
      stats.statements += 1;
      const stmt = nativeDb.prepare(sql);
      return stmt.get(...params) ?? null;
    },
    getAllSync(sql, params = []) {
      stats.bridgeCalls += 1;
      stats.byMethod.getAllSync += 1;
      stats.statements += 1;
      const stmt = nativeDb.prepare(sql);
      return stmt.all(...params);
    },
  };

  return {
    db,
    nativeDb,
    stats,
    setFailNextExec(val) {
      failNextExec = val;
    },
    close() {
      nativeDb.close();
    },
  };
}

function createTestHarness() {
  const sqlite = createSpiedSqlite();
  const routerCalls = [];
  const alertCalls = [];
  const writtenFiles = [];
  const sharedPaths = [];
  const moduleCache = new Map();

  // Minimal stateful React hook runner for functional screen components
  let activeScreen = null;
  function createScreenRunner(Component) {
    const stateSlots = [];
    let hookIndex = 0;
    let focusEffectFn = null;
    let tree = null;

    const runner = {
      render() {
        activeScreen = {
          useState(initial) {
            const idx = hookIndex++;
            if (!(idx in stateSlots)) {
              stateSlots[idx] = typeof initial === "function" ? initial() : initial;
            }
            const setState = (next) => {
              stateSlots[idx] = typeof next === "function" ? next(stateSlots[idx]) : next;
            };
            return [stateSlots[idx], setState];
          },
          useCallback(fn) {
            return fn;
          },
          useMemo(fn) {
            return fn();
          },
          setFocusEffect(fn) {
            focusEffectFn = fn;
          },
        };
        hookIndex = 0;
        tree = Component();
        activeScreen = null;
        return tree;
      },
      focus() {
        this.render();
        if (focusEffectFn) focusEffectFn();
        return this.render();
      },
      getTree() {
        return tree;
      },
    };
    return runner;
  }

  const ReactMock = {
    createElement(type, props, ...children) {
      return { type, props: props || {}, children: children.flat(Infinity) };
    },
    useState(initial) {
      return activeScreen.useState(initial);
    },
    useCallback(fn) {
      return activeScreen.useCallback(fn);
    },
    useMemo(fn) {
      return activeScreen.useMemo(fn);
    },
  };

  const mocks = {
    "expo-sqlite": {
      openDatabaseSync: () => sqlite.db,
    },
    react: Object.assign(ReactMock, { default: ReactMock }),
    "react-native": {
      View: "View",
      Text: "Text",
      TextInput: "TextInput",
      TouchableOpacity: "TouchableOpacity",
      ScrollView: "ScrollView",
      Modal: "Modal",
      StyleSheet: { create: (s) => s },
      Platform: { OS: "android" },
      StatusBar: { currentHeight: 24 },
      Alert: {
        alert: (title, message, buttons) => {
          alertCalls.push({ title, message, buttons });
        },
      },
      Share: {
        share: async () => ({ action: "sharedAction" }),
      },
    },
    "react-native-safe-area-context": {
      useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
    },
    "expo-router": {
      useFocusEffect: (cb) => {
        activeScreen.setFocusEffect(cb);
      },
      useRouter: () => ({
        replace: (route) => routerCalls.push({ method: "replace", route }),
        push: (route) => routerCalls.push({ method: "push", route }),
      }),
    },
    "react-native-qrcode-svg": {
      default: "QRCode",
    },
    "expo-file-system": {
      documentDirectory: "/tmp/",
      writeAsStringAsync: async (filePath, content) => {
        writtenFiles.push({ filePath, content });
      },
    },
    "expo-sharing": {
      isAvailableAsync: async () => true,
      shareAsync: async (filePath) => {
        sharedPaths.push(filePath);
      },
    },
  };

  function resolveLocalFile(fromDir, request) {
    const base = path.resolve(fromDir, request);
    for (const candidate of [base, `${base}.ts`, `${base}.tsx`, `${base}.js`]) {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return candidate;
      }
    }
    throw new Error(`Cannot resolve module '${request}' from '${fromDir}'`);
  }

  function loadModule(filePath) {
    const absPath = path.resolve(repoRoot, filePath);
    if (moduleCache.has(absPath)) {
      return moduleCache.get(absPath).exports;
    }

    const source = fs.readFileSync(absPath, "utf8");
    const { code } = babel.transformSync(source, {
      filename: absPath,
      babelrc: false,
      configFile: false,
      plugins: [
        ["@babel/plugin-transform-typescript", { isTSX: absPath.endsWith(".tsx") }],
        ["@babel/plugin-transform-react-jsx", { pragma: "React.createElement" }],
        "@babel/plugin-transform-modules-commonjs",
      ],
    });

    const mod = { exports: {} };
    moduleCache.set(absPath, mod);

    const localRequire = (req) => {
      if (Object.prototype.hasOwnProperty.call(mocks, req)) {
        return mocks[req];
      }
      if (req.startsWith(".")) {
        return loadModule(resolveLocalFile(path.dirname(absPath), req));
      }
      return require(req);
    };

    const fn = vm.runInThisContext(`(function(exports, require, module, __filename, __dirname, React) {\n${code}\n})`, {
      filename: absPath,
    });
    fn(mod.exports, localRequire, mod, absPath, path.dirname(absPath), ReactMock);
    return mod.exports;
  }

  return {
    sqlite,
    routerCalls,
    alertCalls,
    writtenFiles,
    sharedPaths,
    loadModule,
    createScreenRunner,
  };
}

function collectText(node) {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(collectText).join("");
  if (node.children) return collectText(node.children);
  return "";
}

function findNodes(node, predicate, out = []) {
  if (!node || typeof node !== "object") return out;
  if (Array.isArray(node)) {
    for (const child of node) findNodes(child, predicate, out);
    return out;
  }
  if (predicate(node)) out.push(node);
  if (node.children) findNodes(node.children, predicate, out);
  return out;
}

test("initDatabase runs DDL once per process, retries after failure, and guards every DB helper", () => {
  const harness = createTestHarness();
  try {
    const dbMod = harness.loadModule("lib/db.ts");

    // Failed execSync must not lock dbInitialized = true
    harness.sqlite.setFailNextExec(true);
    assert.throws(() => dbMod.initDatabase(), /Simulated SQLite execSync failure/);
    assert.equal(harness.sqlite.stats.byMethod.execSync, 1);

    // Retry succeeds and executes the 9 DDL/init statements once
    harness.sqlite.stats.reset();
    dbMod.initDatabase();
    assert.equal(harness.sqlite.stats.byMethod.execSync, 1);
    assert.equal(harness.sqlite.stats.bridgeCalls, 1);
    assert.equal(harness.sqlite.stats.statements, 9);

    // Subsequent calls execute 0 statements and 0 bridge calls
    harness.sqlite.stats.reset();
    dbMod.initDatabase();
    dbMod.initDatabase();
    assert.equal(harness.sqlite.stats.bridgeCalls, 0);
    assert.equal(harness.sqlite.stats.statements, 0);

    // Every first-access helper safely initializes when reset
    const firstAccessChecks = [
      () => dbMod.getSettings(),
      () => dbMod.saveSettings({ restaurant_name: "Cafe", upi_id: "cafe@upi", gst_rate: 5, table_count: 6 }),
      () => dbMod.getMenuItems(),
      () => dbMod.addMenuItem({ name: "Chai", price: 20, cost: 8, category: "Menu", emoji: "☕", is_veg: 1 }),
      () => dbMod.updateMenuItem({ id: 1, name: "Chai", price: 25, cost: 10, category: "Menu", emoji: "☕", is_veg: 1 }),
      () => dbMod.deleteMenuItem(999),
      () => dbMod.loadOpenCarts(),
      () => dbMod.saveOpenCart("T1", []),
      () => dbMod.getTodayRevenue(),
      () => dbMod.getTodayAnalytics(),
      () => dbMod.getAnalyticsByPeriod("day"),
      () => dbMod.getRecentBills("day"),
      () => dbMod.getOrderItems(1),
      () => dbMod.voidOrder(999),
    ];

    for (const invoke of firstAccessChecks) {
      dbMod.resetInitStateForTests();
      harness.sqlite.stats.reset();
      invoke();
      assert.equal(harness.sqlite.stats.byMethod.execSync, 1);
    }
  } finally {
    harness.sqlite.close();
  }
});

test("QuickPOSScreen, SetupScreen, and AnalyticsScreen meet statement and bridge call targets", async () => {
  const harness = createTestHarness();
  try {
    const dbMod = harness.loadModule("lib/db.ts");
    const QuickPOSScreen = harness.loadModule("app/index.tsx").default;
    const SetupScreen = harness.loadModule("app/setup.tsx").default;
    const AnalyticsScreen = harness.loadModule("app/analytics.tsx").default;

    const pos = harness.createScreenRunner(QuickPOSScreen);
    const setup = harness.createScreenRunner(SetupScreen);
    const analytics = harness.createScreenRunner(AnalyticsScreen);

    // 1. Cold-start QuickPOSScreen focus (unconfigured store -> redirects to /setup)
    harness.sqlite.stats.reset();
    pos.focus();
    assert.equal(harness.sqlite.stats.byMethod.execSync, 1, "cold-start runs execSync once");
    assert.equal(harness.sqlite.stats.statements, 10, "9 DDL + 1 SELECT settings");
    assert.equal(harness.sqlite.stats.bridgeCalls, 2);
    assert.deepEqual(harness.routerCalls, [{ method: "replace", route: "/setup" }]);

    // 2. Post-boot SetupScreen focus: 1 statement across 1 bridge call (down from 6 across 2)
    harness.sqlite.stats.reset();
    setup.focus();
    assert.equal(harness.sqlite.stats.statements, 1, "SetupScreen focus executes 1 statement");
    assert.equal(harness.sqlite.stats.bridgeCalls, 1, "SetupScreen focus executes 1 bridge call");
    assert.equal(harness.sqlite.stats.byMethod.execSync, 0);

    // Update form inputs and save on SetupScreen
    const setupInputs = findNodes(setup.getTree(), (n) => n.type === "TextInput");
    setupInputs[0].props.onChangeText("Spice Corner Cafe");
    setupInputs[1].props.onChangeText("spice@okicici");
    setup.render();

    const saveBtn = findNodes(
      setup.getTree(),
      (n) => n.type === "TouchableOpacity" && collectText(n).includes("Save & Start Billing")
    )[0];

    // Post-boot SetupScreen handleSave: 1 statement across 1 bridge call (down from 6 across 2)
    harness.sqlite.stats.reset();
    saveBtn.props.onPress();
    assert.equal(harness.sqlite.stats.statements, 1, "SetupScreen save executes 1 statement");
    assert.equal(harness.sqlite.stats.bridgeCalls, 1, "SetupScreen save executes 1 bridge call");
    assert.equal(harness.sqlite.stats.byMethod.execSync, 0);
    assert.equal(harness.alertCalls.length, 1);
    assert.equal(harness.alertCalls[0].title, "Saved");

    // 3. Cold-start refreshData on configured store confirms execSync runs 1 time (9 DDL statements)
    dbMod.resetInitStateForTests();
    harness.sqlite.stats.reset();
    pos.focus();
    assert.equal(harness.sqlite.stats.byMethod.execSync, 1);
    assert.equal(harness.sqlite.stats.statements, 13, "9 DDL + 4 reads");
    assert.equal(harness.sqlite.stats.bridgeCalls, 5);

    // 4. Post-boot QuickPOSScreen focus refresh: 4 statements across 4 bridge calls (settings, menu, open_carts, todayRevenue)
    harness.sqlite.stats.reset();
    pos.focus();
    assert.equal(harness.sqlite.stats.statements, 4, "Post-boot focus refresh executes 4 statements");
    assert.equal(harness.sqlite.stats.bridgeCalls, 4, "Post-boot focus refresh executes 4 bridge calls");
    assert.equal(harness.sqlite.stats.byMethod.execSync, 0);
    assert.ok(collectText(pos.getTree()).includes("Spice Corner Cafe"));

    // Seed an existing dish first so we can verify newest-first prepending
    dbMod.addMenuItem({
      name: "Vada Pav",
      price: 20,
      cost: 8,
      category: "Menu",
      emoji: "🍔",
      is_veg: 1,
    });
    pos.focus();

    // 5. handleSaveDish (add): 1 statement across 1 bridge call
    const addInput = findNodes(
      pos.getTree(),
      (n) => n.type === "TextInput" && n.props.placeholder && n.props.placeholder.includes("Dish Name")
    )[0];
    addInput.props.onChangeText("Masala Dosa");
    const price100Btn = findNodes(
      pos.getTree(),
      (n) => n.type === "TouchableOpacity" && collectText(n) === "₹100"
    )[0];
    price100Btn.props.onPress();
    pos.render();

    const submitDishBtn = findNodes(
      pos.getTree(),
      (n) => n.type === "TouchableOpacity" && collectText(n).includes("✓ Add")
    )[0];

    harness.sqlite.stats.reset();
    submitDishBtn.props.onPress();
    assert.equal(harness.sqlite.stats.statements, 1, "handleSaveDish (add) executes 1 statement");
    assert.equal(harness.sqlite.stats.bridgeCalls, 1, "handleSaveDish (add) executes 1 bridge call");
    assert.equal(harness.sqlite.stats.byMethod.runSync, 1);
    assert.equal(harness.sqlite.stats.byMethod.execSync, 0);

    pos.render();
    const menuCards = findNodes(
      pos.getTree(),
      (n) => n.type === "TouchableOpacity" && n.props.style && n.props.style.width === "48%"
    );
    assert.equal(menuCards.length, 2);
    assert.ok(collectText(menuCards[0]).includes("Masala Dosa"), "newly added dish appears first in menu");
    assert.ok(collectText(menuCards[1]).includes("Vada Pav"));

    // Insert a yesterday order directly to verify local-date filtering parity
    harness.sqlite.nativeDb
      .prepare(
        "INSERT INTO orders (table_label, subtotal, gst_amount, total, payment_mode, created_at) VALUES (?, ?, ?, ?, ?, datetime('now', 'localtime', '-1 day'))"
      )
      .run("T1", 500, 25, 525, "CASH");

    // 6. handleSettleOrder (UPI): 4 statements across 4 bridge calls (orders + order_items + open_carts delete + revenue)
    menuCards[0].props.onPress(); // Add Masala Dosa (₹100 + 5% GST = ₹105) to cart
    pos.render();
    const paidUpiBtn = findNodes(
      pos.getTree(),
      (n) => n.type === "TouchableOpacity" && collectText(n).includes("Settle UPI")
    )[0];

    harness.sqlite.stats.reset();
    paidUpiBtn.props.onPress();
    assert.equal(harness.sqlite.stats.statements, 4, "handleSettleOrder executes 4 statements");
    assert.equal(harness.sqlite.stats.bridgeCalls, 4, "handleSettleOrder executes 4 bridge calls");
    assert.equal(harness.sqlite.stats.byMethod.runSync, 3);
    assert.equal(harness.sqlite.stats.byMethod.getFirstSync, 1);
    assert.equal(harness.sqlite.stats.byMethod.execSync, 0);

    pos.render();
    assert.ok(collectText(pos.getTree()).includes("Today: ₹105"), "todayRevenue updated to ₹105");
    assert.equal(
      findNodes(pos.getTree(), (n) => n.type === "TouchableOpacity" && collectText(n) === "View Bill").length,
      0,
      "cart is cleared after settlement"
    );
    const billModal = findNodes(pos.getTree(), (n) => n.type === "Modal")[1];
    assert.equal(billModal.props.visible, false, "bill modal is closed after settlement");
    assert.equal(dbMod.getTodayRevenue(), dbMod.getTodayAnalytics().summary?.revenue ?? 0);

    // Also settle a Cash order (Vada Pav ₹20 + 5% GST = ₹21) so Analytics has both UPI and Cash
    const refreshedCards = findNodes(
      pos.getTree(),
      (n) => n.type === "TouchableOpacity" && n.props.style && n.props.style.width === "48%"
    );
    refreshedCards[1].props.onPress();
    pos.render();
    const paidCashBtn = findNodes(
      pos.getTree(),
      (n) => n.type === "TouchableOpacity" && collectText(n).includes("Settle Cash")
    )[0];
    harness.sqlite.stats.reset();
    paidCashBtn.props.onPress();
    assert.equal(harness.sqlite.stats.statements, 4);
    assert.equal(harness.sqlite.stats.bridgeCalls, 4);

    // 7. Post-boot AnalyticsScreen focus: 4 statements across 4 bridge calls (summary, split, topDishes, recentBills)
    harness.sqlite.stats.reset();
    analytics.focus();
    assert.equal(harness.sqlite.stats.statements, 4, "AnalyticsScreen focus executes 4 statements");
    assert.equal(harness.sqlite.stats.bridgeCalls, 4, "AnalyticsScreen focus executes 4 bridge calls");
    assert.equal(harness.sqlite.stats.byMethod.execSync, 0);

    const analyticsText = collectText(analytics.getTree());
    assert.ok(analyticsText.includes("₹126.00"), "exact total sales rendered");
    assert.ok(analyticsText.includes("2 settled bills"), "exact settled bill count rendered");
    assert.ok(analyticsText.includes("₹105.00"), "exact UPI split rendered");
    assert.ok(analyticsText.includes("₹21.00"), "exact Cash split rendered");
    assert.ok(analyticsText.includes("Masala Dosa"), "top dishes leaderboard includes Masala Dosa");
    assert.ok(analyticsText.includes("Vada Pav"), "top dishes leaderboard includes Vada Pav");

    // Verify CSV export still exports all orders
    const exportBtn = findNodes(
      analytics.getTree(),
      (n) => n.type === "TouchableOpacity" && collectText(n).includes("Export Sales CSV")
    )[0];
    await exportBtn.props.onPress();
    assert.equal(harness.writtenFiles.length, 1);
    assert.equal(harness.sharedPaths.length, 1);
    const csvLines = harness.writtenFiles[0].content.trim().split("\n");
    assert.equal(csvLines.length, 4, "header + 3 orders (2 today + 1 yesterday)");
  } finally {
    harness.sqlite.close();
  }
});
