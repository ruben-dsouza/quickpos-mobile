import React, { useCallback, useState } from "react";
import { Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import QRCode from "react-native-qrcode-svg";
import { BRAND } from "../constants/brand";
import { addMenuItem, db, getMenuItems, getSettings, getTodayAnalytics, initDatabase, MenuItem, RestaurantSettings } from "../lib/db";
import { buildUpiUri } from "../lib/upi";

const QUICK_PRICES = [15, 20, 30, 50, 80, 100, 150, 200];
const EMOJIS = ["☕", "🍔", "🫓", "🍜", "🍛", "🍪", "🍲", "🍹"];
const EMOJI_LABELS: Record<string, string> = {
  "☕": "Hot beverage",
  "🍔": "Burger",
  "🫓": "Flatbread",
  "🍜": "Noodles",
  "🍛": "Curry and rice",
  "🍪": "Cookie or snack",
  "🍲": "Soup or stew",
  "🍹": "Cold drink",
};
const DISH_PRESETS = [
  { name: "Masala Chai", price: 20, emoji: "☕", veg: 1 },
  { name: "Vada Pav", price: 20, emoji: "🍔", veg: 1 },
  { name: "Masala Dosa", price: 70, emoji: "🫓", veg: 1 },
  { name: "Chicken Fried Rice", price: 140, emoji: "🍜", veg: 0 },
];

type CartEntry = { item: MenuItem; qty: number };

export default function QuickPOSScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [settings, setSettings] = useState<RestaurantSettings>({
    restaurant_name: BRAND.appName,
    upi_id: "",
    gst_rate: 5,
    table_count: 6,
    is_configured: 0,
  });
  const [menu, setMenu] = useState<MenuItem[]>([]);
  const [selectedTable, setSelectedTable] = useState("T1");
  const [cartsByTable, setCartsByTable] = useState<Record<string, CartEntry[]>>({});
  const [todayRevenue, setTodayRevenue] = useState(0);

  const [showAddModal, setShowAddModal] = useState(false);
  const [dishName, setDishName] = useState("");
  const [dishPrice, setDishPrice] = useState(50);
  const [dishEmoji, setDishEmoji] = useState("☕");
  const [isVeg, setIsVeg] = useState(1);

  const [showBillModal, setShowBillModal] = useState(false);
  const [showQrInBill, setShowQrInBill] = useState(false);

  const refreshData = useCallback(() => {
    initDatabase();
    const s = getSettings();
    setSettings(s);
    setSelectedTable((prev) => {
      if (prev === "Parcel") return prev;
      const num = parseInt(prev.replace("T", ""), 10);
      if (s.table_count === 0) return "Parcel";
      return Number.isNaN(num) || num > s.table_count ? "T1" : prev;
    });
    if (s.is_configured === 0) {
      router.replace("/setup");
      return;
    }
    setMenu(getMenuItems());
    const stats = getTodayAnalytics();
    setTodayRevenue(stats.summary?.revenue ?? 0);
  }, [router]);

  useFocusEffect(
    useCallback(() => {
      refreshData();
    }, [refreshData])
  );

  const tables = [
    ...Array.from({ length: settings.table_count }, (_, i) => `T${i + 1}`),
    "Parcel",
  ];

  const isAddDishInvalid = !dishName.trim() || dishPrice <= 0;
  const activeCart = cartsByTable[selectedTable] ?? [];

  const handleAddDish = () => {
    if (isAddDishInvalid) return;
    addMenuItem({
      name: dishName.trim(),
      price: dishPrice,
      cost: Math.round(dishPrice * 0.4),
      category: "Menu",
      emoji: dishEmoji,
      is_veg: isVeg,
    });
    setDishName("");
    setDishPrice(50);
    refreshData();
    setShowAddModal(false);
  };

  const addToCart = (item: MenuItem) => {
    setCartsByTable((prev) => {
      const current = prev[selectedTable] ?? [];
      const existing = current.find((c) => c.item.id === item.id);
      const updated = existing
        ? current.map((c) => (c.item.id === item.id ? { ...c, qty: c.qty + 1 } : c))
        : [...current, { item, qty: 1 }];
      return { ...prev, [selectedTable]: updated };
    });
  };

  const updateItemQty = (itemId: number, delta: number) => {
    setCartsByTable((prev) => {
      const current = prev[selectedTable] ?? [];
      const updated = current
        .map((c) => (c.item.id === itemId ? { ...c, qty: c.qty + delta } : c))
        .filter((c) => c.qty > 0);
      if (updated.length === 0) {
        setShowBillModal(false);
        setShowQrInBill(false);
      }
      return { ...prev, [selectedTable]: updated };
    });
  };

  const clearCurrentTableCart = () => {
    setCartsByTable((prev) => ({ ...prev, [selectedTable]: [] }));
    setShowBillModal(false);
    setShowQrInBill(false);
  };

  const openBillModal = () => {
    setShowQrInBill(false);
    setShowBillModal(true);
  };

  const subtotal = activeCart.reduce((sum, c) => sum + c.item.price * c.qty, 0);
  const gst = Math.round(subtotal * (settings.gst_rate / 100) * 100) / 100;
  const grandTotal = subtotal + gst;

  const handleSettleOrder = (mode: "UPI" | "CASH") => {
    if (grandTotal <= 0) return;
    const res = db.runSync(
      "INSERT INTO orders (table_label, subtotal, gst_amount, total, payment_mode) VALUES (?, ?, ?, ?, ?)",
      [selectedTable, subtotal, gst, grandTotal, mode]
    );
    const orderId = res.lastInsertRowId;
    for (const { item, qty } of activeCart) {
      db.runSync(
        "INSERT INTO order_items (order_id, item_name, emoji, qty, price, line_total) VALUES (?, ?, ?, ?, ?, ?)",
        [orderId, item.name, item.emoji, qty, item.price, item.price * qty]
      );
    }
    clearCurrentTableCart();
    refreshData();
  };

  return (
    <View style={[styles.container, { paddingTop: Math.max(insets.top, 28) + 12 }]}>
      <View style={styles.header}>
        <View style={{ flex: 1, paddingRight: 8 }}>
          <Text style={styles.brandTitle} numberOfLines={1} accessibilityRole="header">{settings.restaurant_name}</Text>
          <Text style={styles.subText}>Offline SQLite • Today: ₹{todayRevenue.toFixed(0)}</Text>
        </View>
        <TouchableOpacity
          style={styles.addBtn}
          onPress={() => setShowAddModal(true)}
          accessibilityRole="button"
          accessibilityLabel="Add to Menu"
        >
          <Text style={styles.addBtnText}>+ Add to Menu</Text>
        </TouchableOpacity>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tableRow}>
        {tables.map((t) => {
          const tableQty = (cartsByTable[t] ?? []).reduce((s, c) => s + c.qty, 0);
          const isSelected = selectedTable === t;
          const baseTableLabel = t === "Parcel" ? "Parcel" : `Table ${t.slice(1)}`;
          const tableAccessibilityLabel =
            tableQty > 0
              ? `${baseTableLabel}, ${tableQty} ${tableQty === 1 ? "item" : "items"}`
              : baseTableLabel;
          return (
            <TouchableOpacity
              key={t}
              style={[
                styles.tableChip,
                tableQty > 0 && !isSelected && styles.tableChipOccupied,
                isSelected && styles.tableChipActive,
              ]}
              onPress={() => setSelectedTable(t)}
              accessibilityRole="button"
              accessibilityLabel={tableAccessibilityLabel}
              accessibilityState={{ selected: isSelected }}
            >
              <Text style={styles.tableText}>
                {t}{tableQty > 0 ? ` (${tableQty})` : ""}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <ScrollView style={styles.menuArea}>
        {menu.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyTitle} accessibilityRole="header">No menu items yet</Text>
            <Text style={styles.emptySub}>Tap below to add your dishes and prices in seconds.</Text>
            <TouchableOpacity
              style={styles.addBtnLarge}
              onPress={() => setShowAddModal(true)}
              accessibilityRole="button"
              accessibilityLabel="Add to Menu"
            >
              <Text style={styles.addBtnText}>+ Add to Menu</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.grid}>
            {menu.map((item) => {
              const inCartQty = activeCart.find((c) => c.item.id === item.id)?.qty ?? 0;
              return (
                <TouchableOpacity
                  key={item.id}
                  style={styles.menuCard}
                  onPress={() => addToCart(item)}
                  accessible={true}
                  accessibilityRole="button"
                  accessibilityLabel={`${item.name}, ${item.is_veg ? "Veg" : "Non-veg"}, ₹${item.price}${inCartQty > 0 ? `, ${inCartQty} in cart` : ""}`}
                  accessibilityHint="Adds item to cart"
                >
                  <View style={styles.cardTopRow}>
                    <Text style={styles.emoji}>{item.emoji}</Text>
                    {inCartQty > 0 && (
                      <View style={styles.qtyBadge}>
                        <Text style={styles.qtyBadgeText}>{inCartQty}</Text>
                      </View>
                    )}
                  </View>
                  <Text style={styles.itemName} numberOfLines={1}>{item.is_veg ? "🟢" : "🔴"} {item.name}</Text>
                  <Text style={styles.itemPrice}>₹{item.price}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </ScrollView>

      {activeCart.length > 0 && (
        <View style={styles.cartBar}>
          <View>
            <Text style={styles.cartLabel}>
              {selectedTable} • {activeCart.reduce((s, c) => s + c.qty, 0)} items {settings.gst_rate > 0 ? `(incl. ${settings.gst_rate}% GST)` : "(No GST)"}
            </Text>
            <Text style={styles.cartTotal}>₹{grandTotal.toFixed(2)}</Text>
          </View>
          <View style={styles.cartActions}>
            <TouchableOpacity
              style={styles.clearBtn}
              onPress={clearCurrentTableCart}
              accessibilityRole="button"
              accessibilityLabel="Clear cart"
            >
              <Text style={styles.btnText}>Clear</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.payBtn}
              onPress={openBillModal}
              accessibilityRole="button"
              accessibilityLabel="View Bill"
            >
              <Text style={styles.btnText}>View Bill</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      <Modal visible={showAddModal} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle} accessibilityRole="header">Add Dish to {settings.restaurant_name}</Text>
            <Text style={styles.label}>Quick Tap Presets:</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {DISH_PRESETS.map((p) => (
                <TouchableOpacity
                  key={p.name}
                  style={styles.presetChip}
                  onPress={() => { setDishName(p.name); setDishPrice(p.price); setDishEmoji(p.emoji); setIsVeg(p.veg); }}
                  accessibilityRole="button"
                  accessibilityLabel={`Preset ${p.name}, ${p.veg ? "Veg" : "Non-veg"}, ₹${p.price}`}
                >
                  <Text style={styles.presetText}>{p.emoji} {p.name} (₹{p.price})</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            <Text style={styles.label}>Pick Icon:</Text>
            <View style={styles.rowWrap}>
              {EMOJIS.map((em) => (
                <TouchableOpacity
                  key={em}
                  style={[styles.emojiBtn, dishEmoji === em && styles.emojiBtnActive]}
                  onPress={() => setDishEmoji(em)}
                  accessibilityRole="button"
                  accessibilityLabel={`${EMOJI_LABELS[em] ?? "Dish"} icon`}
                  accessibilityState={{ selected: dishEmoji === em }}
                >
                  <Text style={{ fontSize: 22 }}>{em}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <TextInput
              style={styles.input}
              placeholder="Dish Name (e.g., Paneer Roll)"
              placeholderTextColor="#64748B"
              value={dishName}
              onChangeText={setDishName}
              accessibilityLabel="Dish Name"
              accessibilityHint="Enter the dish name, for example Paneer Roll"
            />
            <Text style={styles.label}>Price: ₹{dishPrice}</Text>
            <View style={styles.rowWrap}>
              {QUICK_PRICES.map((amt) => (
                <TouchableOpacity
                  key={amt}
                  style={[styles.priceChip, dishPrice === amt && styles.priceChipActive]}
                  onPress={() => setDishPrice(amt)}
                  accessibilityRole="button"
                  accessibilityLabel={`₹${amt}`}
                  accessibilityState={{ selected: dishPrice === amt }}
                >
                  <Text style={styles.btnText}>₹{amt}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <View style={styles.modalFooter}>
              <TouchableOpacity
                style={styles.clearBtn}
                onPress={() => setShowAddModal(false)}
                accessibilityRole="button"
                accessibilityLabel="Cancel"
              >
                <Text style={styles.btnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.payBtn}
                onPress={handleAddDish}
                disabled={isAddDishInvalid}
                accessibilityRole="button"
                accessibilityLabel="Add to Menu List"
                accessibilityState={{ disabled: isAddDishInvalid }}
              >
                <Text style={styles.btnText}>✓ Add to Menu List</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={showBillModal} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.billHeaderRow}>
              <View>
                <Text style={styles.modalTitle} accessibilityRole="header">{selectedTable} • Itemized Bill</Text>
                <Text style={styles.billSubHeader}>{settings.restaurant_name}</Text>
              </View>
              <TouchableOpacity
                style={styles.closeIconBtn}
                onPress={() => setShowBillModal(false)}
                accessibilityRole="button"
                accessibilityLabel="Close bill modal"
              >
                <Text style={styles.btnText}>✕</Text>
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.billItemsList}>
              {activeCart.map(({ item, qty }) => (
                <View key={item.id} style={styles.billItemRow}>
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <Text style={styles.billItemName}>{item.emoji} {item.name}</Text>
                    <Text style={styles.billItemRate}>₹{item.price} × {qty}</Text>
                  </View>
                  <View style={styles.qtyStepper}>
                    <TouchableOpacity
                      style={styles.stepBtn}
                      onPress={() => updateItemQty(item.id, -1)}
                      accessibilityRole="button"
                      accessibilityLabel={`Decrease quantity of ${item.name}`}
                    >
                      <Text style={styles.stepBtnText}>−</Text>
                    </TouchableOpacity>
                    <Text style={styles.stepQtyText}>{qty}</Text>
                    <TouchableOpacity
                      style={styles.stepBtn}
                      onPress={() => updateItemQty(item.id, 1)}
                      accessibilityRole="button"
                      accessibilityLabel={`Increase quantity of ${item.name}`}
                    >
                      <Text style={styles.stepBtnText}>+</Text>
                    </TouchableOpacity>
                  </View>
                  <Text style={styles.billLineTotal}>₹{(item.price * qty).toFixed(0)}</Text>
                </View>
              ))}
            </ScrollView>

            <View style={styles.totalsBox}>
              <View style={styles.totalRow}>
                <Text style={styles.totalLabel}>Subtotal</Text>
                <Text style={styles.totalValue}>₹{subtotal.toFixed(2)}</Text>
              </View>
              {settings.gst_rate > 0 && (
                <View style={styles.totalRow}>
                  <Text style={styles.totalLabel}>GST ({settings.gst_rate}%)</Text>
                  <Text style={styles.totalValue}>₹{gst.toFixed(2)}</Text>
                </View>
              )}
              <View style={[styles.totalRow, styles.grandTotalRow]}>
                <Text style={styles.grandTotalLabel}>Grand Total</Text>
                <Text style={styles.grandTotalValue}>₹{grandTotal.toFixed(2)}</Text>
              </View>
            </View>

            {showQrInBill && (
              <View style={styles.qrSection}>
                {settings.upi_id ? (
                  <View style={styles.qrWrapper}>
                    <QRCode
                      value={buildUpiUri({
                        upiId: settings.upi_id,
                        payeeName: settings.restaurant_name,
                        amount: grandTotal,
                        billNote: `${BRAND.defaultUpiNotePrefix} ${selectedTable}`,
                      })}
                      size={165}
                    />
                  </View>
                ) : (
                  <TouchableOpacity
                    style={styles.noUpiBox}
                    onPress={() => { setShowBillModal(false); router.push("/setup"); }}
                    accessibilityRole="button"
                    accessibilityLabel="Configure UPI ID in Setup"
                    accessibilityHint="Opens Setup screen to add your merchant UPI ID"
                  >
                    <Text style={styles.noUpiText}>No UPI ID set yet. Tap here to add it in Setup.</Text>
                  </TouchableOpacity>
                )}
              </View>
            )}

            <View style={styles.billActionsCol}>
              <TouchableOpacity
                style={styles.qrToggleBtn}
                onPress={() => setShowQrInBill((prev) => !prev)}
                accessibilityRole="button"
                accessibilityLabel={showQrInBill ? "Hide UPI QR Code" : "Show UPI QR Code"}
                accessibilityState={{ expanded: showQrInBill }}
              >
                <Text style={styles.qrToggleText}>
                  {showQrInBill ? "Hide UPI QR Code" : "Show UPI QR Code"}
                </Text>
              </TouchableOpacity>

              <View style={styles.settleRow}>
                <TouchableOpacity
                  style={[styles.clearBtn, { flex: 1, alignItems: "center" }]}
                  onPress={() => handleSettleOrder("CASH")}
                  accessibilityRole="button"
                  accessibilityLabel="Settle Cash"
                >
                  <Text style={styles.btnText}>Settle Cash</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.payBtn, { flex: 1, alignItems: "center" }]}
                  onPress={() => handleSettleOrder("UPI")}
                  accessibilityRole="button"
                  accessibilityLabel="Settle UPI"
                >
                  <Text style={styles.btnText}>Settle UPI ✓</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#0B1120", paddingHorizontal: 16, paddingBottom: 12 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 14 },
  brandTitle: { color: "#F8FAFC", fontSize: 22, fontWeight: "800" },
  subText: { color: "#10B981", fontSize: 12, marginTop: 2 },
  addBtn: { backgroundColor: "#10B981", paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10 },
  addBtnLarge: { backgroundColor: "#10B981", paddingHorizontal: 22, paddingVertical: 14, borderRadius: 12, marginTop: 14 },
  addBtnText: { color: "#052E16", fontWeight: "800", fontSize: 15 },
  tableRow: { maxHeight: 48, marginBottom: 14 },
  tableChip: { backgroundColor: "#1E293B", paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, marginRight: 8 },
  tableChipOccupied: { backgroundColor: "#1E3A2F", borderWidth: 1, borderColor: "#10B981" },
  tableChipActive: { backgroundColor: "#059669" },
  tableText: { color: "#F8FAFC", fontWeight: "700" },
  menuArea: { flex: 1 },
  emptyBox: { borderWidth: 1, borderStyle: "dashed", borderColor: "#334155", borderRadius: 16, padding: 32, alignItems: "center", marginTop: 24 },
  emptyTitle: { color: "#F8FAFC", fontSize: 18, fontWeight: "700" },
  emptySub: { color: "#94A3B8", textAlign: "center", marginTop: 6 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  menuCard: { width: "48%", backgroundColor: "#1E293B", padding: 14, borderRadius: 14 },
  cardTopRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 6 },
  emoji: { fontSize: 28 },
  qtyBadge: { backgroundColor: "#10B981", borderRadius: 12, paddingHorizontal: 8, paddingVertical: 2 },
  qtyBadgeText: { color: "#052E16", fontWeight: "800", fontSize: 12 },
  itemName: { color: "#F8FAFC", fontSize: 15, fontWeight: "700" },
  itemPrice: { color: "#34D399", fontSize: 18, fontWeight: "800", marginTop: 4 },
  cartBar: { backgroundColor: "#1E293B", padding: 14, borderRadius: 14, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  cartLabel: { color: "#94A3B8", fontSize: 12 },
  cartTotal: { color: "#F8FAFC", fontSize: 20, fontWeight: "800" },
  cartActions: { flexDirection: "row", gap: 8 },
  clearBtn: { backgroundColor: "#334155", paddingHorizontal: 14, paddingVertical: 12, borderRadius: 10 },
  payBtn: { backgroundColor: "#10B981", paddingHorizontal: 16, paddingVertical: 12, borderRadius: 10 },
  btnText: { color: "#F8FAFC", fontWeight: "700" },
  modalBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.78)", justifyContent: "center", padding: 16 },
  modalCard: { backgroundColor: "#1E293B", borderRadius: 16, padding: 18, maxHeight: "90%" },
  modalTitle: { color: "#F8FAFC", fontSize: 18, fontWeight: "800" },
  billHeaderRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 10 },
  billSubHeader: { color: "#10B981", fontSize: 12, marginTop: 2 },
  closeIconBtn: { backgroundColor: "#334155", paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  billItemsList: { maxHeight: 220, borderTopWidth: 1, borderBottomWidth: 1, borderColor: "#334155", paddingVertical: 6 },
  billItemRow: { flexDirection: "row", alignItems: "center", paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: "#0F172A" },
  billItemName: { color: "#F8FAFC", fontSize: 14, fontWeight: "700" },
  billItemRate: { color: "#94A3B8", fontSize: 12, marginTop: 2 },
  qtyStepper: { flexDirection: "row", alignItems: "center", backgroundColor: "#0F172A", borderRadius: 8, paddingHorizontal: 4, marginRight: 10 },
  stepBtn: { paddingHorizontal: 10, paddingVertical: 4 },
  stepBtnText: { color: "#34D399", fontSize: 16, fontWeight: "800" },
  stepQtyText: { color: "#F8FAFC", fontSize: 14, fontWeight: "700", minWidth: 20, textAlign: "center" },
  billLineTotal: { color: "#F8FAFC", fontSize: 14, fontWeight: "800", minWidth: 54, textAlign: "right" },
  totalsBox: { marginTop: 10, gap: 4 },
  totalRow: { flexDirection: "row", justifyContent: "space-between" },
  totalLabel: { color: "#94A3B8", fontSize: 13 },
  totalValue: { color: "#CBD5E1", fontSize: 13, fontWeight: "600" },
  grandTotalRow: { marginTop: 6, paddingTop: 6, borderTopWidth: 1, borderTopColor: "#334155" },
  grandTotalLabel: { color: "#F8FAFC", fontSize: 16, fontWeight: "800" },
  grandTotalValue: { color: "#34D399", fontSize: 18, fontWeight: "800" },
  qrSection: { alignItems: "center", marginTop: 12 },
  qrWrapper: { backgroundColor: "#FFFFFF", padding: 12, borderRadius: 12 },
  noUpiBox: { backgroundColor: "#0F172A", borderWidth: 1, borderColor: "#F59E0B", borderRadius: 10, padding: 10 },
  noUpiText: { color: "#FBBF24", fontSize: 12, textAlign: "center" },
  billActionsCol: { marginTop: 14, gap: 8 },
  qrToggleBtn: { backgroundColor: "#0F172A", borderWidth: 1, borderColor: "#10B981", paddingVertical: 11, borderRadius: 10, alignItems: "center" },
  qrToggleText: { color: "#34D399", fontWeight: "800", fontSize: 14 },
  settleRow: { flexDirection: "row", gap: 8 },
  label: { color: "#CBD5E1", fontSize: 13, fontWeight: "600", marginTop: 10, marginBottom: 6 },
  presetChip: { backgroundColor: "#0F172A", paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, marginRight: 8 },
  presetText: { color: "#34D399", fontWeight: "600", fontSize: 13 },
  rowWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  emojiBtn: { backgroundColor: "#0F172A", padding: 8, borderRadius: 8 },
  emojiBtnActive: { borderWidth: 2, borderColor: "#10B981" },
  input: { backgroundColor: "#0F172A", color: "#F8FAFC", borderRadius: 10, padding: 12, fontSize: 16, marginTop: 12 },
  priceChip: { backgroundColor: "#0F172A", paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  priceChipActive: { backgroundColor: "#059669" },
  modalFooter: { flexDirection: "row", justifyContent: "flex-end", gap: 10, marginTop: 18 },
});
