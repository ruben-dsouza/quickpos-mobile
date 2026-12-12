import React, { useCallback, useState } from "react";
import { AccessibilityInfo, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect } from "expo-router";
import * as FileSystem from "expo-file-system";
import * as Sharing from "expo-sharing";
import { db, getTodayAnalytics } from "../lib/db";

export default function AnalyticsScreen() {
  const insets = useSafeAreaInsets();
  const [revenue, setRevenue] = useState(0);
  const [orderCount, setOrderCount] = useState(0);
  const [upiTotal, setUpiTotal] = useState(0);
  const [cashTotal, setCashTotal] = useState(0);
  const [exportStatus, setExportStatus] = useState("");

  useFocusEffect(
    useCallback(() => {
      const { summary, split } = getTodayAnalytics();
      setRevenue(summary?.revenue ?? 0);
      setOrderCount(summary?.orders ?? 0);
      setUpiTotal(split.find((s) => s.payment_mode === "UPI")?.total ?? 0);
      setCashTotal(split.find((c) => c.payment_mode === "CASH")?.total ?? 0);
    }, [])
  );

  const updateExportStatus = (message: string) => {
    setExportStatus(message);
    AccessibilityInfo.announceForAccessibility(message);
  };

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
        { paddingTop: Math.max(insets.top, 28) + 12, paddingBottom: Math.max(insets.bottom, 18) + 12 },
      ]}
    >
      <Text style={styles.title}>Local SQLite Analytics</Text>
      <Text style={styles.subtitle}>100% Offline • Zero Cloud Latency</Text>
      <View style={styles.card}>
        <Text style={styles.cardLabel}>Today's Total Sales</Text>
        <Text style={styles.bigValue}>₹{revenue.toFixed(2)}</Text>
        <Text style={styles.meta}>{orderCount} settled bills</Text>
      </View>
      <View style={styles.row}>
        <View style={[styles.card, styles.splitCard]}>
          <Text style={styles.cardLabel}>UPI Payments</Text>
          <Text style={[styles.midValue, { color: "#34D399" }]}>₹{upiTotal.toFixed(2)}</Text>
        </View>
        <View style={[styles.card, styles.splitCard]}>
          <Text style={styles.cardLabel}>Cash Drawer</Text>
          <Text style={[styles.midValue, { color: "#FBBF24" }]}>₹{cashTotal.toFixed(2)}</Text>
        </View>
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
  contentContainer: { paddingHorizontal: 18, paddingBottom: 18 },
  title: { color: "#F8FAFC", fontSize: 22, fontWeight: "800" },
  subtitle: { color: "#10B981", fontSize: 12, marginBottom: 18 },
  card: { backgroundColor: "#1E293B", padding: 18, borderRadius: 14, marginBottom: 12 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 12, rowGap: 12, marginBottom: 12 },
  splitCard: { flex: 1, minWidth: 140, marginBottom: 0 },
  cardLabel: { color: "#94A3B8", fontSize: 13, fontWeight: "600" },
  bigValue: { color: "#F8FAFC", fontSize: 32, fontWeight: "800", marginTop: 6 },
  midValue: { fontSize: 22, fontWeight: "800", marginTop: 6 },
  meta: { color: "#CBD5E1", fontSize: 13, marginTop: 4 },
  exportBtn: { backgroundColor: "#10B981", padding: 15, borderRadius: 12, alignItems: "center", marginTop: 10 },
  exportText: { color: "#052E16", fontWeight: "800", fontSize: 15 },
  exportStatus: { color: "#CBD5E1", fontSize: 13, marginTop: 12, textAlign: "center" },
});
