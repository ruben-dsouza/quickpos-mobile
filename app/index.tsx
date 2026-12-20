import React, { useCallback, useMemo, useState } from "react";
import { Alert, Modal, ScrollView, Share, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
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
  KotStatus,
  loadOpenCarts,
  loadOpenKotStatuses,
  setTableKotStatus,
  MenuItem,
  RestaurantSettings,
  saveOpenCart,
  updateMenuItem,
} from "../lib/db";
import { buildUpiUri, isValidUpiId } from "../lib/upi";

const QUICK_PRICES = [15, 20, 30, 50, 80, 100, 150, 200];
const EMOJIS = [
  { emoji: "☕", label: "Hot beverage" },
  { emoji: "🍔", label: "Burger or snack" },
  { emoji: "🫓", label: "Flatbread or dosa" },
  { emoji: "🍜", label: "Noodles or bowl" },
  { emoji: "🍛", label: "Curry rice" },
  { emoji: "🍪", label: "Cookie or dessert" },
  { emoji: "🍲", label: "Pot of stew" },
  { emoji: "🍹", label: "Cold drink" },
];
const CATEGORIES = ["Menu", "Starters", "Mains", "Beverages", "Desserts"];
const DISH_PRESETS = [
  { name: "Masala Chai", price: 20, emoji: "☕", veg: 1, category: "Beverages" },
  { name: "Vada Pav", price: 20, emoji: "🍔", veg: 1, category: "Starters" },
  { name: "Masala Dosa", price: 70, emoji: "🫓", veg: 1, category: "Mains" },
  { name: "Chicken Fried Rice", price: 140, emoji: "🍜", veg: 0, category: "Mains" },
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
  const [cartsByTable, setCartsByTable] = useState<Record<string, CartEntry[]>>({});
  const [kotByTable, setKotByTable] = useState<Record<string, KotStatus>>({});
  const [todayRevenue, setTodayRevenue] = useState(0);

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("All");

  const [showDishModal, setShowDishModal] = useState(false);
  const [editingItem, setEditingItem] = useState<MenuItem | null>(null);
  const [dishName, setDishName] = useState("");
  const [dishPrice, setDishPrice] = useState("50");
  const [dishEmoji, setDishEmoji] = useState("☕");
  const [dishCategory, setDishCategory] = useState("Menu");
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
    setCartsByTable(loadOpenCarts());
    setKotByTable(loadOpenKotStatuses());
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

  const activeCart = cartsByTable[selectedTable] ?? [];

  const openAddModal = () => {
    setEditingItem(null);
    setDishName("");
    setDishPrice("50");
    setDishEmoji("☕");
    setDishCategory("Menu");
    setIsVeg(1);
    setShowDishModal(true);
  };

  const openEditModal = (item: MenuItem) => {
    setEditingItem(item);
    setDishName(item.name);
    setDishPrice(String(item.price));
    setDishEmoji(item.emoji);
    setDishCategory(item.category || "Menu");
    setIsVeg(item.is_veg);
    setShowDishModal(true);
  };

  const handleSaveDish = () => {
    const priceNum = parseFloat(dishPrice);
    if (!dishName.trim() || Number.isNaN(priceNum) || priceNum <= 0) return;
    if (editingItem) {
      updateMenuItem({
        ...editingItem,
        name: dishName.trim(),
        price: priceNum,
        cost: Math.round(priceNum * 0.4),
        category: dishCategory,
        emoji: dishEmoji,
        is_veg: isVeg,
      });
    } else {
      addMenuItem({
        name: dishName.trim(),
        price: priceNum,
        cost: Math.round(priceNum * 0.4),
        category: dishCategory,
        emoji: dishEmoji,
        is_veg: isVeg,
      });
    }
    setShowDishModal(false);
    setEditingItem(null);
    refreshData();
  };

  const handleDeleteDish = () => {
    if (!editingItem) return;
    Alert.alert("Delete Dish", `Remove "${editingItem.name}" from your menu?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => {
          deleteMenuItem(editingItem.id);
          setShowDishModal(false);
          setEditingItem(null);
          refreshData();
        },
      },
    ]);
  };

  const updateCartAndPersist = (tableLabel: string, updated: CartEntry[]) => {
    saveOpenCart(tableLabel, updated);
    setCartsByTable((prev) => {
      const next = { ...prev };
      if (updated.length === 0) {
        delete next[tableLabel];
      } else {
        next[tableLabel] = updated;
      }
      return next;
    });
  };

  const addToCart = (item: MenuItem) => {
    const current = cartsByTable[selectedTable] ?? [];
    const existing = current.find((c) => c.item.id === item.id);
    const updated = existing
      ? current.map((c) => (c.item.id === item.id ? { ...c, qty: c.qty + 1 } : c))
      : [...current, { item, qty: 1 }];
    updateCartAndPersist(selectedTable, updated);
  };

  const updateItemQty = (itemId: number, delta: number) => {
    const current = cartsByTable[selectedTable] ?? [];
    const updated = current
      .map((c) => (c.item.id === itemId ? { ...c, qty: c.qty + delta } : c))
      .filter((c) => c.qty > 0);
    if (updated.length === 0) {
      setShowBillModal(false);
      setShowQrInBill(false);
    }
    updateCartAndPersist(selectedTable, updated);
  };

  const clearCurrentTableCart = () => {
    updateCartAndPersist(selectedTable, []);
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


  const currentKot: KotStatus = kotByTable[selectedTable] ?? "PENDING";
  const handleSetKot = (status: KotStatus) => {
    setTableKotStatus(selectedTable, status);
    setKotByTable((prev) => ({ ...prev, [selectedTable]: status }));
  };

  const handleShareKot = async () => {
    const lines = [
      "*** KOT - " + selectedTable + " ***",
      "Status: " + currentKot,
      "Time: " + new Date().toLocaleTimeString(),
      "------------------------",
      ...activeCart.map(({ item, qty }) => qty + " x " + item.name),
      "------------------------",
    ];
    await Share.share({ message: lines.join("\n") });
  };

  const hasValidUpi = isValidUpiId(settings.upi_id);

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
          const selected = selectedTable === t;
          return (
            <TouchableOpacity
              key={t}
              style={[
                styles.tableChip,
                tableQty > 0 && !selected && styles.tableChipOccupied,
                selected && styles.tableChipActive,
              ]}
              onPress={() => setSelectedTable(t)}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={
                tableQty > 0
                  ? `${t}, ${tableQty} ${tableQty === 1 ? "item" : "items"}${kotByTable[t] === "SERVED" ? ", Served" : kotByTable[t] === "PREPARING" ? ", Preparing" : ""}`
                  : t
              }
            >
              <Text style={styles.tableText}>
                {selected ? `✓ ${t}` : t}{tableQty > 0 ? ` (${tableQty})` : ""}{tableQty > 0 && kotByTable[t] === "SERVED" ? " ✓" : tableQty > 0 && kotByTable[t] === "PREPARING" ? " 🍳" : ""}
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
                  accessibilityRole="radio"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={cat}
                >
                  <Text style={[styles.catText, active && styles.catTextActive]}>
                    {active ? `✓ ${cat}` : cat}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      )}

      <ScrollView style={styles.menuArea} showsVerticalScrollIndicator={false}>
        {menu.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyTitle}>No menu items yet</Text>
            <Text style={styles.emptySub}>Tap below to add your dishes and prices in seconds.</Text>
            <TouchableOpacity style={styles.addBtnLarge} onPress={openAddModal}>
              <Text style={styles.addBtnText}>+ Add to Menu</Text>
            </TouchableOpacity>
          </View>
        ) : filteredMenu.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyTitle}>No matching dishes</Text>
            <Text style={styles.emptySub}>Try a different search or category filter.</Text>
          </View>
        ) : (
          <View style={styles.grid}>
            {filteredMenu.map((item) => {
              const dietLabel = item.is_veg ? "Veg" : "Non-Veg";
              const inCartQty = activeCart.find((c) => c.item.id === item.id)?.qty ?? 0;
              return (
                <TouchableOpacity
                  key={item.id}
                  style={styles.menuCard}
                  onPress={() => addToCart(item)}
                  onLongPress={() => openEditModal(item)}
                  delayLongPress={320}
                  accessibilityRole="button"
                  accessibilityLabel={
                    inCartQty > 0
                      ? `${item.name}, ${dietLabel}, ₹${item.price}, ${inCartQty} in cart`
                      : `${item.name}, ${dietLabel}, ₹${item.price}`
                  }
                >
                  <View style={styles.menuCardHeader}>
                    <Text style={styles.emoji} importantForAccessibility="no" accessibilityElementsHidden>
                      {item.emoji}
                    </Text>
                    <View style={styles.cardHeaderBadges}>
                      <View style={[styles.dietBadge, item.is_veg ? styles.vegBadge : styles.nonVegBadge]}>
                        <Text style={[styles.dietBadgeText, item.is_veg ? styles.vegBadgeText : styles.nonVegBadgeText]}>
                          {dietLabel}
                        </Text>
                      </View>
                      {inCartQty > 0 && (
                        <View style={styles.qtyBadge}>
                          <Text style={styles.qtyBadgeText}>{inCartQty}</Text>
                        </View>
                      )}
                    </View>
                  </View>
                  <Text style={styles.itemName} numberOfLines={1}>{item.name}</Text>
                  <View style={styles.priceCatRow}>
                    <Text style={styles.itemPrice}>₹{item.price}</Text>
                    <Text style={styles.itemCatHint}>{item.category}</Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        )}
        {menu.length > 0 && (
          <Text style={styles.longPressHint}>Tip: Long-press any dish card to edit or delete it.</Text>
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
            <TouchableOpacity style={styles.clearBtn} onPress={clearCurrentTableCart}>
              <Text style={styles.btnText}>Clear</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.payBtn} onPress={openBillModal}>
              <Text style={styles.btnText}>View Bill</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      <Modal visible={showDishModal} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <ScrollView contentContainerStyle={styles.modalScrollCenter}>
            <View style={styles.modalCard}>
              <Text style={styles.modalTitle}>
                {editingItem ? `Edit "${editingItem.name}"` : `Add Dish to ${settings.restaurant_name}`}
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
                {EMOJIS.map(({ emoji, label }) => {
                  const selected = dishEmoji === emoji;
                  return (
                    <TouchableOpacity
                      key={emoji}
                      style={[styles.emojiBtn, selected && styles.emojiBtnActive]}
                      onPress={() => setDishEmoji(emoji)}
                      accessibilityRole="radio"
                      accessibilityLabel={label}
                      accessibilityState={{ selected }}
                    >
                      <Text style={{ fontSize: 22 }} importantForAccessibility="no" accessibilityElementsHidden>
                        {emoji}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <Text style={styles.label}>Category:</Text>
              <View style={styles.rowWrap}>
                {CATEGORIES.map((cat) => {
                  const selected = dishCategory === cat;
                  return (
                    <TouchableOpacity
                      key={cat}
                      style={[styles.priceChip, selected && styles.priceChipActive]}
                      onPress={() => setDishCategory(cat)}
                      accessibilityRole="radio"
                      accessibilityState={{ selected }}
                      accessibilityLabel={cat}
                    >
                      <Text style={styles.btnText}>{selected ? `✓ ${cat}` : cat}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <Text style={styles.label}>Type:</Text>
              <View style={styles.rowWrap}>
                <TouchableOpacity
                  style={[styles.priceChip, isVeg === 1 && styles.priceChipActive]}
                  onPress={() => setIsVeg(1)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: isVeg === 1 }}
                  accessibilityLabel="Veg"
                >
                  <Text style={styles.btnText}>{isVeg === 1 ? "✓ Veg" : "Veg"}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.priceChip, isVeg === 0 && styles.priceChipActive]}
                  onPress={() => setIsVeg(0)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: isVeg === 0 }}
                  accessibilityLabel="Non-Veg"
                >
                  <Text style={styles.btnText}>{isVeg === 0 ? "✓ Non-Veg" : "Non-Veg"}</Text>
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
                {QUICK_PRICES.map((amt) => {
                  const selected = Number(dishPrice) === amt;
                  return (
                    <TouchableOpacity
                      key={amt}
                      style={[styles.priceChip, selected && styles.priceChipActive]}
                      onPress={() => setDishPrice(String(amt))}
                      accessibilityRole="radio"
                      accessibilityState={{ selected }}
                      accessibilityLabel={`₹${amt}`}
                    >
                      <Text style={styles.btnText}>{selected ? `✓ ₹${amt}` : `₹${amt}`}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <View style={styles.modalFooter}>
                {editingItem && (
                  <TouchableOpacity style={styles.deleteBtn} onPress={handleDeleteDish}>
                    <Text style={styles.btnText}>Delete</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity style={styles.clearBtn} onPress={() => setShowDishModal(false)}>
                  <Text style={styles.btnText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.payBtn} onPress={handleSaveDish}>
                  <Text style={styles.btnText}>{editingItem ? "Save Changes" : "✓ Add"}</Text>
                </TouchableOpacity>
              </View>
            </View>
          </ScrollView>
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
              <TouchableOpacity style={styles.closeIconBtn} onPress={() => setShowBillModal(false)}>
                <Text style={styles.btnText}>✕</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.kotBar}>
              {(["PENDING", "PREPARING", "SERVED"] as KotStatus[]).map((st) => {
                const selected = currentKot === st;
                const label = st === "PENDING" ? "Pending" : st === "PREPARING" ? "Preparing" : "Served";
                return (
                  <TouchableOpacity
                    key={st}
                    style={[styles.kotChip, selected && styles.kotChipActive]}
                    onPress={() => handleSetKot(st)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    accessibilityLabel={label}
                  >
                    <Text style={styles.kotChipText}>
                      {selected ? `✓ ${label}` : label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
              <TouchableOpacity
                style={styles.kotShareBtn}
                onPress={handleShareKot}
                accessibilityRole="button"
                accessibilityLabel="Share KOT"
              >
                <Text style={styles.kotShareText}>KOT</Text>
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
                {hasValidUpi ? (
                  <>
                    <View
                      style={styles.qrWrapper}
                      accessible={true}
                      accessibilityRole="image"
                      accessibilityLabel={`UPI payment QR code for ${settings.restaurant_name}, UPI ID ${settings.upi_id}, ${selectedTable}, total ₹${grandTotal.toFixed(2)}`}
                    >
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
                    <Text style={styles.upiDetailsText}>
                      UPI ID: {settings.upi_id} • Total: ₹{grandTotal.toFixed(2)}
                    </Text>
                  </>
                ) : (
                  <TouchableOpacity style={styles.noUpiBox} onPress={() => { setShowBillModal(false); router.push("/setup"); }}>
                    <Text style={styles.noUpiText}>
                      {settings.upi_id ? "Invalid UPI ID format. Tap to fix in Setup." : "No UPI ID set yet. Tap here to add it in Setup."}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            )}

            <View style={styles.billActionsCol}>
              <TouchableOpacity
                style={styles.qrToggleBtn}
                onPress={() => setShowQrInBill((prev) => !prev)}
              >
                <Text style={styles.qrToggleText}>
                  {showQrInBill ? "Hide UPI QR Code" : "Show UPI QR Code"}
                </Text>
              </TouchableOpacity>

              <View style={styles.settleRow}>
                <TouchableOpacity style={[styles.clearBtn, { flex: 1, alignItems: "center" }]} onPress={() => handleSettleOrder("CASH")}>
                  <Text style={styles.btnText}>Settle Cash</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.payBtn, { flex: 1, alignItems: "center" }]} onPress={() => handleSettleOrder("UPI")}>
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
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12 },
  brandTitle: { color: "#F8FAFC", fontSize: 22, fontWeight: "800" },
  subText: { color: "#10B981", fontSize: 12, marginTop: 2 },
  addBtn: { backgroundColor: "#10B981", paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10 },
  addBtnLarge: { backgroundColor: "#10B981", paddingHorizontal: 22, paddingVertical: 14, borderRadius: 12, marginTop: 14 },
  addBtnText: { color: "#052E16", fontWeight: "800", fontSize: 14 },
  tableRow: { maxHeight: 48, marginBottom: 10 },
  tableChip: { backgroundColor: "#1E293B", paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, marginRight: 8, borderWidth: 2, borderColor: "transparent" },
  tableChipOccupied: { backgroundColor: "#1E3A2F", borderWidth: 2, borderColor: "#10B981" },
  tableChipActive: { backgroundColor: "#059669", borderWidth: 2, borderColor: "#F8FAFC" },
  tableText: { color: "#F8FAFC", fontWeight: "700" },
  filterSection: { marginBottom: 10 },
  searchInput: { backgroundColor: "#1E293B", color: "#F8FAFC", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, marginBottom: 8 },
  catRow: { maxHeight: 42 },
  catChip: { backgroundColor: "#1E293B", paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, marginRight: 8, borderWidth: 2, borderColor: "transparent" },
  catChipActive: { backgroundColor: "#059669", borderWidth: 2, borderColor: "#F8FAFC" },
  catText: { color: "#94A3B8", fontSize: 13, fontWeight: "700" },
  catTextActive: { color: "#F8FAFC" },
  menuArea: { flex: 1 },
  emptyBox: { borderWidth: 1, borderStyle: "dashed", borderColor: "#334155", borderRadius: 16, padding: 32, alignItems: "center", marginTop: 24 },
  emptyTitle: { color: "#F8FAFC", fontSize: 18, fontWeight: "700" },
  emptySub: { color: "#94A3B8", textAlign: "center", marginTop: 6 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  menuCard: { width: "48%", backgroundColor: "#1E293B", padding: 14, borderRadius: 14 },
  menuCardHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 6 },
  cardHeaderBadges: { flexDirection: "row", alignItems: "center", gap: 4 },
  emoji: { fontSize: 28 },
  dietBadge: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, borderWidth: 1.5 },
  vegBadge: { backgroundColor: "#052E16", borderColor: "#10B981", borderStyle: "solid" },
  nonVegBadge: { backgroundColor: "#450A0A", borderColor: "#F87171", borderStyle: "dashed" },
  dietBadgeText: { fontSize: 11, fontWeight: "700" },
  vegBadgeText: { color: "#6EE7B7" },
  nonVegBadgeText: { color: "#FCA5A5" },
  qtyBadge: { backgroundColor: "#10B981", borderRadius: 12, paddingHorizontal: 6, paddingVertical: 2 },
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
  upiDetailsText: { color: "#CBD5E1", fontSize: 13, fontWeight: "600", textAlign: "center", marginTop: 8 },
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
  emojiBtn: { backgroundColor: "#0F172A", padding: 8, borderRadius: 8, borderWidth: 2, borderColor: "transparent" },
  emojiBtnActive: { borderWidth: 2, borderColor: "#10B981" },
  input: { backgroundColor: "#0F172A", color: "#F8FAFC", borderRadius: 10, padding: 12, fontSize: 15, marginTop: 6 },
  priceChip: { backgroundColor: "#0F172A", paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, borderWidth: 2, borderColor: "transparent" },
  priceChipActive: { backgroundColor: "#059669", borderWidth: 2, borderColor: "#F8FAFC" },
  kotBar: { flexDirection: "row", gap: 6, marginBottom: 8 },
  kotChip: { flex: 1, backgroundColor: "#0F172A", paddingVertical: 7, borderRadius: 8, alignItems: "center", borderWidth: 2, borderColor: "#334155" },
  kotChipActive: { backgroundColor: "#059669", borderWidth: 2, borderColor: "#F8FAFC" },
  kotChipText: { color: "#F8FAFC", fontSize: 11, fontWeight: "700" },
  kotShareBtn: { backgroundColor: "#0F172A", paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "#F59E0B" },
  kotShareText: { color: "#FBBF24", fontSize: 11, fontWeight: "800" },
  modalFooter: { flexDirection: "row", justifyContent: "flex-end", gap: 10, marginTop: 18 },
});
