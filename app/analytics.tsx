import React, { useCallback, useState } from "react";
import { AccessibilityInfo, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect } from "expo-router";
import * as FileSystem from "expo-file-system";
import * as Sharing from "expo-sharing";
import { AnalyticsPeriod, db, getAnalyticsByPeriod, PeriodAnalytics } from "../lib/db";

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
  const [exportStatus, setExportStatus] = useState("");

  const loadAnalytics = useCallback((selected: AnalyticsPeriod) => {
    setStats(getAnalyticsByPeriod(selected));
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadAnalytics(period);
    }, [loadAnalytics, period])
  );

  const updateExportStatus = (message: string) => {
    setExportStatus(message);
    AccessibilityInfo.announceForAccessibility(message);
  };

  const handlePeriodChange = (next: AnalyticsPeriod) => {
    setPeriod(next);
    loadAnalytics(next);
  };

  const avgOrder = stats.orders > 0 ? stats.revenue / stats.orders : 0;
  const activeMeta = PERIODS.find((p) => p.key === period) ?? PERIODS[0];
  const exportCsv = async () => {
    try {
      const rows = db.getAllSync<any>("SELECT * FROM orders ORDER BY id DESC");
      const header = "id,table_label,subtotal,gst_amount,total,payment_mode,created_at\n";
      const body = rows.map((r) => `${r.id},${r.table_label},${r.subtotal},${r.gst_amount},${r.total},${r.payment_mode},"${r.created_at}"`).join("\n");
      const path = `${FileSystem.documentDirectory}quickpos-sales.csv`;
      await FileSystem.writeAsStringAsync(path, header + body);
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(path);
        updateExportStatus(`Exported ${rows.length} ${rows.length === 1 ? "order" : "orders"} to CSV.`);
      } else {
        updateExportStatus("CSV saved locally, but sharing is unavailable on this device.");
      }
    } catch {
      updateExportStatus("Failed to export sales CSV. Please try again.");
    }
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[
        styles.contentContainer,
        { paddingTop: Math.max(insets.top, 28) + 12, paddingBottom: Math.max(insets.bottom, 28) + 12 },
      ]}
      showsVerticalScrollIndicator={false}
    >
      <Text style={styles.title}>Local SQLite Analytics</Text>
      <Text style={styles.subtitle}>100% Offline • Zero Cloud Latency</Text>

      <View style={styles.segmentRow}>
        {PERIODS.map((p) => {
          const active = period === p.key;
          return (
            <TouchableOpacity
              key={p.key}
              style={[styles.segmentBtn, active && styles.segmentBtnActive]}
              onPress={() => handlePeriodChange(p.key)}
            >
              <Text style={[styles.segmentText, active && styles.segmentTextActive]}>{p.label}</Text>
            </TouchableOpacity>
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
        <View style={[styles.card, styles.splitCard]}>
          <Text style={styles.cardLabel}>UPI Payments</Text>
          <Text style={[styles.midValue, { color: "#34D399" }]}>₹{stats.upiTotal.toFixed(2)}</Text>
        </View>
        <View style={[styles.card, styles.splitCard]}>
          <Text style={styles.cardLabel}>Cash Drawer</Text>
          <Text style={[styles.midValue, { color: "#FBBF24" }]}>₹{stats.cashTotal.toFixed(2)}</Text>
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
                <Text style={styles.dishName}>{dish.emoji} {dish.item_name}</Text>
                <Text style={styles.dishMeta}>{dish.total_qty} sold</Text>
              </View>
              <Text style={styles.dishRevenue}>₹{dish.total_revenue.toFixed(0)}</Text>
            </View>
          ))
        )}
      </View>

      <TouchableOpacity style={styles.exportBtn} onPress={exportCsv}>
        <Text style={styles.exportText}>Export Sales CSV</Text>
      </TouchableOpacity>
      <Text style={styles.exportStatus} accessibilityLiveRegion="polite">
        {exportStatus}
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#0B1120" },
  contentContainer: { paddingHorizontal: 18, paddingBottom: 28 },
  title: { color: "#F8FAFC", fontSize: 22, fontWeight: "800" },
  subtitle: { color: "#10B981", fontSize: 12, marginBottom: 14 },
  segmentRow: { flexDirection: "row", flexWrap: "wrap", backgroundColor: "#1E293B", borderRadius: 12, padding: 4, marginBottom: 14, gap: 4 },
  segmentBtn: { flex: 1, minWidth: 90, paddingVertical: 10, paddingHorizontal: 8, borderRadius: 9, alignItems: "center" },
  segmentBtnActive: { backgroundColor: "#059669" },
  segmentText: { color: "#94A3B8", fontWeight: "700", fontSize: 13 },
  segmentTextActive: { color: "#F8FAFC" },
  card: { backgroundColor: "#1E293B", padding: 18, borderRadius: 14, marginBottom: 12 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 12, rowGap: 12, marginBottom: 12 },
  splitCard: { flex: 1, minWidth: 140, marginBottom: 0 },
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
  exportBtn: { backgroundColor: "#10B981", padding: 15, borderRadius: 12, alignItems: "center", marginTop: 6 },
  exportText: { color: "#052E16", fontWeight: "800", fontSize: 15 },
  exportStatus: { color: "#CBD5E1", fontSize: 13, marginTop: 12, textAlign: "center" },
});
