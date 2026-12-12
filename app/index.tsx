import React, { useCallback, useState } from "react";
import { Modal, Platform, ScrollView, StatusBar, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import QRCode from "react-native-qrcode-svg";
import { AccessibleFormField } from "../components/AccessibleFormField";
import { BRAND } from "../constants/brand";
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
  const [cart, setCart] = useState<{ item: MenuItem; qty: number }[]>([]);
  const [todayRevenue, setTodayRevenue] = useState(0);

  const [showAddModal, setShowAddModal] = useState(false);
  const [dishName, setDishName] = useState("");
  const [dishPrice, setDishPrice] = useState(50);
  const [dishEmoji, setDishEmoji] = useState("☕");
  const [isVeg, setIsVeg] = useState(1);
  const [dishNameError, setDishNameError] = useState("");
  const [dishPriceError, setDishPriceError] = useState("");

  const [showBillModal, setShowBillModal] = useState(false);

  const openAddModal = () => {
    setDishNameError("");
    setDishPriceError("");
    setShowAddModal(true);
  };

  const closeAddModal = () => {
    setDishNameError("");
    setDishPriceError("");
    setShowAddModal(false);
  };

  const refreshData = useCallback(() => {
    initDatabase();
    const s = getSettings();
    setSettings(s);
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

  const handleAddDish = () => {
    const trimmedName = dishName.trim();
    let hasError = false;

    if (!trimmedName) {
      setDishNameError("Please enter a dish name.");
      hasError = true;
    } else {
      setDishNameError("");
    }

    if (!Number.isFinite(dishPrice) || dishPrice <= 0) {
      setDishPriceError("Please select a valid price greater than ₹0.");
      hasError = true;
    } else {
      setDishPriceError("");
    }

    if (hasError) return;

    addMenuItem({
      name: trimmedName,
      price: dishPrice,
      cost: Math.round(dishPrice * 0.4),
      category: "Menu",
      emoji: dishEmoji,
      is_veg: isVeg,
    });
    setDishName("");
    setDishPrice(50);
    setDishNameError("");
    setDishPriceError("");
    refreshData();
    setShowAddModal(false);
  };

  const addToCart = (item: MenuItem) => {
    setCart((prev) => {
      const existing = prev.find((c) => c.item.id === item.id);
      if (existing) return prev.map((c) => (c.item.id === item.id ? { ...c, qty: c.qty + 1 } : c));
      return [...prev, { item, qty: 1 }];
    });
  };

  const subtotal = cart.reduce((sum, c) => sum + c.item.price * c.qty, 0);
  const gst = Math.round(subtotal * (settings.gst_rate / 100) * 100) / 100;
  const grandTotal = subtotal + gst;

  const handleSettleOrder = (mode: "UPI" | "CASH") => {
    if (grandTotal <= 0) return;
    db.runSync(
      "INSERT INTO orders (table_label, subtotal, gst_amount, total, payment_mode) VALUES (?, ?, ?, ?, ?)",
      [selectedTable, subtotal, gst, grandTotal, mode]
    );
    setCart([]);
    setShowBillModal(false);
    refreshData();
  };

  return (
    <View style={[styles.container, { paddingTop: Math.max(insets.top, 28) + 12 }]}>
      <View style={styles.header}>
        <View style={{ flex: 1, paddingRight: 8 }}>
          <Text style={styles.brandTitle} numberOfLines={1}>{settings.restaurant_name}</Text>
          <Text style={styles.subText}>Offline SQLite • Today: ₹{todayRevenue.toFixed(0)}</Text>
        </View>
        <TouchableOpacity style={styles.addBtn} onPress={openAddModal}>
          <Text style={styles.addBtnText}>+ Add to Menu</Text>
        </TouchableOpacity>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tableRow}>
        {tables.map((t) => (
          <TouchableOpacity key={t} style={[styles.tableChip, selectedTable === t && styles.tableChipActive]} onPress={() => setSelectedTable(t)}>
            <Text style={styles.tableText}>{t}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      <ScrollView style={styles.menuArea}>
        {menu.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyTitle}>No menu items yet</Text>
            <Text style={styles.emptySub}>Tap below to add your dishes and prices in seconds.</Text>
            <TouchableOpacity style={styles.addBtnLarge} onPress={openAddModal}>
              <Text style={styles.addBtnText}>+ Add to Menu</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.grid}>
            {menu.map((item) => (
              <TouchableOpacity key={item.id} style={styles.menuCard} onPress={() => addToCart(item)}>
                <Text style={styles.emoji}>{item.emoji}</Text>
                <Text style={styles.itemName} numberOfLines={1}>{item.is_veg ? "🟢" : "🔴"} {item.name}</Text>
                <Text style={styles.itemPrice}>₹{item.price}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </ScrollView>

      {cart.length > 0 && (
        <View style={styles.cartBar}>
          <View>
            <Text style={styles.cartLabel}>
              {selectedTable} • {cart.reduce((s, c) => s + c.qty, 0)} items {settings.gst_rate > 0 ? `(incl. ${settings.gst_rate}% GST)` : "(No GST)"}
            </Text>
            <Text style={styles.cartTotal}>₹{grandTotal.toFixed(2)}</Text>
          </View>
          <View style={styles.cartActions}>
            <TouchableOpacity style={styles.clearBtn} onPress={() => setCart([])}>
              <Text style={styles.btnText}>Clear</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.payBtn} onPress={() => setShowBillModal(true)}>
              <Text style={styles.btnText}>Bill & UPI QR</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      <Modal visible={showAddModal} animationType="slide" transparent onRequestClose={closeAddModal}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              <Text style={styles.modalTitle}>Add Dish to {settings.restaurant_name}</Text>
              <Text style={styles.label}>Quick Tap Presets:</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                {DISH_PRESETS.map((p) => (
                  <TouchableOpacity
                    key={p.name}
                    style={styles.presetChip}
                    onPress={() => {
                      setDishName(p.name);
                      setDishPrice(p.price);
                      setDishEmoji(p.emoji);
                      setIsVeg(p.veg);
                      setDishNameError("");
                      setDishPriceError("");
                    }}
                  >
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
              <AccessibleFormField
                label="Dish Name"
                placeholder="e.g., Paneer Roll"
                hint="Enter the name of the dish to add to your menu."
                value={dishName}
                onChangeText={(text) => {
                  setDishName(text);
                  if (dishNameError) setDishNameError("");
                }}
                error={dishNameError}
                inputStyle={styles.input}
              />
              <Text style={styles.label}>Price: ₹{dishPrice}</Text>
              <View style={styles.rowWrap}>
                {QUICK_PRICES.map((amt) => (
                  <TouchableOpacity
                    key={amt}
                    style={[styles.priceChip, dishPrice === amt && styles.priceChipActive]}
                    onPress={() => {
                      setDishPrice(amt);
                      if (dishPriceError) setDishPriceError("");
                    }}
                  >
                    <Text style={styles.btnText}>₹{amt}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              {dishPriceError ? (
                <Text
                  style={styles.errorText}
                  accessibilityLiveRegion="polite"
                  accessibilityRole="alert"
                >
                  {dishPriceError}
                </Text>
              ) : null}
              <View style={styles.modalFooter}>
                <TouchableOpacity style={styles.clearBtn} onPress={closeAddModal}>
                  <Text style={styles.btnText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.payBtn} onPress={handleAddDish}>
                  <Text style={styles.btnText}>✓ Add to Menu List</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      <Modal visible={showBillModal} animationType="fade" transparent>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { alignItems: "center" }]}>
            <Text style={styles.modalTitle}>{selectedTable} • Scan to Pay ₹{grandTotal.toFixed(2)}</Text>
            {settings.upi_id ? (
              <View style={styles.qrWrapper}>
                <QRCode
                  value={buildUpiUri({
                    upiId: settings.upi_id,
                    payeeName: settings.restaurant_name,
                    amount: grandTotal,
                    billNote: `${BRAND.defaultUpiNotePrefix} ${selectedTable}`,
                  })}
                  size={180}
                />
              </View>
            ) : (
              <TouchableOpacity style={styles.noUpiBox} onPress={() => { setShowBillModal(false); router.push("/setup"); }}>
                <Text style={styles.noUpiText}>No UPI ID configured yet. Tap here to add your UPI ID in Setup, or settle as Cash below.</Text>
              </TouchableOpacity>
            )}
            <View style={styles.modalFooter}>
              <TouchableOpacity style={styles.clearBtn} onPress={() => handleSettleOrder("CASH")}>
                <Text style={styles.btnText}>Paid Cash</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.payBtn} onPress={() => handleSettleOrder("UPI")}>
                <Text style={styles.btnText}>Paid UPI ✓</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#0B1120", paddingHorizontal: 16, paddingBottom: 12, paddingTop: Platform.OS === "android" ? (StatusBar.currentHeight ?? 24) + 10 : 16 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 14 },
  brandTitle: { color: "#F8FAFC", fontSize: 22, fontWeight: "800" },
  subText: { color: "#10B981", fontSize: 12, marginTop: 2 },
  addBtn: { backgroundColor: "#10B981", paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10 },
  addBtnLarge: { backgroundColor: "#10B981", paddingHorizontal: 22, paddingVertical: 14, borderRadius: 12, marginTop: 14 },
  addBtnText: { color: "#052E16", fontWeight: "800", fontSize: 15 },
  tableRow: { maxHeight: 48, marginBottom: 14 },
  tableChip: { backgroundColor: "#1E293B", paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, marginRight: 8 },
  tableChipActive: { backgroundColor: "#059669" },
  tableText: { color: "#F8FAFC", fontWeight: "700" },
  menuArea: { flex: 1 },
  emptyBox: { borderWidth: 1, borderStyle: "dashed", borderColor: "#334155", borderRadius: 16, padding: 32, alignItems: "center", marginTop: 24 },
  emptyTitle: { color: "#F8FAFC", fontSize: 18, fontWeight: "700" },
  emptySub: { color: "#94A3B8", textAlign: "center", marginTop: 6 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  menuCard: { width: "48%", backgroundColor: "#1E293B", padding: 14, borderRadius: 14 },
  emoji: { fontSize: 28, marginBottom: 6 },
  itemName: { color: "#F8FAFC", fontSize: 15, fontWeight: "700" },
  itemPrice: { color: "#34D399", fontSize: 18, fontWeight: "800", marginTop: 4 },
  cartBar: { backgroundColor: "#1E293B", padding: 14, borderRadius: 14, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  cartLabel: { color: "#94A3B8", fontSize: 12 },
  cartTotal: { color: "#F8FAFC", fontSize: 20, fontWeight: "800" },
  cartActions: { flexDirection: "row", gap: 8 },
  clearBtn: { backgroundColor: "#334155", paddingHorizontal: 14, paddingVertical: 12, borderRadius: 10 },
  payBtn: { backgroundColor: "#10B981", paddingHorizontal: 16, paddingVertical: 12, borderRadius: 10 },
  btnText: { color: "#F8FAFC", fontWeight: "700" },
  modalBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.75)", justifyContent: "center", padding: 18 },
  modalCard: { backgroundColor: "#1E293B", borderRadius: 16, padding: 18, maxHeight: "90%" },
  modalTitle: { color: "#F8FAFC", fontSize: 18, fontWeight: "800", marginBottom: 12 },
  label: { color: "#CBD5E1", fontSize: 13, fontWeight: "600", marginTop: 10, marginBottom: 6 },
  presetChip: { backgroundColor: "#0F172A", paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, marginRight: 8 },
  presetText: { color: "#34D399", fontWeight: "600", fontSize: 13 },
  rowWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  emojiBtn: { backgroundColor: "#0F172A", padding: 8, borderRadius: 8 },
  emojiBtnActive: { borderWidth: 2, borderColor: "#10B981" },
  input: { fontSize: 16 },
  errorText: { color: "#FCA5A5", fontSize: 12, fontWeight: "600", marginTop: 6 },
  priceChip: { backgroundColor: "#0F172A", paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  priceChipActive: { backgroundColor: "#059669" },
  modalFooter: { flexDirection: "row", justifyContent: "flex-end", gap: 10, marginTop: 18 },
  qrWrapper: { backgroundColor: "#FFFFFF", padding: 14, borderRadius: 12, marginVertical: 12 },
  noUpiBox: { backgroundColor: "#0F172A", borderWidth: 1, borderColor: "#F59E0B", borderRadius: 12, padding: 14, marginVertical: 12 },
  noUpiText: { color: "#FBBF24", fontSize: 13, textAlign: "center", lineHeight: 19 },
});
