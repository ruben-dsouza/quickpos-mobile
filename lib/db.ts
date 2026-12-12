import * as SQLite from "expo-sqlite";
export const db = SQLite.openDatabaseSync("quickpos.db");

export interface MenuItem {
  id: number; name: string; price: number; cost: number; category: string; emoji: string; is_veg: number;
}

export interface RestaurantSettings {
  restaurant_name: string;
  upi_id: string;
  gst_rate: number;
  table_count: number;
  is_configured: number;
}

let dbInitialized = false;

export function resetInitStateForTests() {
  dbInitialized = false;
}

export function initDatabase() {
  if (dbInitialized) return;
  db.execSync(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS menu_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, price REAL NOT NULL,
      cost REAL DEFAULT 0, category TEXT DEFAULT 'Menu', emoji TEXT DEFAULT '🍽️', is_veg INTEGER DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT, table_label TEXT NOT NULL, subtotal REAL NOT NULL,
      gst_amount REAL DEFAULT 0, total REAL NOT NULL, payment_mode TEXT DEFAULT 'UPI',
      status TEXT DEFAULT 'PAID', created_at TEXT DEFAULT (datetime('now', 'localtime'))
    );
    CREATE TABLE IF NOT EXISTS settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      restaurant_name TEXT DEFAULT 'QuickPOS',
      upi_id TEXT DEFAULT '',
      gst_rate REAL DEFAULT 5,
      table_count INTEGER DEFAULT 6,
      is_configured INTEGER DEFAULT 0
    );
    INSERT OR IGNORE INTO settings (id, restaurant_name, upi_id, gst_rate, table_count, is_configured)
    VALUES (1, 'QuickPOS', '', 5, 6, 0);
  `);
  dbInitialized = true;
}

export function getSettings(): RestaurantSettings {
  initDatabase();
  const row = db.getFirstSync<RestaurantSettings>("SELECT * FROM settings WHERE id = 1");
  return row ?? { restaurant_name: "QuickPOS", upi_id: "", gst_rate: 5, table_count: 6, is_configured: 0 };
}

export function saveSettings(s: Omit<RestaurantSettings, "is_configured">) {
  initDatabase();
  db.runSync(
    "UPDATE settings SET restaurant_name = ?, upi_id = ?, gst_rate = ?, table_count = ?, is_configured = 1 WHERE id = 1",
    [s.restaurant_name.trim() || "QuickPOS", s.upi_id.trim(), s.gst_rate, s.table_count]
  );
}

export function getMenuItems(): MenuItem[] {
  initDatabase();
  return db.getAllSync<MenuItem>("SELECT * FROM menu_items ORDER BY id DESC");
}

export function addMenuItem(item: Omit<MenuItem, "id">): MenuItem {
  initDatabase();
  const result = db.runSync(
    "INSERT INTO menu_items (name, price, cost, category, emoji, is_veg) VALUES (?, ?, ?, ?, ?, ?)",
    [item.name, item.price, item.cost, item.category, item.emoji, item.is_veg]
  );
  return { id: Number(result.lastInsertRowId), ...item };
}

export function getTodayRevenue(): number {
  initDatabase();
  const row = db.getFirstSync<{ revenue: number }>(
    "SELECT COALESCE(SUM(total), 0) as revenue FROM orders WHERE date(created_at) = date('now', 'localtime')"
  );
  return row?.revenue ?? 0;
}

export function getTodayAnalytics() {
  initDatabase();
  const summary = db.getFirstSync<{ revenue: number; orders: number }>(
    "SELECT COALESCE(SUM(total), 0) as revenue, COUNT(*) as orders FROM orders WHERE date(created_at) = date('now', 'localtime')"
  );
  const split = db.getAllSync<{ payment_mode: string; total: number }>(
    "SELECT payment_mode, COALESCE(SUM(total), 0) as total FROM orders WHERE date(created_at) = date('now', 'localtime') GROUP BY payment_mode"
  );
  return { summary, split };
}
