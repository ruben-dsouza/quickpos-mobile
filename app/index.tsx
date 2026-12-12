import React, { useCallback, useMemo, useState } from "react";
import { FlatList, ListRenderItem, Modal, Platform, ScrollView, StatusBar, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import QRCode from "react-native-qrcode-svg";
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

const keyExtractor = (item: MenuItem) => String(item.id);

export interface NewDishInput {
  name: string;
  price: number;
  emoji: string;
  is_veg: number;
}

interface MenuCardProps {
  item: MenuItem;
  onPress: (item: MenuItem) => void;
}

export const MenuCard = React.memo(function MenuCard({ item, onPress }: MenuCardProps) {
  const handlePress = useCallback(() => {
    onPress(item);
  }, [onPress, item]);

  return (
    <TouchableOpacity style={styles.menuCard} onPress={handlePress}>
      <Text style={styles.emoji}>{item.emoji}</Text>
      <Text style={styles.itemName} numberOfLines={1}>{item.is_veg ? "🟢" : "🔴"} {item.name}</Text>
      <Text style={styles.itemPrice}>₹{item.price}</Text>
    </TouchableOpacity>
  );
});

interface AddDishModalProps {
  visible: boolean;
  restaurantName: string;
  onClose: () => void;
  onAddDish: (dish: NewDishInput) => void;
}

export const AddDishModal = React.memo(function AddDishModal({
  visible,
  restaurantName,
  onClose,
  onAddDish,
}: AddDishModalProps) {
  const [dishName, setDishName] = useState("");
  const [dishPrice, setDishPrice] = useState(50);
  const [dishEmoji, setDishEmoji] = useState("☕");
  const [isVeg, setIsVeg] = useState(1);

  const handleSubmit = useCallback(() => {
    const trimmedName = dishName.trim();
    if (!trimmedName || dishPrice <= 0) return;
    onAddDish({
      name: trimmedName,
      price: dishPrice,
      emoji: dishEmoji,
      is_veg: isVeg,
    });
    setDishName("");
    setDishPrice(50);
  }, [dishName, dishPrice, dishEmoji, isVeg, onAddDish]);

  return (
    <Modal visible={visible} animationType="slide" transparent>
      <View style={styles.modalBackdrop}>
        <View style={styles.modalCard}>
          <Text style={styles.modalTitle}>Add Dish to {restaurantName}</Text>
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
          <TextInput
            style={styles.input}
            placeholder="Dish Name (e.g., Paneer Roll)"
            placeholderTextColor="#64748B"
            value={dishName}
            onChangeText={setDishName}
          />
          <Text style={styles.label}>Price: ₹{dishPrice}</Text>
          <View style={styles.rowWrap}>
            {QUICK_PRICES.map((amt) => (
              <TouchableOpacity key={amt} style={[styles.priceChip, dishPrice === amt && styles.priceChipActive]} onPress={() => setDishPrice(amt)}>
                <Text style={styles.btnText}>₹{amt}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <View style={styles.modalFooter}>
            <TouchableOpacity style={styles.clearBtn} onPress={onClose}>
              <Text style={styles.btnText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.payBtn} onPress={handleSubmit}>
              <Text style={styles.btnText}>✓ Add to Menu List</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
});

interface BillModalProps {
  visible: boolean;
  selectedTable: string;
  grandTotal: number;
  upiId: string;
  restaurantName: string;
  onSettleOrder: (mode: "UPI" | "CASH") => void;
  onConfigureUpi: () => void;
}

export const BillModal = React.memo(
  function BillModal({
    visible,
    selectedTable,
    grandTotal,
    upiId,
    restaurantName,
    onSettleOrder,
    onConfigureUpi,
  }: BillModalProps) {
    const upiUri = useMemo(() => {
      if (!visible || !upiId) return null;
      return buildUpiUri({
        upiId,
        payeeName: restaurantName,
        amount: grandTotal,
        billNote: `${BRAND.defaultUpiNotePrefix} ${selectedTable}`,
      });
    }, [visible, upiId, restaurantName, grandTotal, selectedTable]);

    const handleSettleCash = useCallback(() => {
      onSettleOrder("CASH");
    }, [onSettleOrder]);

    const handleSettleUpi = useCallback(() => {
      onSettleOrder("UPI");
    }, [onSettleOrder]);

    return (
      <Modal visible={visible} animationType="fade" transparent>
        {visible ? (
          <View style={styles.modalBackdrop}>
            <View style={[styles.modalCard, { alignItems: "center" }]}>
              <Text style={styles.modalTitle}>{selectedTable} • Scan to Pay ₹{grandTotal.toFixed(2)}</Text>
              {upiUri ? (
                <View style={styles.qrWrapper}>
                  <QRCode value={upiUri} size={180} />
                </View>
              ) : (
                <TouchableOpacity style={styles.noUpiBox} onPress={onConfigureUpi}>
                  <Text style={styles.noUpiText}>No UPI ID configured yet. Tap here to add your UPI ID in Setup, or settle as Cash below.</Text>
                </TouchableOpacity>
              )}
              <View style={styles.modalFooter}>
                <TouchableOpacity style={styles.clearBtn} onPress={handleSettleCash}>
                  <Text style={styles.btnText}>Paid Cash</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.payBtn} onPress={handleSettleUpi}>
                  <Text style={styles.btnText}>Paid UPI ✓</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        ) : null}
      </Modal>
    );
  },
  (prev, next) => {
    if (!prev.visible && !next.visible) return true;
    return (
      prev.visible === next.visible &&
      prev.selectedTable === next.selectedTable &&
      prev.grandTotal === next.grandTotal &&
      prev.upiId === next.upiId &&
      prev.restaurantName === next.restaurantName &&
      prev.onSettleOrder === next.onSettleOrder &&
      prev.onConfigureUpi === next.onConfigureUpi
    );
  }
);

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
  const [showBillModal, setShowBillModal] = useState(false);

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

  const tables = useMemo(
    () => [
      ...Array.from({ length: settings.table_count }, (_, i) => `T${i + 1}`),
      "Parcel",
    ],
    [settings.table_count]
  );

  const openAddModal = useCallback(() => {
    setShowAddModal(true);
  }, []);

  const closeAddModal = useCallback(() => {
    setShowAddModal(false);
  }, []);

  const openBillModal = useCallback(() => {
    setShowBillModal(true);
  }, []);

  const clearCart = useCallback(() => {
    setCart([]);
  }, []);

  const handleConfigureUpi = useCallback(() => {
    setShowBillModal(false);
    router.push("/setup");
  }, [router]);

  const handleAddDish = useCallback(
    (dish: NewDishInput) => {
      addMenuItem({
        name: dish.name,
        price: dish.price,
        cost: Math.round(dish.price * 0.4),
        category: "Menu",
        emoji: dish.emoji,
        is_veg: dish.is_veg,
      });
      refreshData();
      setShowAddModal(false);
    },
    [refreshData]
  );

  const addToCart = useCallback((item: MenuItem) => {
    setCart((prev) => {
      const existing = prev.find((c) => c.item.id === item.id);
      if (existing) return prev.map((c) => (c.item.id === item.id ? { ...c, qty: c.qty + 1 } : c));
      return [...prev, { item, qty: 1 }];
    });
  }, []);

  const { subtotal, gst, grandTotal, totalItems } = useMemo(() => {
    let sub = 0;
    let count = 0;
    for (const c of cart) {
      sub += c.item.price * c.qty;
      count += c.qty;
    }
    const computedGst = Math.round(sub * (settings.gst_rate / 100) * 100) / 100;
    return {
      subtotal: sub,
      gst: computedGst,
      grandTotal: sub + computedGst,
      totalItems: count,
    };
  }, [cart, settings.gst_rate]);

  const handleSettleOrder = useCallback(
    (mode: "UPI" | "CASH") => {
      if (grandTotal <= 0) return;
      db.runSync(
        "INSERT INTO orders (table_label, subtotal, gst_amount, total, payment_mode) VALUES (?, ?, ?, ?, ?)",
        [selectedTable, subtotal, gst, grandTotal, mode]
      );
      setCart([]);
      setShowBillModal(false);
      refreshData();
    },
    [grandTotal, selectedTable, subtotal, gst, refreshData]
  );

  const renderMenuItem: ListRenderItem<MenuItem> = useCallback(
    ({ item }) => <MenuCard item={item} onPress={addToCart} />,
    [addToCart]
  );

  const emptyMenuComponent = useMemo(
    () => (
      <View style={styles.emptyBox}>
        <Text style={styles.emptyTitle}>No menu items yet</Text>
        <Text style={styles.emptySub}>Tap below to add your dishes and prices in seconds.</Text>
        <TouchableOpacity style={styles.addBtnLarge} onPress={openAddModal}>
          <Text style={styles.addBtnText}>+ Add to Menu</Text>
        </TouchableOpacity>
      </View>
    ),
    [openAddModal]
  );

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

      <FlatList
        data={menu}
        numColumns={2}
        keyExtractor={keyExtractor}
        renderItem={renderMenuItem}
        ListEmptyComponent={emptyMenuComponent}
        style={styles.menuArea}
        columnWrapperStyle={styles.gridRow}
        contentContainerStyle={styles.gridContent}
      />

      {cart.length > 0 && (
        <View style={styles.cartBar}>
          <View>
            <Text style={styles.cartLabel}>
              {selectedTable} • {totalItems} items {settings.gst_rate > 0 ? `(incl. ${settings.gst_rate}% GST)` : "(No GST)"}
            </Text>
            <Text style={styles.cartTotal}>₹{grandTotal.toFixed(2)}</Text>
          </View>
          <View style={styles.cartActions}>
            <TouchableOpacity style={styles.clearBtn} onPress={clearCart}>
              <Text style={styles.btnText}>Clear</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.payBtn} onPress={openBillModal}>
              <Text style={styles.btnText}>Bill & UPI QR</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      <AddDishModal
        visible={showAddModal}
        restaurantName={settings.restaurant_name}
        onClose={closeAddModal}
        onAddDish={handleAddDish}
      />

      <BillModal
        visible={showBillModal}
        selectedTable={selectedTable}
        grandTotal={grandTotal}
        upiId={settings.upi_id}
        restaurantName={settings.restaurant_name}
        onSettleOrder={handleSettleOrder}
        onConfigureUpi={handleConfigureUpi}
      />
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
  gridRow: { gap: 10 },
  gridContent: { gap: 10 },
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
  modalCard: { backgroundColor: "#1E293B", borderRadius: 16, padding: 18 },
  modalTitle: { color: "#F8FAFC", fontSize: 18, fontWeight: "800", marginBottom: 12 },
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
  qrWrapper: { backgroundColor: "#FFFFFF", padding: 14, borderRadius: 12, marginVertical: 12 },
  noUpiBox: { backgroundColor: "#0F172A", borderWidth: 1, borderColor: "#F59E0B", borderRadius: 12, padding: 14, marginVertical: 12 },
  noUpiText: { color: "#FBBF24", fontSize: 13, textAlign: "center", lineHeight: 19 },
});
