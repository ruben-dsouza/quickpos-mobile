import React, { useCallback, useState } from "react";
import { Alert, Modal, ScrollView, Share, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect } from "expo-router";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import { ActionButton } from "../components/ui/ActionButton";
import { SelectableChip } from "../components/ui/SelectableChip";
import { THEME } from "../constants/theme";
import {
  AnalyticsPeriod,
  db,
  getAnalyticsByPeriod,
  getOrderItems,
  getRecentBills,
  getSettings,
  OrderItemRow,
  PeriodAnalytics,
  RecentBill,
  voidOrder,
} from "../lib/db";

const PERIODS: { key: AnalyticsPeriod; label: string; title: string }[] = [
  { key: "day", label: "Today", title: "Today's Total Sales" },
  { key: "month", label: "This Month", title: "This Month's Sales" },
  { key: "year", label: "This Year", title: "This Year's Sales" },
];

export default function AnalyticsScreen() {
  const insets = useSafeAreaInsets();
  const [period, setPeriod] = useState<AnalyticsPeriod>("day");
  const [stats, setStats] = useState<PeriodAnalytics>({
    revenue: 0,
    orders: 0,
    upiTotal: 0,
    cashTotal: 0,
    topDishes: [],
  });
  const [recentBills, setRecentBills] = useState<RecentBill[]>([]);
  const [selectedBill, setSelectedBill] = useState<RecentBill | null>(null);
  const [selectedBillItems, setSelectedBillItems] = useState<OrderItemRow[]>([]);

  const loadAnalytics = useCallback((selected: AnalyticsPeriod) => {
    setStats(getAnalyticsByPeriod(selected));
    setRecentBills(getRecentBills(selected, 30));
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadAnalytics(period);
    }, [loadAnalytics, period])
  );

  const handlePeriodChange = (next: AnalyticsPeriod) => {
    setPeriod(next);
    loadAnalytics(next);
  };

  const openBillDetail = (bill: RecentBill) => {
    setSelectedBill(bill);
    setSelectedBillItems(getOrderItems(bill.id));
  };

  const handleSharePastBill = async () => {
    if (!selectedBill) return;
    const s = getSettings();
    const lines = [
      s.restaurant_name,
      `Bill #${selectedBill.id} • ${selectedBill.table_label}`,
      `Date: ${selectedBill.created_at}`,
      "------------------------",
      ...(selectedBillItems.length > 0
        ? selectedBillItems.map((i) => `${i.item_name} x${i.qty} = ₹${i.line_total.toFixed(2)}`)
        : ["(Itemized details not recorded for this legacy bill)"]),
      "------------------------",
      `Subtotal: ₹${selectedBill.subtotal.toFixed(2)}`,
      ...(selectedBill.gst_amount > 0 ? [`GST: ₹${selectedBill.gst_amount.toFixed(2)}`] : []),
      `TOTAL: ₹${selectedBill.total.toFixed(2)} (${selectedBill.payment_mode})`,
    ];
    await Share.share({ message: lines.join("\n") });
  };

  const handleVoidBill = () => {
    if (!selectedBill) return;
    Alert.alert(
      `Void Bill #${selectedBill.id}?`,
      `This will delete the ₹${selectedBill.total.toFixed(2)} bill for ${selectedBill.table_label} and remove its items from analytics.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Void / Delete",
          style: "destructive",
          onPress: () => {
            voidOrder(selectedBill.id);
            setSelectedBill(null);
            setSelectedBillItems([]);
            loadAnalytics(period);
          },
        },
      ]
    );
  };

  const avgOrder = stats.orders > 0 ? stats.revenue / stats.orders : 0;
  const activeMeta = PERIODS.find((p) => p.key === period) ?? PERIODS[0];

  const exportCsv = async () => {
    const rows = db.getAllSync<any>("SELECT * FROM orders ORDER BY id DESC");
    const header = "id,table_label,subtotal,gst_amount,total,payment_mode,created_at\n";
    const body = rows.map((r) => `${r.id},${r.table_label},${r.subtotal},${r.gst_amount},${r.total},${r.payment_mode},"${r.created_at}"`).join("\n");
    const path = `${FileSystem.documentDirectory}quickpos-sales.csv`;
    await FileSystem.writeAsStringAsync(path, header + body);
    if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(path);
  };

  return (
    <View style={[styles.container, { paddingTop: Math.max(insets.top, 28) + 12 }]}>
      <ScrollView contentContainerStyle={{ paddingBottom: 28 }} showsVerticalScrollIndicator={false}>
        <Text style={styles.title}>Local SQLite Analytics</Text>
        <Text style={styles.subtitle}>100% Offline • Zero Cloud Latency</Text>

        <View style={styles.segmentRow}>
          {PERIODS.map((p) => (
            <SelectableChip
              key={p.key}
              label={p.label}
              selected={period === p.key}
              onPress={() => handlePeriodChange(p.key)}
              surface="card"
              style={styles.segmentBtn}
              textStyle={styles.segmentText}
            />
          ))}
        </View>

        <View style={styles.card}>
          <Text style={styles.cardLabel}>{activeMeta.title}</Text>
          <Text style={styles.bigValue}>₹{stats.revenue.toFixed(2)}</Text>
          <Text style={styles.meta}>
            {stats.orders} settled bills • Avg ₹{avgOrder.toFixed(0)} / bill
          </Text>
        </View>

        <View style={styles.row}>
          <View style={[styles.card, { flex: 1 }]}>
            <Text style={styles.cardLabel}>UPI Payments</Text>
            <Text style={[styles.midValue, { color: THEME.text.accentLight }]}>₹{stats.upiTotal.toFixed(2)}</Text>
          </View>
          <View style={[styles.card, { flex: 1 }]}>
            <Text style={styles.cardLabel}>Cash Drawer</Text>
            <Text style={[styles.midValue, { color: THEME.text.warning }]}>₹{stats.cashTotal.toFixed(2)}</Text>
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Most Sold Dishes ({activeMeta.label})</Text>
          {stats.topDishes.length === 0 ? (
            <Text style={styles.emptyText}>
              No dish sales recorded for {activeMeta.label.toLowerCase()} yet. Settle a new bill to populate this leaderboard.
            </Text>
          ) : (
            stats.topDishes.map((dish, idx) => (
              <View key={dish.item_name} style={styles.dishRow}>
                <View style={styles.rankBadge}>
                  <Text style={styles.rankText}>#{idx + 1}</Text>
                </View>
                <View style={{ flex: 1, paddingHorizontal: 10 }}>
                  <Text style={styles.dishName} numberOfLines={1}>{dish.emoji} {dish.item_name}</Text>
                  <Text style={styles.dishMeta}>{dish.total_qty} sold</Text>
                </View>
                <Text style={styles.dishRevenue}>₹{dish.total_revenue.toFixed(0)}</Text>
              </View>
            ))
          )}
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Recent Bills ({activeMeta.label})</Text>
          {recentBills.length === 0 ? (
            <Text style={styles.emptyText}>No settled bills for {activeMeta.label.toLowerCase()} yet.</Text>
          ) : (
            recentBills.map((bill) => (
              <TouchableOpacity key={bill.id} style={styles.billRow} onPress={() => openBillDetail(bill)}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.billTitle}>#{bill.id} • {bill.table_label}</Text>
                  <Text style={styles.billMeta}>{bill.created_at}</Text>
                </View>
                <View style={{ alignItems: "flex-end" }}>
                  <Text style={styles.billTotal}>₹{bill.total.toFixed(2)}</Text>
                  <Text style={[styles.billMode, { color: bill.payment_mode === "UPI" ? THEME.text.accentLight : THEME.text.warning }]}>
                    {bill.payment_mode}
                  </Text>
                </View>
              </TouchableOpacity>
            ))
          )}
        </View>

        <ActionButton label="Export Sales CSV" onPress={exportCsv} style={styles.exportBtn} />
      </ScrollView>

      <Modal visible={selectedBill !== null} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            {selectedBill && (
              <>
                <View style={styles.modalHeader}>
                  <View>
                    <Text style={styles.modalTitle}>Bill #{selectedBill.id} • {selectedBill.table_label}</Text>
                    <Text style={styles.billMeta}>{selectedBill.created_at}</Text>
                  </View>
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel="Close bill details"
                    style={styles.closeBtn}
                    onPress={() => setSelectedBill(null)}
                  >
                    <Text style={styles.btnText}>✕</Text>
                  </TouchableOpacity>
                </View>

                <ScrollView style={styles.itemsBox}>
                  {selectedBillItems.length === 0 ? (
                    <Text style={styles.emptyText}>No itemized records stored for this bill.</Text>
                  ) : (
                    selectedBillItems.map((item) => (
                      <View key={item.id} style={styles.dishRow}>
                        <Text style={[styles.dishName, { flex: 1 }]}>{item.emoji} {item.item_name} × {item.qty}</Text>
                        <Text style={styles.dishRevenue}>₹{item.line_total.toFixed(2)}</Text>
                      </View>
                    ))
                  )}
                </ScrollView>

                <View style={styles.totalSummary}>
                  <Text style={styles.billMeta}>Subtotal: ₹{selectedBill.subtotal.toFixed(2)}  •  GST: ₹{selectedBill.gst_amount.toFixed(2)}</Text>
                  <Text style={styles.modalTotal}>Total: ₹{selectedBill.total.toFixed(2)} ({selectedBill.payment_mode})</Text>
                </View>

                <View style={styles.modalActions}>
                  <ActionButton
                    variant="danger"
                    label="Void Bill"
                    onPress={handleVoidBill}
                    style={styles.voidBtn}
                  />
                  <TouchableOpacity
                    accessibilityRole="button"
                    style={[styles.shareBtn, { flex: 1 }]}
                    onPress={handleSharePastBill}
                  >
                    <Text style={styles.shareBtnText}>Share Receipt</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: THEME.surface.screen, paddingHorizontal: 18 },
  title: { color: THEME.text.primary, fontSize: 22, fontWeight: "800" },
  subtitle: { color: THEME.text.accent, fontSize: 12, marginBottom: 14 },
  segmentRow: { flexDirection: "row", backgroundColor: THEME.surface.card, borderRadius: 12, padding: 4, marginBottom: 14, gap: 4 },
  segmentBtn: { flex: 1, paddingHorizontal: 8, paddingVertical: 10, borderRadius: 9, alignItems: "center" },
  segmentText: { fontWeight: "700", fontSize: 13 },
  card: { backgroundColor: THEME.surface.card, padding: 18, borderRadius: 14, marginBottom: 12 },
  row: { flexDirection: "row", gap: 12 },
  cardLabel: { color: THEME.text.muted, fontSize: 13, fontWeight: "600" },
  bigValue: { color: THEME.text.primary, fontSize: 32, fontWeight: "800", marginTop: 6 },
  midValue: { fontSize: 22, fontWeight: "800", marginTop: 6 },
  meta: { color: THEME.text.secondary, fontSize: 13, marginTop: 4 },
  sectionTitle: { color: THEME.text.primary, fontSize: 16, fontWeight: "800", marginBottom: 10 },
  emptyText: { color: THEME.text.muted, fontSize: 13, lineHeight: 19 },
  dishRow: { flexDirection: "row", alignItems: "center", paddingVertical: 10, borderTopWidth: 1, borderTopColor: THEME.surface.input },
  rankBadge: { backgroundColor: THEME.surface.input, borderRadius: 8, width: 32, height: 32, alignItems: "center", justifyContent: "center" },
  rankText: { color: THEME.text.accentLight, fontWeight: "800", fontSize: 12 },
  dishName: { color: THEME.text.primary, fontSize: 15, fontWeight: "700" },
  dishMeta: { color: THEME.text.muted, fontSize: 12, marginTop: 2 },
  dishRevenue: { color: THEME.text.accentLight, fontSize: 15, fontWeight: "800" },
  billRow: { flexDirection: "row", alignItems: "center", paddingVertical: 11, borderTopWidth: 1, borderTopColor: THEME.surface.input },
  billTitle: { color: THEME.text.primary, fontSize: 14, fontWeight: "700" },
  billMeta: { color: THEME.text.muted, fontSize: 11, marginTop: 2 },
  billTotal: { color: THEME.text.primary, fontSize: 15, fontWeight: "800" },
  billMode: { fontSize: 11, fontWeight: "700", marginTop: 2 },
  exportBtn: { padding: 15, borderRadius: 12, marginTop: 6 },
  modalBackdrop: { flex: 1, backgroundColor: THEME.surface.backdrop, justifyContent: "center", padding: 16 },
  modalCard: { backgroundColor: THEME.surface.card, borderRadius: 16, padding: 18, maxHeight: "88%" },
  modalHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 10 },
  modalTitle: { color: THEME.text.primary, fontSize: 18, fontWeight: "800" },
  closeBtn: { backgroundColor: THEME.action.secondary.background, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  itemsBox: { maxHeight: 220, borderTopWidth: 1, borderBottomWidth: 1, borderColor: THEME.border.dashed, marginVertical: 6 },
  totalSummary: { marginTop: 8, gap: 4 },
  modalTotal: { color: THEME.text.accentLight, fontSize: 17, fontWeight: "800" },
  modalActions: { flexDirection: "row", gap: 8, marginTop: 14 },
  voidBtn: { flex: 1, paddingVertical: 12, borderRadius: 10 },
  shareBtn: { backgroundColor: THEME.surface.input, borderWidth: 1, borderColor: THEME.border.info, paddingVertical: 12, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  shareBtnText: { color: THEME.text.info, fontWeight: "800", fontSize: 14 },
  btnText: { color: THEME.action.secondary.foreground, fontWeight: "700" },
});
