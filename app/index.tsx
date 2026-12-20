import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, FlatList, ListRenderItem, Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import QRCode from "react-native-qrcode-svg";
import { BRAND } from "../constants/brand";
import {
  addMenuItem,
  CartEntry,
  db,
  deleteMenuItem,
  getMenuItems,
  getSettings,
  getTodayAnalytics,
  initDatabase,
  loadOpenCarts,
  MenuItem,
  RestaurantSettings,
  saveOpenCart,
  updateMenuItem,
} from "../lib/db";
import { buildUpiUri, isValidUpiId } from "../lib/upi";

const QUICK_PRICES = [15, 20, 30, 50, 80, 100, 150, 200];
const EMOJIS = ["☕", "🍔", "🫓", "🍜", "🍛", "🍪", "🍲", "🍹"];
const CATEGORIES = ["Menu", "Starters", "Mains", "Beverages", "Desserts"];
const DISH_PRESETS = [
  { name: "Masala Chai", price: 20, emoji: "☕", veg: 1, category: "Beverages" },
  { name: "Vada Pav", price: 20, emoji: "🍔", veg: 1, category: "Starters" },
  { name: "Masala Dosa", price: 70, emoji: "🫓", veg: 1, category: "Mains" },
  { name: "Chicken Fried Rice", price: 140, emoji: "🍜", veg: 0, category: "Mains" },
];

export type { CartEntry } from "../lib/db";

const EMPTY_CART: CartEntry[] = [];
const keyExtractor = (item: MenuItem) => String(item.id);

export interface NewDishInput {
  name: string;
  price: number;
  emoji: string;
  category: string;
  is_veg: number;
}

interface MenuCardProps {
  item: MenuItem;
  qty: number;
  onPress: (item: MenuItem) => void;
  onLongPress: (item: MenuItem) => void;
}

export const MenuCard = React.memo(function MenuCard({ item, qty, onPress, onLongPress }: MenuCardProps) {
  const handlePress = useCallback(() => {
    onPress(item);
  }, [onPress, item]);

  const handleLongPress = useCallback(() => {
    onLongPress(item);
  }, [onLongPress, item]);

  return (
    <TouchableOpacity
      style={styles.menuCard}
      onPress={handlePress}
      onLongPress={handleLongPress}
      delayLongPress={320}
    >
      <View style={styles.cardTopRow}>
        <Text style={styles.emoji}>{item.emoji}</Text>
        {qty > 0 && (
          <View style={styles.qtyBadge}>
            <Text style={styles.qtyBadgeText}>{qty}</Text>
          </View>
        )}
      </View>
      <Text style={styles.itemName} numberOfLines={1}>{item.is_veg ? "🟢" : "🔴"} {item.name}</Text>
      <View style={styles.priceCatRow}>
        <Text style={styles.itemPrice}>₹{item.price}</Text>
        <Text style={styles.itemCatHint}>{item.category}</Text>
      </View>
    </TouchableOpacity>
  );
});

interface AddDishModalProps {
  visible: boolean;
  editingItem: MenuItem | null;
  restaurantName: string;
  onClose: () => void;
  onSaveDish: (dish: NewDishInput, editingItem: MenuItem | null) => void;
  onDeleteDish: (item: MenuItem) => void;
}

