import React, { useCallback, useState } from "react";
import { Modal, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import QRCode from "react-native-qrcode-svg";
import { AccessibleButton, LabeledTextInput, ScreenHeading, SelectableChip } from "../components/ui";
import { BRAND } from "../constants/brand";
import { addMenuItem, db, getMenuItems, getSettings, getTodayAnalytics, initDatabase, MenuItem, RestaurantSettings } from "../lib/db";
import { buildUpiUri } from "../lib/upi";

const QUICK_PRICES = [15, 20, 30, 50, 80, 100, 150, 200];
const EMOJIS = ["☕", "🍔", "🫓", "🍜", "🍛", "🍪", "🍲", "🍹"] as const;
const EMOJI_LABELS: Record<(typeof EMOJIS)[number], string> = {
  "☕": "Tea or Coffee",
  "🍔": "Burger or Vada Pav",
  "🫓": "Flatbread or Dosa",
  "🍜": "Noodles or Rice Bowl",
  "🍛": "Curry",
  "🍪": "Cookie or Snack",
  "🍲": "Soup or Pot Dish",
  "🍹": "Cold Drink",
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
          <ScreenHeading style={styles.brandTitle} numberOfLines={1}>{settings.restaurant_name}</ScreenHeading>
          <Text style={styles.subText}>Offline SQLite • Today: ₹{todayRevenue.toFixed(0)}</Text>
        </View>
        <AccessibleButton
          style={styles.addBtn}
          onPress={() => setShowAddModal(true)}
          accessibilityLabel="Add to Menu"
          accessibilityHint="Opens the form to add a new dish"
        >
          <Text style={styles.addBtnText}>+ Add to Menu</Text>
        </AccessibleButton>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tableRow}>
        {tables.map((t) => {
          const tableQty = (cartsByTable[t] ?? []).reduce((s, c) => s + c.qty, 0);
          const isSelected = selectedTable === t;
          const baseLabel = t === "Parcel" ? "Parcel order" : `Table ${t.slice(1)}`;
          const accessibilityLabel =
            tableQty > 0
              ? `${baseLabel}, ${tableQty} ${tableQty === 1 ? "item" : "items"} in cart`
              : baseLabel;
          return (
            <SelectableChip
              key={t}
              selected={isSelected}
              accessibilityLabel={accessibilityLabel}
              style={[
                styles.tableChip,
                tableQty > 0 && !isSelected && styles.tableChipOccupied,
                isSelected && styles.tableChipActive,
              ]}
              onPress={() => setSelectedTable(t)}
            >
              <Text style={styles.tableText}>
                {t}{tableQty > 0 ? ` (${tableQty})` : ""}
              </Text>
            </SelectableChip>
          );
        })}
      </ScrollView>

      <ScrollView style={styles.menuArea}>
        {menu.length === 0 ? (
          <View style={styles.emptyBox}>
            <ScreenHeading style={styles.emptyTitle}>No menu items yet</ScreenHeading>
            <Text style={styles.emptySub}>Tap below to add your dishes and prices in seconds.</Text>
            <AccessibleButton
              style={styles.addBtnLarge}
              onPress={() => setShowAddModal(true)}
              accessibilityLabel="Add to Menu"
              accessibilityHint="Opens the form to add a new dish"
            >
              <Text style={styles.addBtnText}>+ Add to Menu</Text>
            </AccessibleButton>
          </View>
        ) : (
          <View style={styles.grid}>
            {menu.map((item) => {
              const inCartQty = activeCart.find((c) => c.item.id === item.id)?.qty ?? 0;
              return (
                <AccessibleButton
                  key={item.id}
                  accessible={true}
                  accessibilityLabel={`${item.name}, ${item.is_veg ? "Veg" : "Non-veg"}, ₹${item.price}${inCartQty > 0 ? `, ${inCartQty} in cart` : ""}`}
                  accessibilityHint="Adds one item to the order"
                  style={styles.menuCard}
                  onPress={() => addToCart(item)}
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
                </AccessibleButton>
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
            <AccessibleButton
              style={styles.clearBtn}
              onPress={clearCurrentTableCart}
              accessibilityLabel="Clear cart"
              accessibilityHint="Removes all items from the current order"
            >
              <Text style={styles.btnText}>Clear</Text>
            </AccessibleButton>
            <AccessibleButton
              style={styles.payBtn}
              onPress={openBillModal}
              accessibilityLabel="View Bill"
              accessibilityHint="Opens the itemized bill and payment options"
            >
              <Text style={styles.btnText}>View Bill</Text>
            </AccessibleButton>
          </View>
        </View>
      )}

      <Modal visible={showAddModal} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <ScreenHeading style={styles.modalTitle}>Add Dish to {settings.restaurant_name}</ScreenHeading>
            <Text style={styles.label}>Quick Tap Presets:</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {DISH_PRESETS.map((p) => (
                <AccessibleButton
                  key={p.name}
                  style={styles.presetChip}
                  accessibilityLabel={`Preset ${p.name}, ${p.veg ? "Veg" : "Non-veg"}, ₹${p.price}`}
                  accessibilityHint="Fills dish name, price, and icon"
                  onPress={() => { setDishName(p.name); setDishPrice(p.price); setDishEmoji(p.emoji); setIsVeg(p.veg); }}
                >
                  <Text style={styles.presetText}>{p.emoji} {p.name} (₹{p.price})</Text>
                </AccessibleButton>
              ))}
            </ScrollView>
            <Text style={styles.label}>Pick Icon:</Text>
            <View style={styles.rowWrap}>
              {EMOJIS.map((em) => (
                <SelectableChip
                  key={em}
                  selected={dishEmoji === em}
                  accessibilityLabel={`${EMOJI_LABELS[em]} icon`}
                  style={[styles.emojiBtn, dishEmoji === em && styles.emojiBtnActive]}
                  onPress={() => setDishEmoji(em)}
                >
                  <Text style={{ fontSize: 22 }}>{em}</Text>
                </SelectableChip>
              ))}
            </View>
            <LabeledTextInput
              label="Dish Name"
              labelStyle={styles.label}
              style={[styles.input, { marginTop: 0 }]}
              placeholder="Dish Name (e.g., Paneer Roll)"
              placeholderTextColor="#64748B"
              value={dishName}
              onChangeText={setDishName}
            />
            <Text style={styles.label}>Price: ₹{dishPrice}</Text>
            <View style={styles.rowWrap}>
              {QUICK_PRICES.map((amt) => (
                <SelectableChip
                  key={amt}
                  selected={dishPrice === amt}
                  accessibilityLabel={`₹${amt}`}
                  style={[styles.priceChip, dishPrice === amt && styles.priceChipActive]}
                  onPress={() => setDishPrice(amt)}
                >
                  <Text style={styles.btnText}>₹{amt}</Text>
                </SelectableChip>
              ))}
            </View>
            <View style={styles.modalFooter}>
              <AccessibleButton
                style={styles.clearBtn}
                onPress={() => setShowAddModal(false)}
                accessibilityLabel="Cancel"
                accessibilityHint="Closes the add dish dialog"
              >
                <Text style={styles.btnText}>Cancel</Text>
              </AccessibleButton>
              <AccessibleButton
                style={styles.payBtn}
                onPress={handleAddDish}
                accessibilityLabel="Add to Menu List"
                accessibilityHint="Saves the new dish to the menu"
              >
                <Text style={styles.btnText}>✓ Add to Menu List</Text>
              </AccessibleButton>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={showBillModal} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.billHeaderRow}>
              <View>
                <ScreenHeading style={styles.modalTitle}>{selectedTable} • Itemized Bill</ScreenHeading>
                <Text style={styles.billSubHeader}>{settings.restaurant_name}</Text>
              </View>
              <AccessibleButton
                style={styles.closeIconBtn}
                onPress={() => setShowBillModal(false)}
                accessibilityLabel="Close bill"
                accessibilityHint="Closes the itemized bill dialog"
              >
                <Text style={styles.btnText}>✕</Text>
              </AccessibleButton>
            </View>

            <ScrollView style={styles.billItemsList}>
              {activeCart.map(({ item, qty }) => (
                <View key={item.id} style={styles.billItemRow}>
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <Text style={styles.billItemName}>{item.emoji} {item.name}</Text>
                    <Text style={styles.billItemRate}>₹{item.price} × {qty}</Text>
                  </View>
                  <View style={styles.qtyStepper}>
                    <AccessibleButton
                      style={styles.stepBtn}
                      onPress={() => updateItemQty(item.id, -1)}
                      accessibilityLabel={`Decrease quantity of ${item.name}`}
                      accessibilityHint={`Current quantity is ${qty}`}
                    >
                      <Text style={styles.stepBtnText}>−</Text>
                    </AccessibleButton>
                    <Text style={styles.stepQtyText}>{qty}</Text>
                    <AccessibleButton
                      style={styles.stepBtn}
                      onPress={() => updateItemQty(item.id, 1)}
                      accessibilityLabel={`Increase quantity of ${item.name}`}
                      accessibilityHint={`Current quantity is ${qty}`}
                    >
                      <Text style={styles.stepBtnText}>+</Text>
                    </AccessibleButton>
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
                  <AccessibleButton
                    style={styles.noUpiBox}
                    accessibilityLabel="Configure UPI ID in Setup"
                    accessibilityHint="No UPI ID set yet. Opens Setup screen to add it"
                    onPress={() => { setShowBillModal(false); router.push("/setup"); }}
                  >
                    <Text style={styles.noUpiText}>No UPI ID set yet. Tap here to add it in Setup.</Text>
                  </AccessibleButton>
                )}
              </View>
            )}

            <View style={styles.billActionsCol}>
              <AccessibleButton
                style={styles.qrToggleBtn}
                onPress={() => setShowQrInBill((prev) => !prev)}
                accessibilityLabel={showQrInBill ? "Hide UPI QR Code" : "Show UPI QR Code"}
                accessibilityState={{ expanded: showQrInBill }}
              >
                <Text style={styles.qrToggleText}>
                  {showQrInBill ? "Hide UPI QR Code" : "Show UPI QR Code"}
                </Text>
              </AccessibleButton>

              <View style={styles.settleRow}>
                <AccessibleButton
                  style={[styles.clearBtn, { flex: 1, alignItems: "center" }]}
                  onPress={() => handleSettleOrder("CASH")}
                  accessibilityLabel="Settle Cash"
                  accessibilityHint="Records the bill as settled by cash"
                >
                  <Text style={styles.btnText}>Settle Cash</Text>
                </AccessibleButton>
                <AccessibleButton
                  style={[styles.payBtn, { flex: 1, alignItems: "center" }]}
                  onPress={() => handleSettleOrder("UPI")}
                  accessibilityLabel="Settle UPI"
                  accessibilityHint="Records the bill as settled by UPI"
                >
                  <Text style={styles.btnText}>Settle UPI ✓</Text>
                </AccessibleButton>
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
