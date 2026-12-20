import React, { useCallback, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect } from "expo-router";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import { ActionButton } from "../components/ui/ActionButton";
import { SelectableChip } from "../components/ui/SelectableChip";
import { THEME } from "../constants/theme";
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

  const loadAnalytics = useCallback((selected: AnalyticsPeriod) => {
    setStats(getAnalyticsByPeriod(selected));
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

        <ActionButton label="Export Sales CSV" onPress={exportCsv} style={styles.exportBtn} />
      </ScrollView>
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
  exportBtn: { padding: 15, borderRadius: 12, marginTop: 6 },
});
