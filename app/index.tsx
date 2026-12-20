import React, { useCallback, useMemo, useState } from "react";
import { FlatList, ListRenderItem, Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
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

export type CartEntry = { item: MenuItem; qty: number };

const EMPTY_CART: CartEntry[] = [];
const keyExtractor = (item: MenuItem) => String(item.id);

export interface NewDishInput {
  name: string;
  price: number;
  emoji: string;
  is_veg: number;
}

interface MenuCardProps {
  item: MenuItem;
  qty: number;
  onPress: (item: MenuItem) => void;
}

export const MenuCard = React.memo(function MenuCard({ item, qty, onPress }: MenuCardProps) {
  const handlePress = useCallback(() => {
    onPress(item);
  }, [onPress, item]);

  return (
    <TouchableOpacity style={styles.menuCard} onPress={handlePress}>
      <View style={styles.cardTopRow}>
        <Text style={styles.emoji}>{item.emoji}</Text>
        {qty > 0 && (
          <View style={styles.qtyBadge}>
            <Text style={styles.qtyBadgeText}>{qty}</Text>
          </View>
        )}
      </View>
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
  items: CartEntry[];
  subtotal: number;
  gst: number;
  gstRate: number;
  grandTotal: number;
  upiId: string;
  restaurantName: string;
  onClose: () => void;
  onUpdateItemQty: (itemId: number, delta: number) => void;
  onSettleOrder: (mode: "UPI" | "CASH") => void;
  onConfigureUpi: () => void;
}

function BillModalContent({
  selectedTable,
  items,
  subtotal,
  gst,
  gstRate,
  grandTotal,
  upiId,
  restaurantName,
  onClose,
  onUpdateItemQty,
  onSettleOrder,
  onConfigureUpi,
}: Omit<BillModalProps, "visible">) {
  const [showQrInBill, setShowQrInBill] = useState(false);

  const upiUri = useMemo(() => {
    if (!showQrInBill || !upiId) return null;
    return buildUpiUri({
      upiId,
      payeeName: restaurantName,
      amount: grandTotal,
      billNote: `${BRAND.defaultUpiNotePrefix} ${selectedTable}`,
    });
  }, [showQrInBill, upiId, restaurantName, grandTotal, selectedTable]);

  const toggleQr = useCallback(() => {
    setShowQrInBill((prev) => !prev);
  }, []);

  const handleSettleCash = useCallback(() => {
    onSettleOrder("CASH");
  }, [onSettleOrder]);

  const handleSettleUpi = useCallback(() => {
    onSettleOrder("UPI");
  }, [onSettleOrder]);

  return (
    <View style={styles.modalBackdrop}>
      <View style={styles.modalCard}>
        <View style={styles.billHeaderRow}>
          <View>
            <Text style={styles.modalTitle}>{selectedTable} • Itemized Bill</Text>
            <Text style={styles.billSubHeader}>{restaurantName}</Text>
          </View>
          <TouchableOpacity style={styles.closeIconBtn} onPress={onClose}>
            <Text style={styles.btnText}>✕</Text>
          </TouchableOpacity>
        </View>

        <ScrollView style={styles.billItemsList}>
          {items.map(({ item, qty }) => (
            <View key={item.id} style={styles.billItemRow}>
              <View style={{ flex: 1, paddingRight: 8 }}>
                <Text style={styles.billItemName}>{item.emoji} {item.name}</Text>
                <Text style={styles.billItemRate}>₹{item.price} × {qty}</Text>
              </View>
              <View style={styles.qtyStepper}>
                <TouchableOpacity style={styles.stepBtn} onPress={() => onUpdateItemQty(item.id, -1)}>
                  <Text style={styles.stepBtnText}>−</Text>
                </TouchableOpacity>
                <Text style={styles.stepQtyText}>{qty}</Text>
                <TouchableOpacity style={styles.stepBtn} onPress={() => onUpdateItemQty(item.id, 1)}>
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
          {gstRate > 0 && (
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>GST ({gstRate}%)</Text>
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
            {upiUri ? (
              <View style={styles.qrWrapper}>
                <QRCode value={upiUri} size={165} />
              </View>
            ) : (
              <TouchableOpacity style={styles.noUpiBox} onPress={onConfigureUpi}>
                <Text style={styles.noUpiText}>No UPI ID set yet. Tap here to add it in Setup.</Text>
              </TouchableOpacity>
            )}
          </View>
        )}

        <View style={styles.billActionsCol}>
          <TouchableOpacity style={styles.qrToggleBtn} onPress={toggleQr}>
            <Text style={styles.qrToggleText}>
              {showQrInBill ? "Hide UPI QR Code" : "Show UPI QR Code"}
            </Text>
          </TouchableOpacity>

          <View style={styles.settleRow}>
            <TouchableOpacity style={[styles.clearBtn, { flex: 1, alignItems: "center" }]} onPress={handleSettleCash}>
              <Text style={styles.btnText}>Settle Cash</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.payBtn, { flex: 1, alignItems: "center" }]} onPress={handleSettleUpi}>
              <Text style={styles.btnText}>Settle UPI ✓</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </View>
  );
}

export const BillModal = React.memo(
  function BillModal({ visible, ...rest }: BillModalProps) {
    return (
      <Modal visible={visible} animationType="slide" transparent>
        {visible ? <BillModalContent {...rest} /> : null}
      </Modal>
    );
  },
  (prev, next) => {
    if (!prev.visible && !next.visible) return true;
    return (
      prev.visible === next.visible &&
      prev.selectedTable === next.selectedTable &&
      prev.items === next.items &&
      prev.subtotal === next.subtotal &&
      prev.gst === next.gst &&
      prev.gstRate === next.gstRate &&
      prev.grandTotal === next.grandTotal &&
      prev.upiId === next.upiId &&
      prev.restaurantName === next.restaurantName &&
      prev.onClose === next.onClose &&
      prev.onUpdateItemQty === next.onUpdateItemQty &&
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
  const [cartsByTable, setCartsByTable] = useState<Record<string, CartEntry[]>>({});
  const [todayRevenue, setTodayRevenue] = useState(0);

  const [showAddModal, setShowAddModal] = useState(false);
  const [showBillModal, setShowBillModal] = useState(false);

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

  const tables = useMemo(
    () => [
      ...Array.from({ length: settings.table_count }, (_, i) => `T${i + 1}`),
      "Parcel",
    ],
    [settings.table_count]
  );

  const activeCart = cartsByTable[selectedTable] ?? EMPTY_CART;

  const openAddModal = useCallback(() => {
    setShowAddModal(true);
  }, []);

  const closeAddModal = useCallback(() => {
    setShowAddModal(false);
  }, []);

  const openBillModal = useCallback(() => {
    setShowBillModal(true);
  }, []);

  const closeBillModal = useCallback(() => {
    setShowBillModal(false);
  }, []);

  const clearCurrentTableCart = useCallback(() => {
    setCartsByTable((prev) => ({ ...prev, [selectedTable]: [] }));
    setShowBillModal(false);
  }, [selectedTable]);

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

  const addToCart = useCallback(
    (item: MenuItem) => {
      setCartsByTable((prev) => {
        const current = prev[selectedTable] ?? [];
        const existing = current.find((c) => c.item.id === item.id);
        const updated = existing
          ? current.map((c) => (c.item.id === item.id ? { ...c, qty: c.qty + 1 } : c))
          : [...current, { item, qty: 1 }];
        return { ...prev, [selectedTable]: updated };
      });
    },
    [selectedTable]
  );

  const updateItemQty = useCallback(
    (itemId: number, delta: number) => {
      setCartsByTable((prev) => {
        const current = prev[selectedTable] ?? [];
        const updated = current
          .map((c) => (c.item.id === itemId ? { ...c, qty: c.qty + delta } : c))
          .filter((c) => c.qty > 0);
        if (updated.length === 0) {
          setShowBillModal(false);
        }
        return { ...prev, [selectedTable]: updated };
      });
    },
    [selectedTable]
  );

  const { subtotal, gst, grandTotal, totalItems, activeCartQtyById } = useMemo(() => {
    let sub = 0;
    let count = 0;
    const qtyById = new Map<number, number>();
    for (const c of activeCart) {
      sub += c.item.price * c.qty;
      count += c.qty;
      qtyById.set(c.item.id, c.qty);
    }
    const computedGst = Math.round(sub * (settings.gst_rate / 100) * 100) / 100;
    return {
      subtotal: sub,
      gst: computedGst,
      grandTotal: sub + computedGst,
      totalItems: count,
      activeCartQtyById: qtyById,
    };
  }, [activeCart, settings.gst_rate]);

  const handleSettleOrder = useCallback(
    (mode: "UPI" | "CASH") => {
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
    },
    [grandTotal, selectedTable, subtotal, gst, activeCart, clearCurrentTableCart, refreshData]
  );

  const renderMenuItem: ListRenderItem<MenuItem> = useCallback(
    ({ item }) => (
      <MenuCard item={item} qty={activeCartQtyById.get(item.id) ?? 0} onPress={addToCart} />
    ),
    [activeCartQtyById, addToCart]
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
        {tables.map((t) => {
          const tableQty = (cartsByTable[t] ?? []).reduce((s, c) => s + c.qty, 0);
          const isSelected = selectedTable === t;
          return (
            <TouchableOpacity
              key={t}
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
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <FlatList
        data={menu}
        extraData={activeCartQtyById}
        numColumns={2}
        keyExtractor={keyExtractor}
        renderItem={renderMenuItem}
        ListEmptyComponent={emptyMenuComponent}
        style={styles.menuArea}
        columnWrapperStyle={styles.gridRow}
        contentContainerStyle={styles.gridContent}
      />

      {activeCart.length > 0 && (
        <View style={styles.cartBar}>
          <View>
            <Text style={styles.cartLabel}>
              {selectedTable} • {totalItems} items {settings.gst_rate > 0 ? `(incl. ${settings.gst_rate}% GST)` : "(No GST)"}
            </Text>
            <Text style={styles.cartTotal}>₹{grandTotal.toFixed(2)}</Text>
          </View>
          <View style={styles.cartActions}>
            <TouchableOpacity style={styles.clearBtn} onPress={clearCurrentTableCart}>
              <Text style={styles.btnText}>Clear</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.payBtn} onPress={openBillModal}>
              <Text style={styles.btnText}>View Bill</Text>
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
        items={activeCart}
        subtotal={subtotal}
        gst={gst}
        gstRate={settings.gst_rate}
        grandTotal={grandTotal}
        upiId={settings.upi_id}
        restaurantName={settings.restaurant_name}
        onClose={closeBillModal}
        onUpdateItemQty={updateItemQty}
        onSettleOrder={handleSettleOrder}
        onConfigureUpi={handleConfigureUpi}
      />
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
  gridRow: { gap: 10 },
  gridContent: { gap: 10 },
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
