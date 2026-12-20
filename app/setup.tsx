import React, { useCallback, useState } from "react";
import { Alert, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { ActionButton } from "../components/ui/ActionButton";
import { FormTextInput } from "../components/ui/FormTextInput";
import { SelectableChip } from "../components/ui/SelectableChip";
import { THEME } from "../constants/theme";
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
        <Text style={styles.title}>Restaurant Setup</Text>
        <Text style={styles.subtitle}>Stored 100% offline in local SQLite</Text>

        <View style={styles.card}>
          <Text style={styles.label}>Restaurant / Stall Name</Text>
          <FormTextInput
            placeholder="e.g., Spice Corner Cafe"
            value={restaurantName}
            onChangeText={setRestaurantName}
          />

          <Text style={styles.label}>Merchant UPI ID (for Dynamic QR Codes)</Text>
          <FormTextInput
            placeholder="e.g., yourname@okicici or 9876543210@paytm"
            autoCapitalize="none"
            keyboardType="email-address"
            value={upiId}
            onChangeText={setUpiId}
          />
          <Text style={styles.hint}>Leave blank if you only accept cash; QR bills will use this UPI ID automatically.</Text>

          <Text style={styles.label}>Default GST Rate (%)</Text>
          <View style={styles.chipRow}>
            {GST_OPTIONS.map((rate) => (
              <SelectableChip
                key={rate}
                label={rate === 0 ? "No GST (0%)" : `${rate}%`}
                selected={gstRate === rate}
                onPress={() => setGstRate(rate)}
                surface="card"
                textStyle={styles.chipText}
              />
            ))}
          </View>

          <Text style={styles.label}>Number of Dining Tables (+ Parcel)</Text>
          <View style={styles.chipRow}>
            {TABLE_COUNTS.map((cnt) => (
              <SelectableChip
                key={cnt}
                label={`${cnt} Tables`}
                selected={parsedTables === cnt}
                onPress={() => setTableCountInput(String(cnt))}
                surface="card"
                textStyle={styles.chipText}
              />
            ))}
          </View>
          <FormTextInput
            style={{ marginTop: 10 }}
            placeholder="Custom table count (0–50, e.g. 15)"
            keyboardType="number-pad"
            maxLength={2}
            value={tableCountInput}
            onChangeText={handleTableTextChange}
          />
          <Text style={styles.hint}>Enter 0 for Parcel-only counter, or any number up to 50 tables.</Text>
        </View>

        <ActionButton
          label="Save & Start Billing"
          onPress={handleSave}
          style={styles.saveBtn}
          textStyle={styles.saveBtnText}
        />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: THEME.surface.screen, paddingHorizontal: 18 },
  title: { color: THEME.text.primary, fontSize: 22, fontWeight: "800" },
  subtitle: { color: THEME.text.accent, fontSize: 12, marginBottom: 16 },
  card: { backgroundColor: THEME.surface.card, padding: 18, borderRadius: 14, marginBottom: 16 },
  label: { color: THEME.text.secondary, fontSize: 13, fontWeight: "700", marginTop: 14, marginBottom: 6 },
  hint: { color: THEME.text.muted, fontSize: 11, marginTop: 4 },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 },
  chipText: { fontSize: 13 },
  saveBtn: { padding: 16, borderRadius: 12 },
  saveBtnText: { fontSize: 16 },
});
