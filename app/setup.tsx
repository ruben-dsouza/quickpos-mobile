import React, { useCallback, useState } from "react";
import { Alert, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { AccessibleButton, LabeledTextInput, ScreenHeading, SelectableChip } from "../components/ui";
import { getSettings, saveSettings } from "../lib/db";

const GST_OPTIONS = [0, 5, 12, 18];
const TABLE_COUNTS = [4, 6, 8, 10, 12];

export default function SetupScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [restaurantName, setRestaurantName] = useState("QuickPOS");
  const [upiId, setUpiId] = useState("");
  const [gstRate, setGstRate] = useState(5);
  const [tableCountInput, setTableCountInput] = useState("6");

  useFocusEffect(
    useCallback(() => {
      const current = getSettings();
      setRestaurantName(current.restaurant_name);
      setUpiId(current.upi_id);
      setGstRate(current.gst_rate);
      setTableCountInput(String(current.table_count));
    }, [])
  );

  const parsedTables = parseInt(tableCountInput, 10);

  const handleTableTextChange = (text: string) => {
    const digitsOnly = text.replace(/[^0-9]/g, "");
    setTableCountInput(digitsOnly);
  };

  const handleSave = () => {
    if (!restaurantName.trim()) {
      Alert.alert("Missing Name", "Please enter your restaurant or cafe name.");
      return;
    }
    const count = Number.isNaN(parsedTables) ? 0 : Math.min(Math.max(parsedTables, 0), 50);
    saveSettings({ restaurant_name: restaurantName, upi_id: upiId, gst_rate: gstRate, table_count: count });
    Alert.alert("Saved", `Restaurant profile updated (${count} tables + Parcel).`, [
      { text: "Go to Take Orders", onPress: () => router.replace("/") },
    ]);
  };

  return (
    <View style={[styles.container, { paddingTop: Math.max(insets.top, 24) + 12 }]}>
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
        <ScreenHeading style={styles.title}>Restaurant Setup</ScreenHeading>
        <Text style={styles.subtitle}>Stored 100% offline in local SQLite</Text>

        <View style={styles.card}>
          <LabeledTextInput
            label="Restaurant / Stall Name"
            labelStyle={styles.label}
            style={styles.input}
            placeholder="e.g., Spice Corner Cafe"
            placeholderTextColor="#64748B"
            value={restaurantName}
            onChangeText={setRestaurantName}
          />

          <LabeledTextInput
            label="Merchant UPI ID (for Dynamic QR Codes)"
            labelStyle={styles.label}
            hint="Leave blank if you only accept cash; QR bills will use this UPI ID automatically."
            hintStyle={styles.hint}
            style={styles.input}
            placeholder="e.g., yourname@okicici or 9876543210@paytm"
            placeholderTextColor="#64748B"
            autoCapitalize="none"
            keyboardType="email-address"
            value={upiId}
            onChangeText={setUpiId}
          />

          <Text style={styles.label}>Default GST Rate (%)</Text>
          <View style={styles.chipRow}>
            {GST_OPTIONS.map((rate) => (
              <SelectableChip
                key={rate}
                selected={gstRate === rate}
                accessibilityLabel={rate === 0 ? "No GST, 0 percent" : `${rate} percent GST`}
                style={[styles.chip, gstRate === rate && styles.chipActive]}
                onPress={() => setGstRate(rate)}
              >
                <Text style={styles.chipText}>{rate === 0 ? "No GST (0%)" : `${rate}%`}</Text>
              </SelectableChip>
            ))}
          </View>

          <Text style={styles.label}>Number of Dining Tables (+ Parcel)</Text>
          <View style={styles.chipRow}>
            {TABLE_COUNTS.map((cnt) => (
              <SelectableChip
                key={cnt}
                selected={parsedTables === cnt}
                accessibilityLabel={`${cnt} Tables`}
                style={[styles.chip, parsedTables === cnt && styles.chipActive]}
                onPress={() => setTableCountInput(String(cnt))}
              >
                <Text style={styles.chipText}>{cnt} Tables</Text>
              </SelectableChip>
            ))}
          </View>
          <LabeledTextInput
            label="Custom Table Count"
            labelStyle={styles.label}
            hint="Enter 0 for Parcel-only counter, or any number up to 50 tables."
            hintStyle={styles.hint}
            style={styles.input}
            placeholder="Custom table count (0–50, e.g. 15)"
            placeholderTextColor="#64748B"
            keyboardType="number-pad"
            maxLength={2}
            value={tableCountInput}
            onChangeText={handleTableTextChange}
          />
        </View>

        <AccessibleButton
          style={styles.saveBtn}
          onPress={handleSave}
          accessibilityLabel="Save and Start Billing"
          accessibilityHint="Saves restaurant settings and opens the ordering screen"
        >
          <Text style={styles.saveBtnText}>Save & Start Billing</Text>
        </AccessibleButton>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#0B1120", paddingHorizontal: 18 },
  title: { color: "#F8FAFC", fontSize: 22, fontWeight: "800" },
  subtitle: { color: "#10B981", fontSize: 12, marginBottom: 16 },
  card: { backgroundColor: "#1E293B", padding: 18, borderRadius: 14, marginBottom: 16 },
  label: { color: "#CBD5E1", fontSize: 13, fontWeight: "700", marginTop: 14, marginBottom: 6 },
  hint: { color: "#94A3B8", fontSize: 11, marginTop: 4 },
  input: { backgroundColor: "#0F172A", color: "#F8FAFC", borderRadius: 10, padding: 12, fontSize: 15 },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 },
  chip: { backgroundColor: "#0F172A", paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10 },
  chipActive: { backgroundColor: "#059669" },
  chipText: { color: "#F8FAFC", fontWeight: "700", fontSize: 13 },
  saveBtn: { backgroundColor: "#10B981", padding: 16, borderRadius: 12, alignItems: "center" },
  saveBtnText: { color: "#052E16", fontWeight: "800", fontSize: 16 },
});
