import React, { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect } from "expo-router";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import { ActionButton } from "../components/ui/ActionButton";
import { THEME } from "../constants/theme";
import { db, getTodayAnalytics } from "../lib/db";

export default function AnalyticsScreen() {
  const insets = useSafeAreaInsets();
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
    const rows = db.getAllSync<any>("SELECT * FROM orders ORDER BY id DESC");
    const header = "id,table_label,subtotal,gst_amount,total,payment_mode,created_at\n";
    const body = rows.map((r) => `${r.id},${r.table_label},${r.subtotal},${r.gst_amount},${r.total},${r.payment_mode},"${r.created_at}"`).join("\n");
    const path = `${FileSystem.documentDirectory}quickpos-sales.csv`;
    await FileSystem.writeAsStringAsync(path, header + body);
    if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(path);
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
          <Text style={[styles.midValue, { color: THEME.text.accentLight }]}>₹{upiTotal.toFixed(2)}</Text>
        </View>
        <View style={[styles.card, { flex: 1 }]}>
          <Text style={styles.cardLabel}>Cash Drawer</Text>
          <Text style={[styles.midValue, { color: THEME.text.warning }]}>₹{cashTotal.toFixed(2)}</Text>
        </View>
      </View>
      <ActionButton label="Export Sales CSV" onPress={exportCsv} style={styles.exportBtn} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: THEME.surface.screen, paddingHorizontal: 18, paddingBottom: 18 },
  title: { color: THEME.text.primary, fontSize: 22, fontWeight: "800" },
  subtitle: { color: THEME.text.accent, fontSize: 12, marginBottom: 18 },
  card: { backgroundColor: THEME.surface.card, padding: 18, borderRadius: 14, marginBottom: 12 },
  row: { flexDirection: "row", gap: 12 },
  cardLabel: { color: THEME.text.muted, fontSize: 13, fontWeight: "600" },
  bigValue: { color: THEME.text.primary, fontSize: 32, fontWeight: "800", marginTop: 6 },
  midValue: { fontSize: 22, fontWeight: "800", marginTop: 6 },
  meta: { color: THEME.text.secondary, fontSize: 13, marginTop: 4 },
  exportBtn: { padding: 15, borderRadius: 12, marginTop: 10 },
});
