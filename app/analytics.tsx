import React, { useCallback, useState } from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect } from "expo-router";
import * as FileSystem from "expo-file-system";
import * as Sharing from "expo-sharing";
import { StatusBanner } from "../components/StatusBanner";
import { LAYOUT_TOKENS } from "../constants/layout";
import { useResponsiveScale } from "../hooks/useResponsiveScale";
import { useStatusAnnouncer } from "../hooks/useStatusAnnouncer";
import { db, getTodayAnalytics } from "../lib/db";

export default function AnalyticsScreen() {
  const insets = useSafeAreaInsets();
  const { statusState, announce } = useStatusAnnouncer();
  const { shouldStackKpiCards } = useResponsiveScale();
  const [revenue, setRevenue] = useState(0);
  const [orderCount, setOrderCount] = useState(0);
  const [upiTotal, setUpiTotal] = useState(0);
  const [cashTotal, setCashTotal] = useState(0);

  useFocusEffect(
    useCallback(() => {
      const { summary, split } = getTodayAnalytics();
      setRevenue(summary?.revenue ?? 0);
      setOrderCount(summary?.orders ?? 0);
      setUpiTotal(split.find((s) => s.payment_mode === "UPI")?.total ?? 0);
      setCashTotal(split.find((c) => c.payment_mode === "CASH")?.total ?? 0);
    }, [])
  );

  const exportCsv = async () => {
    try {
      const rows = db.getAllSync<any>("SELECT * FROM orders ORDER BY id DESC");
      const header = "id,table_label,subtotal,gst_amount,total,payment_mode,created_at\n";
      const body = rows.map((r) => `${r.id},${r.table_label},${r.subtotal},${r.gst_amount},${r.total},${r.payment_mode},"${r.created_at}"`).join("\n");
      const path = `${FileSystem.documentDirectory}quickpos-sales.csv`;
      await FileSystem.writeAsStringAsync(path, header + body);
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(path);
        announce(
          `Exported ${rows.length} ${rows.length === 1 ? "order" : "orders"} to CSV.`,
          "polite",
          { visible: true }
        );
      } else {
        announce(
          `Sharing is unavailable on this device. Saved CSV to ${path}`,
          "polite",
          { visible: true }
        );
      }
    } catch (error) {
      const detail = error instanceof Error ? error.message : "Unable to write CSV file.";
      announce(`Failed to export sales CSV: ${detail}`, "assertive", { visible: true });
    }
  };

  return (
    <View style={[styles.container, { paddingTop: Math.max(insets.top, 28) + 12 }]}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <Text style={styles.title}>Local SQLite Analytics</Text>
        <Text style={styles.subtitle}>100% Offline • Zero Cloud Latency</Text>
        <StatusBanner status={statusState} />
        <View style={styles.card}>
          <Text style={styles.cardLabel}>Today's Total Sales</Text>
          <Text style={styles.bigValue}>₹{revenue.toFixed(2)}</Text>
          <Text style={styles.meta}>{orderCount} settled bills</Text>
        </View>
        <View style={[styles.row, shouldStackKpiCards && styles.rowStacked]}>
          <View style={[styles.card, !shouldStackKpiCards && styles.kpiCardHalf]}>
            <Text style={styles.cardLabel}>UPI Payments</Text>
            <Text style={[styles.midValue, { color: "#34D399" }]}>₹{upiTotal.toFixed(2)}</Text>
          </View>
          <View style={[styles.card, !shouldStackKpiCards && styles.kpiCardHalf]}>
            <Text style={styles.cardLabel}>Cash Drawer</Text>
            <Text style={[styles.midValue, { color: "#FBBF24" }]}>₹{cashTotal.toFixed(2)}</Text>
          </View>
        </View>
        <TouchableOpacity style={styles.exportBtn} onPress={exportCsv}>
          <Text style={styles.exportText}>Export Sales CSV</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#0B1120", paddingHorizontal: LAYOUT_TOKENS.analyticsPaddingHorizontal },
  scrollContent: { paddingBottom: 32 },
  title: { color: "#F8FAFC", fontSize: 22, fontWeight: "800" },
  subtitle: { color: "#10B981", fontSize: 12, marginBottom: 18 },
  card: { backgroundColor: "#1E293B", padding: 18, borderRadius: LAYOUT_TOKENS.cardBorderRadius, marginBottom: 12 },
  kpiCardHalf: { flex: 1 },
  row: { flexDirection: "row", gap: 12 },
  rowStacked: { flexDirection: "column", gap: 0 },
  cardLabel: { color: "#94A3B8", fontSize: 13, fontWeight: "600" },
  bigValue: { color: "#F8FAFC", fontSize: 32, fontWeight: "800", marginTop: 6 },
  midValue: { fontSize: 22, fontWeight: "800", marginTop: 6 },
  meta: { color: "#CBD5E1", fontSize: 13, marginTop: 4 },
  exportBtn: { backgroundColor: "#10B981", padding: 15, borderRadius: 12, alignItems: "center", marginTop: 10, minHeight: LAYOUT_TOKENS.minTouchTarget, justifyContent: "center" },
  exportText: { color: "#052E16", fontWeight: "800", fontSize: 15 },
});