export const AddDishModal = React.memo(function AddDishModal({
  visible,
  editingItem,
  restaurantName,
  onClose,
  onSaveDish,
  onDeleteDish,
}: AddDishModalProps) {
  const [dishName, setDishName] = useState("");
  const [dishPrice, setDishPrice] = useState("50");
  const [dishEmoji, setDishEmoji] = useState("☕");
  const [dishCategory, setDishCategory] = useState("Menu");
  const [isVeg, setIsVeg] = useState(1);

  useEffect(() => {
    if (!visible) return;
    if (editingItem) {
      setDishName(editingItem.name);
      setDishPrice(String(editingItem.price));
      setDishEmoji(editingItem.emoji);
      setDishCategory(editingItem.category || "Menu");
      setIsVeg(editingItem.is_veg);
    } else {
      setDishName("");
      setDishPrice("50");
      setDishEmoji("☕");
      setDishCategory("Menu");
      setIsVeg(1);
    }
  }, [visible, editingItem]);

  const handleSubmit = useCallback(() => {
    const trimmedName = dishName.trim();
    const priceNum = parseFloat(dishPrice);
    if (!trimmedName || Number.isNaN(priceNum) || priceNum <= 0) return;
    onSaveDish(
      {
        name: trimmedName,
        price: priceNum,
        emoji: dishEmoji,
        category: dishCategory,
        is_veg: isVeg,
      },
      editingItem
    );
    if (!editingItem) {
      setDishName("");
      setDishPrice("50");
    }
  }, [dishName, dishPrice, dishEmoji, dishCategory, isVeg, editingItem, onSaveDish]);

  const handleDelete = useCallback(() => {
    if (!editingItem) return;
    Alert.alert("Delete Dish", `Remove "${editingItem.name}" from your menu?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => onDeleteDish(editingItem),
      },
    ]);
  }, [editingItem, onDeleteDish]);

  return (
    <Modal visible={visible} animationType="slide" transparent>
      <View style={styles.modalBackdrop}>
        <ScrollView contentContainerStyle={styles.modalScrollCenter}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>
              {editingItem ? `Edit "${editingItem.name}"` : `Add Dish to ${restaurantName}`}
            </Text>
            {!editingItem && (
              <>
                <Text style={styles.label}>Quick Tap Presets:</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  {DISH_PRESETS.map((p) => (
                    <TouchableOpacity
                      key={p.name}
                      style={styles.presetChip}
                      onPress={() => {
                        setDishName(p.name);
                        setDishPrice(String(p.price));
                        setDishEmoji(p.emoji);
                        setIsVeg(p.veg);
                        setDishCategory(p.category);
                      }}
                    >
                      <Text style={styles.presetText}>{p.emoji} {p.name} (₹{p.price})</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </>
            )}
            <Text style={styles.label}>Pick Icon:</Text>
            <View style={styles.rowWrap}>
              {EMOJIS.map((em) => (
                <TouchableOpacity key={em} style={[styles.emojiBtn, dishEmoji === em && styles.emojiBtnActive]} onPress={() => setDishEmoji(em)}>
                  <Text style={{ fontSize: 22 }}>{em}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={styles.label}>Category:</Text>
            <View style={styles.rowWrap}>
              {CATEGORIES.map((cat) => (
                <TouchableOpacity key={cat} style={[styles.priceChip, dishCategory === cat && styles.priceChipActive]} onPress={() => setDishCategory(cat)}>
                  <Text style={styles.btnText}>{cat}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={styles.label}>Type:</Text>
            <View style={styles.rowWrap}>
              <TouchableOpacity style={[styles.priceChip, isVeg === 1 && styles.priceChipActive]} onPress={() => setIsVeg(1)}>
                <Text style={styles.btnText}>🟢 Veg</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.priceChip, isVeg === 0 && styles.priceChipActive]} onPress={() => setIsVeg(0)}>
                <Text style={styles.btnText}>🔴 Non-Veg</Text>
              </TouchableOpacity>
            </View>
            <TextInput
              style={styles.input}
              placeholder="Dish Name (e.g., Paneer Roll)"
              placeholderTextColor="#64748B"
              value={dishName}
              onChangeText={setDishName}
            />
            <Text style={styles.label}>Price (₹):</Text>
            <TextInput
              style={styles.input}
              placeholder="Enter price"
              placeholderTextColor="#64748B"
              keyboardType="numeric"
              value={dishPrice}
              onChangeText={setDishPrice}
            />
            <View style={[styles.rowWrap, { marginTop: 8 }]}>
              {QUICK_PRICES.map((amt) => (
                <TouchableOpacity
                  key={amt}
                  style={[styles.priceChip, Number(dishPrice) === amt && styles.priceChipActive]}
                  onPress={() => setDishPrice(String(amt))}
                >
                  <Text style={styles.btnText}>₹{amt}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <View style={styles.modalFooter}>
              {editingItem && (
                <TouchableOpacity style={styles.deleteBtn} onPress={handleDelete}>
                  <Text style={styles.btnText}>Delete</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity style={styles.clearBtn} onPress={onClose}>
                <Text style={styles.btnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.payBtn} onPress={handleSubmit}>
                <Text style={styles.btnText}>{editingItem ? "Save Changes" : "✓ Add"}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </ScrollView>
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

  const hasValidUpi = isValidUpiId(upiId);

  const upiUri = useMemo(() => {
    if (!showQrInBill || !hasValidUpi) return null;
    return buildUpiUri({
      upiId,
      payeeName: restaurantName,
      amount: grandTotal,
      billNote: `${BRAND.defaultUpiNotePrefix} ${selectedTable}`,
    });
  }, [showQrInBill, hasValidUpi, upiId, restaurantName, grandTotal, selectedTable]);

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
                <Text style={styles.noUpiText}>
                  {upiId ? "Invalid UPI ID format. Tap to fix in Setup." : "No UPI ID set yet. Tap here to add it in Setup."}
                </Text>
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

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("All");

  const [showDishModal, setShowDishModal] = useState(false);
  const [editingItem, setEditingItem] = useState<MenuItem | null>(null);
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
    setCartsByTable(loadOpenCarts());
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

  const availableCategories = useMemo(() => {
    const found = new Set<string>(["All"]);
    for (const item of menu) {
      if (item.category) found.add(item.category);
    }
    return Array.from(found);
  }, [menu]);

  const filteredMenu = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return menu.filter((item) => {
      const catMatch = selectedCategory === "All" || item.category === selectedCategory;
      const textMatch = !q || item.name.toLowerCase().includes(q);
      return catMatch && textMatch;
    });
  }, [menu, searchQuery, selectedCategory]);

  const activeCart = cartsByTable[selectedTable] ?? EMPTY_CART;

  const openAddModal = useCallback(() => {
    setEditingItem(null);
    setShowDishModal(true);
  }, []);

  const openEditModal = useCallback((item: MenuItem) => {
    setEditingItem(item);
    setShowDishModal(true);
  }, []);

  const closeDishModal = useCallback(() => {
    setShowDishModal(false);
    setEditingItem(null);
  }, []);

  const openBillModal = useCallback(() => {
    setShowBillModal(true);
  }, []);

  const closeBillModal = useCallback(() => {
    setShowBillModal(false);
  }, []);

  const clearCurrentTableCart = useCallback(() => {
    saveOpenCart(selectedTable, []);
    setCartsByTable((prev) => {
      const next = { ...prev };
      delete next[selectedTable];
      return next;
    });
    setShowBillModal(false);
  }, [selectedTable]);

  const handleConfigureUpi = useCallback(() => {
    setShowBillModal(false);
    router.push("/setup");
  }, [router]);

  const handleSaveDish = useCallback(
    (dish: NewDishInput, editing: MenuItem | null) => {
      if (editing) {
        updateMenuItem({
          ...editing,
          name: dish.name,
          price: dish.price,
          cost: Math.round(dish.price * 0.4),
          category: dish.category,
          emoji: dish.emoji,
          is_veg: dish.is_veg,
        });
      } else {
        addMenuItem({
          name: dish.name,
          price: dish.price,
          cost: Math.round(dish.price * 0.4),
          category: dish.category,
          emoji: dish.emoji,
          is_veg: dish.is_veg,
        });
      }
      setShowDishModal(false);
      setEditingItem(null);
      refreshData();
    },
    [refreshData]
  );

  const handleDeleteDish = useCallback(
    (item: MenuItem) => {
      deleteMenuItem(item.id);
      setShowDishModal(false);
      setEditingItem(null);
      refreshData();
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
        saveOpenCart(selectedTable, updated);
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
        saveOpenCart(selectedTable, updated);
        if (updated.length === 0) {
          setShowBillModal(false);
          const next = { ...prev };
          delete next[selectedTable];
          return next;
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
      <MenuCard
        item={item}
        qty={activeCartQtyById.get(item.id) ?? 0}
        onPress={addToCart}
        onLongPress={openEditModal}
      />
    ),
    [activeCartQtyById, addToCart, openEditModal]
  );

  const emptyMenuComponent = useMemo(
    () =>
      menu.length === 0 ? (
        <View style={styles.emptyBox}>
          <Text style={styles.emptyTitle}>No menu items yet</Text>
          <Text style={styles.emptySub}>Tap below to add your dishes and prices in seconds.</Text>
          <TouchableOpacity style={styles.addBtnLarge} onPress={openAddModal}>
            <Text style={styles.addBtnText}>+ Add to Menu</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.emptyBox}>
          <Text style={styles.emptyTitle}>No matching dishes</Text>
          <Text style={styles.emptySub}>Try a different search or category filter.</Text>
        </View>
      ),
    [menu.length, openAddModal]
  );

  const listFooterComponent = useMemo(
    () =>
      menu.length > 0 ? (
        <Text style={styles.longPressHint}>Tip: Long-press any dish card to edit or delete it.</Text>
      ) : undefined,
    [menu.length]
  );

  return (
    <View style={[styles.container, { paddingTop: Math.max(insets.top, 28) + 12 }]}>
      <View style={styles.header}>
        <View style={{ flex: 1, paddingRight: 8 }}>
          <Text style={styles.brandTitle} numberOfLines={1}>{settings.restaurant_name}</Text>
          <Text style={styles.subText}>Offline SQLite • Today: ₹{todayRevenue.toFixed(0)}</Text>
        </View>
        <TouchableOpacity style={styles.addBtn} onPress={openAddModal}>
          <Text style={styles.addBtnText}>+ Add Dish</Text>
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

      {menu.length > 0 && (
        <View style={styles.filterSection}>
          <TextInput
            style={styles.searchInput}
            placeholder="Search dishes..."
            placeholderTextColor="#64748B"
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.catRow}>
            {availableCategories.map((cat) => {
              const active = selectedCategory === cat;
              return (
                <TouchableOpacity
                  key={cat}
                  style={[styles.catChip, active && styles.catChipActive]}
                  onPress={() => setSelectedCategory(cat)}
                >
                  <Text style={[styles.catText, active && styles.catTextActive]}>{cat}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      )}

      <FlatList
        data={filteredMenu}
        extraData={activeCartQtyById}
        numColumns={2}
        keyExtractor={keyExtractor}
        renderItem={renderMenuItem}
        ListEmptyComponent={emptyMenuComponent}
        ListFooterComponent={listFooterComponent}
        showsVerticalScrollIndicator={false}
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
        visible={showDishModal}
        editingItem={editingItem}
        restaurantName={settings.restaurant_name}
        onClose={closeDishModal}
        onSaveDish={handleSaveDish}
        onDeleteDish={handleDeleteDish}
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
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12 },
  brandTitle: { color: "#F8FAFC", fontSize: 22, fontWeight: "800" },
  subText: { color: "#10B981", fontSize: 12, marginTop: 2 },
  addBtn: { backgroundColor: "#10B981", paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10 },
  addBtnLarge: { backgroundColor: "#10B981", paddingHorizontal: 22, paddingVertical: 14, borderRadius: 12, marginTop: 14 },
  addBtnText: { color: "#052E16", fontWeight: "800", fontSize: 14 },
  tableRow: { maxHeight: 46, marginBottom: 10 },
  tableChip: { backgroundColor: "#1E293B", paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, marginRight: 8 },
  tableChipOccupied: { backgroundColor: "#1E3A2F", borderWidth: 1, borderColor: "#10B981" },
  tableChipActive: { backgroundColor: "#059669" },
  tableText: { color: "#F8FAFC", fontWeight: "700" },
  filterSection: { marginBottom: 10 },
  searchInput: { backgroundColor: "#1E293B", color: "#F8FAFC", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, marginBottom: 8 },
  catRow: { maxHeight: 38 },
  catChip: { backgroundColor: "#1E293B", paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8, marginRight: 8 },
  catChipActive: { backgroundColor: "#059669" },
  catText: { color: "#94A3B8", fontSize: 13, fontWeight: "700" },
  catTextActive: { color: "#F8FAFC" },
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
  priceCatRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 4 },
  itemPrice: { color: "#34D399", fontSize: 18, fontWeight: "800" },
  itemCatHint: { color: "#64748B", fontSize: 11, fontWeight: "600" },
  longPressHint: { color: "#64748B", fontSize: 11, textAlign: "center", marginTop: 12, marginBottom: 8 },
  cartBar: { backgroundColor: "#1E293B", padding: 14, borderRadius: 14, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  cartLabel: { color: "#94A3B8", fontSize: 12 },
  cartTotal: { color: "#F8FAFC", fontSize: 20, fontWeight: "800" },
  cartActions: { flexDirection: "row", gap: 8 },
  clearBtn: { backgroundColor: "#334155", paddingHorizontal: 14, paddingVertical: 12, borderRadius: 10 },
  deleteBtn: { backgroundColor: "#991B1B", paddingHorizontal: 14, paddingVertical: 12, borderRadius: 10, marginRight: "auto" },
  payBtn: { backgroundColor: "#10B981", paddingHorizontal: 16, paddingVertical: 12, borderRadius: 10 },
  btnText: { color: "#F8FAFC", fontWeight: "700" },
  modalBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.78)", justifyContent: "center", padding: 16 },
  modalScrollCenter: { flexGrow: 1, justifyContent: "center" },
  modalCard: { backgroundColor: "#1E293B", borderRadius: 16, padding: 18, maxHeight: "94%" },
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
  input: { backgroundColor: "#0F172A", color: "#F8FAFC", borderRadius: 10, padding: 12, fontSize: 15, marginTop: 6 },
  priceChip: { backgroundColor: "#0F172A", paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  priceChipActive: { backgroundColor: "#059669" },
  modalFooter: { flexDirection: "row", justifyContent: "flex-end", gap: 10, marginTop: 18 },
});
