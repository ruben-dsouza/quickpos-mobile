import React, { useCallback, useRef, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect } from "expo-router";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { db, getTodayAnalytics } from "../lib/db";
import { exportOrdersCsv, runWithExportGuard } from "../lib/csvExport";

export default function AnalyticsScreen() {
  const insets = useSafeAreaInsets();
  const [revenue, setRevenue] = useState(0);
  const [orderCount, setOrderCount] = useState(0);
  const [upiTotal, setUpiTotal] = useState(0);
  const [cashTotal, setCashTotal] = useState(0);
  const [isExporting, setIsExporting] = useState(false);
  const exportingRef = useRef(false);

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
    await runWithExportGuard(exportingRef, setIsExporting, async () => {
      await exportOrdersCsv({
        db,
        openWriteHandle: () => {
          const file = new File(Paths.document, "quickpos-sales.csv");
          file.create({ overwrite: true });
          return { uri: file.uri, handle: file.open() };
        },
        isSharingAvailable: () => Sharing.isAvailableAsync(),
        shareFile: (uri) => Sharing.shareAsync(uri),
      });
    });
  };

  return (
    <View style={[styles.container, { paddingTop: Math.max(insets.top, 28) + 12 }]}>
      <Text style={styles.title}>Local SQLite Analytics</Text>
      <Text style={styles.subtitle}>100% Offline • Zero Cloud Latency</Text>
      <View style={styles.card}>
        <Text style={styles.cardLabel}>Today's Total Sales</Text>
        <Text style={styles.bigValue}>₹{revenue.toFixed(2)}</Text>
        <Text style={styles.meta}>{orderCount} settled bills</Text>
      </View>
      <View style={styles.row}>
        <View style={[styles.card, { flex: 1 }]}>
          <Text style={styles.cardLabel}>UPI Payments</Text>
          <Text style={[styles.midValue, { color: "#34D399" }]}>₹{upiTotal.toFixed(2)}</Text>
        </View>
        <View style={[styles.card, { flex: 1 }]}>
          <Text style={styles.cardLabel}>Cash Drawer</Text>
          <Text style={[styles.midValue, { color: "#FBBF24" }]}>₹{cashTotal.toFixed(2)}</Text>
        </View>
      </View>
      <TouchableOpacity style={styles.exportBtn} onPress={exportCsv} disabled={isExporting}>
        <Text style={styles.exportText}>Export Sales CSV</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#0B1120", paddingHorizontal: 18, paddingBottom: 18 },
  title: { color: "#F8FAFC", fontSize: 22, fontWeight: "800" },
  subtitle: { color: "#10B981", fontSize: 12, marginBottom: 18 },
  card: { backgroundColor: "#1E293B", padding: 18, borderRadius: 14, marginBottom: 12 },
  row: { flexDirection: "row", gap: 12 },
  cardLabel: { color: "#94A3B8", fontSize: 13, fontWeight: "600" },
  bigValue: { color: "#F8FAFC", fontSize: 32, fontWeight: "800", marginTop: 6 },
  midValue: { fontSize: 22, fontWeight: "800", marginTop: 6 },
  meta: { color: "#CBD5E1", fontSize: 13, marginTop: 4 },
  exportBtn: { backgroundColor: "#10B981", padding: 15, borderRadius: 12, alignItems: "center", marginTop: 10 },
  exportText: { color: "#052E16", fontWeight: "800", fontSize: 15 },
});
