import React, { useCallback, useState } from "react";
import { Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import QRCode from "react-native-qrcode-svg";
import { ActionButton } from "../components/ui/ActionButton";
import { FormTextInput } from "../components/ui/FormTextInput";
import { SelectableChip } from "../components/ui/SelectableChip";
import { BRAND } from "../constants/brand";
import { THEME } from "../constants/theme";
import { addMenuItem, db, getMenuItems, getSettings, getTodayAnalytics, initDatabase, MenuItem, RestaurantSettings } from "../lib/db";
import { buildUpiUri } from "../lib/upi";

const QUICK_PRICES = [15, 20, 30, 50, 80, 100, 150, 200];
const EMOJIS = ["☕", "🍔", "🫓", "🍜", "🍛", "🍪", "🍲", "🍹"];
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

  const activeCart = cartsByTable[selectedTable] ?? [];

  const handleAddDish = () => {
    if (!dishName.trim() || dishPrice <= 0) return;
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
          <Text style={styles.brandTitle} numberOfLines={1}>{settings.restaurant_name}</Text>
          <Text style={styles.subText}>Offline SQLite • Today: ₹{todayRevenue.toFixed(0)}</Text>
        </View>
        <ActionButton label="+ Add to Menu" onPress={() => setShowAddModal(true)} style={styles.addBtn} />
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tableRow}>
        {tables.map((t) => {
          const tableQty = (cartsByTable[t] ?? []).reduce((s, c) => s + c.qty, 0);
          const isSelected = selectedTable === t;
          return (
            <SelectableChip
              key={t}
              label={`${t}${tableQty > 0 ? ` (${tableQty})` : ""}`}
              selected={isSelected}
              occupied={tableQty > 0}
              onPress={() => setSelectedTable(t)}
              surface="screen"
              style={styles.tableChip}
            />
          );
        })}
      </ScrollView>

      <ScrollView style={styles.menuArea}>
        {menu.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyTitle}>No menu items yet</Text>
            <Text style={styles.emptySub}>Tap below to add your dishes and prices in seconds.</Text>
            <ActionButton label="+ Add to Menu" onPress={() => setShowAddModal(true)} style={styles.addBtnLarge} />
          </View>
        ) : (
          <View style={styles.grid}>
            {menu.map((item) => {
              const inCartQty = activeCart.find((c) => c.item.id === item.id)?.qty ?? 0;
              return (
                <TouchableOpacity key={item.id} style={styles.menuCard} onPress={() => addToCart(item)}>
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
            <ActionButton variant="secondary" label="Clear" onPress={clearCurrentTableCart} style={styles.clearBtn} />
            <ActionButton variant="primary" label="View Bill" onPress={openBillModal} style={styles.payBtn} />
          </View>
        </View>
      )}

      <Modal visible={showAddModal} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Add Dish to {settings.restaurant_name}</Text>
            <Text style={styles.label}>Quick Tap Presets:</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {DISH_PRESETS.map((p) => (
                <TouchableOpacity key={p.name} style={styles.presetChip} onPress={() => { setDishName(p.name); setDishPrice(p.price); setDishEmoji(p.emoji); setIsVeg(p.veg); }}>
                  <Text style={styles.presetText}>{p.emoji} {p.name} (₹{p.price})</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            <Text style={styles.label}>Pick Icon:</Text>
            <View style={styles.rowWrap}>
              {EMOJIS.map((em) => (
                <TouchableOpacity key={em} style={[styles.emojiBtn, dishEmoji === em && styles.emojiBtnActive]} onPress={() => setDishEmoji(em)}>
                  <Text style={{ fontSize: 22 }}>{em}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <FormTextInput style={styles.input} placeholder="Dish Name (e.g., Paneer Roll)" value={dishName} onChangeText={setDishName} />
            <Text style={styles.label}>Price: ₹{dishPrice}</Text>
            <View style={styles.rowWrap}>
              {QUICK_PRICES.map((amt) => (
                <SelectableChip
                  key={amt}
                  label={`₹${amt}`}
                  selected={dishPrice === amt}
                  onPress={() => setDishPrice(amt)}
                  surface="card"
                  style={styles.priceChip}
                />
              ))}
            </View>
            <View style={styles.modalFooter}>
              <ActionButton variant="secondary" label="Cancel" onPress={() => setShowAddModal(false)} style={styles.clearBtn} />
              <ActionButton variant="primary" label="✓ Add to Menu List" onPress={handleAddDish} style={styles.payBtn} />
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={showBillModal} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.billHeaderRow}>
              <View>
                <Text style={styles.modalTitle}>{selectedTable} • Itemized Bill</Text>
                <Text style={styles.billSubHeader}>{settings.restaurant_name}</Text>
              </View>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Close bill modal"
                style={styles.closeIconBtn}
                onPress={() => setShowBillModal(false)}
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
                    <TouchableOpacity style={styles.stepBtn} onPress={() => updateItemQty(item.id, -1)}>
                      <Text style={styles.stepBtnText}>−</Text>
                    </TouchableOpacity>
                    <Text style={styles.stepQtyText}>{qty}</Text>
                    <TouchableOpacity style={styles.stepBtn} onPress={() => updateItemQty(item.id, 1)}>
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
                  <TouchableOpacity style={styles.noUpiBox} onPress={() => { setShowBillModal(false); router.push("/setup"); }}>
                    <Text style={styles.noUpiText}>No UPI ID set yet. Tap here to add it in Setup.</Text>
                  </TouchableOpacity>
                )}
              </View>
            )}
            <View style={styles.billActionsCol}>
              <TouchableOpacity
                accessibilityRole="button"
                style={styles.qrToggleBtn}
                onPress={() => setShowQrInBill((prev) => !prev)}
              >
                <Text style={styles.qrToggleText}>
                  {showQrInBill ? "Hide UPI QR Code" : "Show UPI QR Code"}
                </Text>
              </TouchableOpacity>

              <View style={styles.settleRow}>
                <ActionButton
                  variant="secondary"
                  label="Settle Cash"
                  onPress={() => handleSettleOrder("CASH")}
                  style={[styles.clearBtn, styles.settleBtn]}
                />
                <ActionButton
                  variant="primary"
                  label="Settle UPI ✓"
                  onPress={() => handleSettleOrder("UPI")}
                  style={[styles.payBtn, styles.settleBtn]}
                />
              </View>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: THEME.surface.screen, paddingHorizontal: 16, paddingBottom: 12 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 14 },
  brandTitle: { color: THEME.text.primary, fontSize: 22, fontWeight: "800" },
  subText: { color: THEME.text.accent, fontSize: 12, marginTop: 2 },
  addBtn: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10 },
  addBtnLarge: { paddingHorizontal: 22, paddingVertical: 14, borderRadius: 12, marginTop: 14 },
  tableRow: { maxHeight: 48, marginBottom: 14 },
  tableChip: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, marginRight: 8 },
  menuArea: { flex: 1 },
  emptyBox: { borderWidth: 1, borderStyle: "dashed", borderColor: THEME.border.dashed, borderRadius: 16, padding: 32, alignItems: "center", marginTop: 24 },
  emptyTitle: { color: THEME.text.primary, fontSize: 18, fontWeight: "700" },
  emptySub: { color: THEME.text.muted, textAlign: "center", marginTop: 6 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  menuCard: { width: "48%", backgroundColor: THEME.surface.card, padding: 14, borderRadius: 14 },
  cardTopRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 6 },
  emoji: { fontSize: 28 },
  qtyBadge: { backgroundColor: THEME.action.primary.background, borderRadius: 12, paddingHorizontal: 8, paddingVertical: 2 },
  qtyBadgeText: { color: THEME.action.primary.foreground, fontWeight: "800", fontSize: 12 },
  itemName: { color: THEME.text.primary, fontSize: 15, fontWeight: "700" },
  itemPrice: { color: THEME.text.accentLight, fontSize: 18, fontWeight: "800", marginTop: 4 },
  cartBar: { backgroundColor: THEME.surface.card, padding: 14, borderRadius: 14, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  cartLabel: { color: THEME.text.muted, fontSize: 12 },
  cartTotal: { color: THEME.text.primary, fontSize: 20, fontWeight: "800" },
  cartActions: { flexDirection: "row", gap: 8 },
  clearBtn: { paddingHorizontal: 14, paddingVertical: 12, borderRadius: 10 },
  payBtn: { paddingHorizontal: 16, paddingVertical: 12, borderRadius: 10 },
  btnText: { color: THEME.action.secondary.foreground, fontWeight: "700" },
  modalBackdrop: { flex: 1, backgroundColor: THEME.surface.backdrop, justifyContent: "center", padding: 16 },
  modalCard: { backgroundColor: THEME.surface.card, borderRadius: 16, padding: 18, maxHeight: "90%" },
  modalTitle: { color: THEME.text.primary, fontSize: 18, fontWeight: "800" },
  billHeaderRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 10 },
  billSubHeader: { color: THEME.text.accent, fontSize: 12, marginTop: 2 },
  closeIconBtn: { backgroundColor: THEME.action.secondary.background, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  billItemsList: { maxHeight: 220, borderTopWidth: 1, borderBottomWidth: 1, borderColor: THEME.border.dashed, paddingVertical: 6 },
  billItemRow: { flexDirection: "row", alignItems: "center", paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: THEME.surface.input },
  billItemName: { color: THEME.text.primary, fontSize: 14, fontWeight: "700" },
  billItemRate: { color: THEME.text.muted, fontSize: 12, marginTop: 2 },
  qtyStepper: { flexDirection: "row", alignItems: "center", backgroundColor: THEME.surface.input, borderRadius: 8, paddingHorizontal: 4, marginRight: 10 },
  stepBtn: { paddingHorizontal: 10, paddingVertical: 4 },
  stepBtnText: { color: THEME.text.accentLight, fontSize: 16, fontWeight: "800" },
  stepQtyText: { color: THEME.text.primary, fontSize: 14, fontWeight: "700", minWidth: 20, textAlign: "center" },
  billLineTotal: { color: THEME.text.primary, fontSize: 14, fontWeight: "800", minWidth: 54, textAlign: "right" },
  totalsBox: { marginTop: 10, gap: 4 },
  totalRow: { flexDirection: "row", justifyContent: "space-between" },
  totalLabel: { color: THEME.text.muted, fontSize: 13 },
  totalValue: { color: THEME.text.secondary, fontSize: 13, fontWeight: "600" },
  grandTotalRow: { marginTop: 6, paddingTop: 6, borderTopWidth: 1, borderTopColor: THEME.border.dashed },
  grandTotalLabel: { color: THEME.text.primary, fontSize: 16, fontWeight: "800" },
  grandTotalValue: { color: THEME.text.accentLight, fontSize: 18, fontWeight: "800" },
  qrSection: { alignItems: "center", marginTop: 12 },
  qrWrapper: { backgroundColor: THEME.surface.qr, padding: 12, borderRadius: 12 },
  noUpiBox: { backgroundColor: THEME.surface.input, borderWidth: 1, borderColor: THEME.border.warning, borderRadius: 10, padding: 10 },
  noUpiText: { color: THEME.text.warning, fontSize: 12, textAlign: "center" },
  billActionsCol: { marginTop: 14, gap: 8 },
  qrToggleBtn: { backgroundColor: THEME.surface.input, borderWidth: 1, borderColor: THEME.border.inputFocus, paddingVertical: 11, borderRadius: 10, alignItems: "center" },
  qrToggleText: { color: THEME.text.accentLight, fontWeight: "800", fontSize: 14 },
  settleRow: { flexDirection: "row", gap: 8 },
  settleBtn: { flex: 1 },
  label: { color: THEME.text.secondary, fontSize: 13, fontWeight: "600", marginTop: 10, marginBottom: 6 },
  presetChip: { backgroundColor: THEME.surface.input, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, marginRight: 8 },
  presetText: { color: THEME.text.accentLight, fontWeight: "600", fontSize: 13 },
  rowWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  emojiBtn: { backgroundColor: THEME.surface.input, padding: 8, borderRadius: 8 },
  emojiBtnActive: { borderWidth: 2, borderColor: THEME.border.inputFocus },
  input: { fontSize: 16, marginTop: 12 },
  priceChip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  modalFooter: { flexDirection: "row", justifyContent: "flex-end", gap: 10, marginTop: 18 },
});
