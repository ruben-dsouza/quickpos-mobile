import React, { useCallback, useState } from "react";
import { Alert, Modal, ScrollView, Share, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect } from "expo-router";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import { AccessibleButton, ScreenHeading, SelectableChip } from "../components/ui";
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
        <ScreenHeading style={styles.title}>Local SQLite Analytics</ScreenHeading>
        <Text style={styles.subtitle}>100% Offline • Zero Cloud Latency</Text>

        <View style={styles.segmentRow}>
          {PERIODS.map((p) => {
            const active = period === p.key;
            return (
              <SelectableChip
                key={p.key}
                style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                onPress={() => handlePeriodChange(p.key)}
                selected={active}
                accessibilityLabel={`${p.label} analytics`}
                accessibilityHint={`Shows sales analytics for ${p.label.toLowerCase()}`}
              >
                <Text style={[styles.segmentText, active && styles.segmentTextActive]}>{p.label}</Text>
              </SelectableChip>
            );
          })}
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
            <Text style={[styles.midValue, { color: "#34D399" }]}>₹{stats.upiTotal.toFixed(2)}</Text>
          </View>
          <View style={[styles.card, { flex: 1 }]}>
            <Text style={styles.cardLabel}>Cash Drawer</Text>
            <Text style={[styles.midValue, { color: "#FBBF24" }]}>₹{stats.cashTotal.toFixed(2)}</Text>
          </View>
        </View>

        <View style={styles.card}>
          <ScreenHeading style={styles.sectionTitle}>Most Sold Dishes ({activeMeta.label})</ScreenHeading>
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
          <ScreenHeading style={styles.sectionTitle}>Recent Bills ({activeMeta.label})</ScreenHeading>
          {recentBills.length === 0 ? (
            <Text style={styles.emptyText}>No settled bills for {activeMeta.label.toLowerCase()} yet.</Text>
          ) : (
            recentBills.map((bill) => (
              <AccessibleButton
                key={bill.id}
                style={styles.billRow}
                onPress={() => openBillDetail(bill)}
                accessibilityLabel={`Bill ${bill.id}, ${bill.table_label}, ₹${bill.total.toFixed(2)}, paid by ${bill.payment_mode}`}
                accessibilityHint="Opens itemized bill details"
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.billTitle}>#{bill.id} • {bill.table_label}</Text>
                  <Text style={styles.billMeta}>{bill.created_at}</Text>
                </View>
                <View style={{ alignItems: "flex-end" }}>
                  <Text style={styles.billTotal}>₹{bill.total.toFixed(2)}</Text>
                  <Text style={[styles.billMode, { color: bill.payment_mode === "UPI" ? "#34D399" : "#FBBF24" }]}>
                    {bill.payment_mode}
                  </Text>
                </View>
              </AccessibleButton>
            ))
          )}
        </View>

        <AccessibleButton
          style={styles.exportBtn}
          onPress={exportCsv}
          accessibilityLabel="Export Sales CSV"
          accessibilityHint="Exports order history to a CSV file"
        >
          <Text style={styles.exportText}>Export Sales CSV</Text>
        </AccessibleButton>
      </ScrollView>

      <Modal visible={selectedBill !== null} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            {selectedBill && (
              <>
                <View style={styles.modalHeader}>
                  <View>
                    <ScreenHeading style={styles.modalTitle}>Bill #{selectedBill.id} • {selectedBill.table_label}</ScreenHeading>
                    <Text style={styles.billMeta}>{selectedBill.created_at}</Text>
                  </View>
                  <AccessibleButton
                    style={styles.closeBtn}
                    onPress={() => setSelectedBill(null)}
                    accessibilityLabel="Close bill details"
                    accessibilityHint="Closes the bill detail dialog"
                  >
                    <Text style={styles.btnText}>✕</Text>
                  </AccessibleButton>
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
                  <AccessibleButton
                    style={[styles.voidBtn, { flex: 1 }]}
                    onPress={handleVoidBill}
                    accessibilityLabel={`Void Bill ${selectedBill.id}`}
                    accessibilityHint="Deletes this bill and removes it from analytics"
                  >
                    <Text style={styles.btnText}>Void Bill</Text>
                  </AccessibleButton>
                  <AccessibleButton
                    style={[styles.shareBtn, { flex: 1 }]}
                    onPress={handleSharePastBill}
                    accessibilityLabel={`Share Receipt for Bill ${selectedBill.id}`}
                    accessibilityHint="Shares a text summary of this bill"
                  >
                    <Text style={styles.shareBtnText}>Share Receipt</Text>
                  </AccessibleButton>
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
  container: { flex: 1, backgroundColor: "#0B1120", paddingHorizontal: 18 },
  title: { color: "#F8FAFC", fontSize: 22, fontWeight: "800" },
  subtitle: { color: "#10B981", fontSize: 12, marginBottom: 14 },
  segmentRow: { flexDirection: "row", backgroundColor: "#1E293B", borderRadius: 12, padding: 4, marginBottom: 14, gap: 4 },
  segmentBtn: { flex: 1, paddingVertical: 10, borderRadius: 9, alignItems: "center" },
  segmentBtnActive: { backgroundColor: "#059669" },
  segmentText: { color: "#94A3B8", fontWeight: "700", fontSize: 13 },
  segmentTextActive: { color: "#F8FAFC" },
  card: { backgroundColor: "#1E293B", padding: 18, borderRadius: 14, marginBottom: 12 },
  row: { flexDirection: "row", gap: 12 },
  cardLabel: { color: "#94A3B8", fontSize: 13, fontWeight: "600" },
  bigValue: { color: "#F8FAFC", fontSize: 32, fontWeight: "800", marginTop: 6 },
  midValue: { fontSize: 22, fontWeight: "800", marginTop: 6 },
  meta: { color: "#CBD5E1", fontSize: 13, marginTop: 4 },
  sectionTitle: { color: "#F8FAFC", fontSize: 16, fontWeight: "800", marginBottom: 10 },
  emptyText: { color: "#94A3B8", fontSize: 13, lineHeight: 19 },
  dishRow: { flexDirection: "row", alignItems: "center", paddingVertical: 10, borderTopWidth: 1, borderTopColor: "#0F172A" },
  rankBadge: { backgroundColor: "#0F172A", borderRadius: 8, width: 32, height: 32, alignItems: "center", justifyContent: "center" },
  rankText: { color: "#34D399", fontWeight: "800", fontSize: 12 },
  dishName: { color: "#F8FAFC", fontSize: 15, fontWeight: "700" },
  dishMeta: { color: "#94A3B8", fontSize: 12, marginTop: 2 },
  dishRevenue: { color: "#34D399", fontSize: 15, fontWeight: "800" },
  billRow: { flexDirection: "row", alignItems: "center", paddingVertical: 11, borderTopWidth: 1, borderTopColor: "#0F172A" },
  billTitle: { color: "#F8FAFC", fontSize: 14, fontWeight: "700" },
  billMeta: { color: "#94A3B8", fontSize: 11, marginTop: 2 },
  billTotal: { color: "#F8FAFC", fontSize: 15, fontWeight: "800" },
  billMode: { fontSize: 11, fontWeight: "700", marginTop: 2 },
  exportBtn: { backgroundColor: "#10B981", padding: 15, borderRadius: 12, alignItems: "center", marginTop: 6 },
  exportText: { color: "#052E16", fontWeight: "800", fontSize: 15 },
  modalBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.78)", justifyContent: "center", padding: 16 },
  modalCard: { backgroundColor: "#1E293B", borderRadius: 16, padding: 18, maxHeight: "88%" },
  modalHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 10 },
  modalTitle: { color: "#F8FAFC", fontSize: 18, fontWeight: "800" },
  closeBtn: { backgroundColor: "#334155", paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  itemsBox: { maxHeight: 220, borderTopWidth: 1, borderBottomWidth: 1, borderColor: "#334155", marginVertical: 6 },
  totalSummary: { marginTop: 8, gap: 4 },
  modalTotal: { color: "#34D399", fontSize: 17, fontWeight: "800" },
  modalActions: { flexDirection: "row", gap: 8, marginTop: 14 },
  voidBtn: { backgroundColor: "#991B1B", paddingVertical: 12, borderRadius: 10, alignItems: "center" },
  shareBtn: { backgroundColor: "#0F172A", borderWidth: 1, borderColor: "#38BDF8", paddingVertical: 12, borderRadius: 10, alignItems: "center" },
  shareBtnText: { color: "#38BDF8", fontWeight: "800", fontSize: 14 },
  btnText: { color: "#F8FAFC", fontWeight: "700" },
});
