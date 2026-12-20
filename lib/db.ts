import * as SQLite from "expo-sqlite";
import { requireAdminSession } from "./adminSession";
export const db = SQLite.openDatabaseSync("quickpos.db");

export interface MenuItem {
  id: number;
  name: string;
  price: number;
  cost: number;
  category: string;
  emoji: string;
  is_veg: number;
}

export interface RestaurantSettings {
  restaurant_name: string;
  upi_id: string;
  gst_rate: number;
  table_count: number;
  is_configured: number;
  owner_pin?: string;
}

export type AnalyticsPeriod = "day" | "month" | "year";
export type KotStatus = "PENDING" | "PREPARING" | "SERVED";

export interface TopDish {
  item_name: string;
  emoji: string;
  total_qty: number;
  total_revenue: number;
}

export interface PeriodAnalytics {
  revenue: number;
  orders: number;
  upiTotal: number;
  cashTotal: number;
  topDishes: TopDish[];
}

export interface CartEntry {
  item: MenuItem;
  qty: number;
}

export function initDatabase() {
  db.execSync(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS menu_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      price REAL NOT NULL,
      cost REAL DEFAULT 0,
      category TEXT DEFAULT 'Menu',
      emoji TEXT DEFAULT '🍽️',
      is_veg INTEGER DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      table_label TEXT NOT NULL,
      subtotal REAL NOT NULL,
      gst_amount REAL DEFAULT 0,
      total REAL NOT NULL,
      payment_mode TEXT DEFAULT 'UPI',
      status TEXT DEFAULT 'PAID',
      created_at TEXT DEFAULT (datetime('now', 'localtime'))
    );
    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL,
      item_name TEXT NOT NULL,
      emoji TEXT DEFAULT '🍽️',
      qty INTEGER NOT NULL,
      price REAL NOT NULL,
      line_total REAL NOT NULL,
      created_at TEXT DEFAULT (datetime('now', 'localtime'))
    );
    CREATE TABLE IF NOT EXISTS open_carts (
      table_label TEXT PRIMARY KEY,
      cart_json TEXT NOT NULL,
      updated_at TEXT DEFAULT (datetime('now', 'localtime'))
    );
    CREATE TABLE IF NOT EXISTS settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      restaurant_name TEXT DEFAULT 'QuickPOS',
      upi_id TEXT DEFAULT '',
      gst_rate REAL DEFAULT 5,
      table_count INTEGER DEFAULT 6,
      is_configured INTEGER DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_orders_created_mode_total
      ON orders (created_at, payment_mode, total);
    CREATE INDEX IF NOT EXISTS idx_order_items_created_name
      ON order_items (created_at, item_name);
    INSERT OR IGNORE INTO settings (id, restaurant_name, upi_id, gst_rate, table_count, is_configured)
    VALUES (1, 'QuickPOS', '', 5, 6, 0);
  `);
  try { db.execSync("ALTER TABLE settings ADD COLUMN owner_pin TEXT DEFAULT ''"); } catch {}
  try { db.execSync("ALTER TABLE open_carts ADD COLUMN kot_status TEXT DEFAULT 'PENDING'"); } catch {}
}

export function getSettings(): RestaurantSettings {
  initDatabase();
  const row = db.getFirstSync<RestaurantSettings>("SELECT * FROM settings WHERE id = 1");
  return row ?? { restaurant_name: "QuickPOS", upi_id: "", gst_rate: 5, table_count: 6, is_configured: 0 };
}

export interface OrderRecord {
  id: number;
  table_label: string;
  subtotal: number;
  gst_amount: number;
  total: number;
  payment_mode: string;
  created_at: string;
}

export function saveSettings(
  s: Omit<RestaurantSettings, "is_configured">,
  adminSessionToken?: string | null
) {
  initDatabase();
  const current = db.getFirstSync<{ is_configured: number }>(
    "SELECT is_configured FROM settings WHERE id = 1"
  );
  if (current?.is_configured === 1) {
    requireAdminSession(adminSessionToken);
  }
  db.runSync(
    "UPDATE settings SET restaurant_name = ?, upi_id = ?, gst_rate = ?, table_count = ?, owner_pin = ?, is_configured = 1 WHERE id = 1",
    [s.restaurant_name.trim() || "QuickPOS", s.upi_id.trim(), s.gst_rate, s.table_count, (s.owner_pin ?? "").trim()]
  );
}

export function getOrdersForExport(adminSessionToken?: string | null): OrderRecord[] {
  initDatabase();
  requireAdminSession(adminSessionToken);
  return db.getAllSync<OrderRecord>("SELECT * FROM orders ORDER BY id DESC");
}

export function getMenuItems(): MenuItem[] {
  return db.getAllSync<MenuItem>("SELECT * FROM menu_items ORDER BY id DESC");
}

export function addMenuItem(item: Omit<MenuItem, "id">) {
  db.runSync(
    "INSERT INTO menu_items (name, price, cost, category, emoji, is_veg) VALUES (?, ?, ?, ?, ?, ?)",
    [item.name.trim(), item.price, item.cost, item.category || "Menu", item.emoji, item.is_veg]
  );
}

export function updateMenuItem(item: MenuItem) {
  db.runSync(
    "UPDATE menu_items SET name = ?, price = ?, cost = ?, category = ?, emoji = ?, is_veg = ? WHERE id = ?",
    [item.name.trim(), item.price, item.cost, item.category || "Menu", item.emoji, item.is_veg, item.id]
  );
}

export function deleteMenuItem(id: number) {
  db.runSync("DELETE FROM menu_items WHERE id = ?", [id]);
}

export function loadOpenCarts(): Record<string, CartEntry[]> {
  initDatabase();
  const rows = db.getAllSync<{ table_label: string; cart_json: string }>(
    "SELECT table_label, cart_json FROM open_carts"
  );
  const result: Record<string, CartEntry[]> = {};
  for (const r of rows) {
    try {
      const parsed = JSON.parse(r.cart_json);
      if (Array.isArray(parsed) && parsed.length > 0) {
        result[r.table_label] = parsed;
      }
    } catch {
      // Ignore malformed cart JSON
    }
  }
  return result;
}

export function saveOpenCart(tableLabel: string, entries: CartEntry[]) {
  if (!entries || entries.length === 0) {
    db.runSync("DELETE FROM open_carts WHERE table_label = ?", [tableLabel]);
    return;
  }
  db.runSync(
    `INSERT INTO open_carts (table_label, cart_json, updated_at)
     VALUES (?, ?, datetime('now', 'localtime'))
     ON CONFLICT(table_label) DO UPDATE SET
       cart_json = excluded.cart_json,
       updated_at = excluded.updated_at`,
    [tableLabel, JSON.stringify(entries)]
  );
}

export function getTodayAnalytics() {
  const summary = db.getFirstSync<{ revenue: number; orders: number }>(
    "SELECT COALESCE(SUM(total), 0) as revenue, COUNT(*) as orders FROM orders WHERE date(created_at) = date('now', 'localtime')"
  );
  const split = db.getAllSync<{ payment_mode: string; total: number }>(
    "SELECT payment_mode, COALESCE(SUM(total), 0) as total FROM orders WHERE date(created_at) = date('now', 'localtime') GROUP BY payment_mode"
  );
  return { summary, split };
}

export function getAnalyticsByPeriod(period: AnalyticsPeriod): PeriodAnalytics {
  initDatabase();
  const dateFilter =
    period === "day"
      ? "date(created_at) = date('now', 'localtime')"
      : period === "month"
      ? "strftime('%Y-%m', created_at) = strftime('%Y-%m', 'now', 'localtime')"
      : "strftime('%Y', created_at) = strftime('%Y', 'now', 'localtime')";

  const summary = db.getFirstSync<{ revenue: number; orders: number }>(
    `SELECT COALESCE(SUM(total), 0) as revenue, COUNT(*) as orders FROM orders WHERE ${dateFilter}`
  );
  const split = db.getAllSync<{ payment_mode: string; total: number }>(
    `SELECT payment_mode, COALESCE(SUM(total), 0) as total FROM orders WHERE ${dateFilter} GROUP BY payment_mode`
  );
  const topDishes = db.getAllSync<TopDish>(
    `SELECT item_name, MAX(emoji) as emoji, SUM(qty) as total_qty, SUM(line_total) as total_revenue
     FROM order_items
     WHERE ${dateFilter}
     GROUP BY item_name
     ORDER BY total_qty DESC, total_revenue DESC
     LIMIT 15`
  );

  return {
    revenue: summary?.revenue ?? 0,
    orders: summary?.orders ?? 0,
    upiTotal: split.find((s) => s.payment_mode === "UPI")?.total ?? 0,
    cashTotal: split.find((c) => c.payment_mode === "CASH")?.total ?? 0,
    topDishes,
  };
}

export interface OrderItemRow {
  id: number;
  order_id: number;
  item_name: string;
  emoji: string;
  qty: number;
  price: number;
  line_total: number;
}

export interface RecentBill {
  id: number;
  table_label: string;
  subtotal: number;
  gst_amount: number;
  total: number;
  payment_mode: string;
  status: string;
  created_at: string;
}

export function getRecentBills(period: AnalyticsPeriod, limit = 30): RecentBill[] {
  initDatabase();
  const dateFilter =
    period === "day"
      ? "date(created_at) = date('now', 'localtime')"
      : period === "month"
      ? "strftime('%Y-%m', created_at) = strftime('%Y-%m', 'now', 'localtime')"
      : "strftime('%Y', created_at) = strftime('%Y', 'now', 'localtime')";
  return db.getAllSync<RecentBill>(
    `SELECT id, table_label, subtotal, gst_amount, total, payment_mode, status, created_at
     FROM orders
     WHERE ${dateFilter}
     ORDER BY id DESC
     LIMIT ?`,
    [limit]
  );
}

export function getOrderItems(orderId: number): OrderItemRow[] {
  return db.getAllSync<OrderItemRow>(
    "SELECT id, order_id, item_name, emoji, qty, price, line_total FROM order_items WHERE order_id = ? ORDER BY id ASC",
    [orderId]
  );
}

export function voidOrder(orderId: number) {
  db.runSync("DELETE FROM order_items WHERE order_id = ?", [orderId]);
  db.runSync("DELETE FROM orders WHERE id = ?", [orderId]);
}


export function loadOpenKotStatuses(): Record<string, KotStatus> {
  initDatabase();
  const rows = db.getAllSync<{ table_label: string; kot_status: string }>(
    "SELECT table_label, kot_status FROM open_carts"
  );
  const result: Record<string, KotStatus> = {};
  for (const r of rows) {
    if (r.kot_status === "PREPARING" || r.kot_status === "SERVED") {
      result[r.table_label] = r.kot_status;
    } else {
      result[r.table_label] = "PENDING";
    }
  }
  return result;
}

export function setTableKotStatus(tableLabel: string, status: KotStatus) {
  db.runSync(
    "UPDATE open_carts SET kot_status = ?, updated_at = datetime('now', 'localtime') WHERE table_label = ?",
    [status, tableLabel]
  );
}

export function getOrdersChunk(limit: number, offset: number) {
  return db.getAllSync<{
    id: number;
    table_label: string;
    subtotal: number;
    gst_amount: number;
    total: number;
    payment_mode: string;
    created_at: string;
  }>(
    "SELECT id, table_label, subtotal, gst_amount, total, payment_mode, created_at FROM orders ORDER BY id DESC LIMIT ? OFFSET ?",
    [limit, offset]
  );
}
