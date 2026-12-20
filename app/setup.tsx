import React, { useCallback, useState } from "react";
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { AccessibleFormField } from "../components/AccessibleFormField";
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
  const [restaurantNameError, setRestaurantNameError] = useState("");
  const [tableCountError, setTableCountError] = useState("");

  useFocusEffect(
    useCallback(() => {
      const current = getSettings();
      setRestaurantName(current.restaurant_name);
      setUpiId(current.upi_id);
      setGstRate(current.gst_rate);
      setTableCountInput(String(current.table_count));
      setRestaurantNameError("");
      setTableCountError("");
    }, [])
  );

  const parsedTables = parseInt(tableCountInput, 10);

  const handleRestaurantNameChange = (text: string) => {
    setRestaurantName(text);
    if (restaurantNameError) setRestaurantNameError("");
  };

  const handleTableTextChange = (text: string) => {
    const digitsOnly = text.replace(/[^0-9]/g, "");
    setTableCountInput(digitsOnly);
    if (tableCountError) setTableCountError("");
  };

  const handleSelectTablePreset = (cnt: number) => {
    setTableCountInput(String(cnt));
    if (tableCountError) setTableCountError("");
  };

  const handleSave = () => {
    let hasError = false;

    if (!restaurantName.trim()) {
      setRestaurantNameError("Please enter your restaurant or cafe name.");
      hasError = true;
    } else {
      setRestaurantNameError("");
    }

    const trimmedTableCount = tableCountInput.trim();
    const count = Number(trimmedTableCount);
    if (trimmedTableCount === "") {
      setTableCountError("Please enter the number of tables (0 to 50).");
      hasError = true;
    } else if (!Number.isInteger(count) || count < 0 || count > 50) {
      setTableCountError("Table count must be between 0 and 50.");
      hasError = true;
    } else {
      setTableCountError("");
    }

    if (hasError) return;

    saveSettings({ restaurant_name: restaurantName, upi_id: upiId, gst_rate: gstRate, table_count: count });
    Alert.alert("Saved", `Restaurant profile updated (${count} tables + Parcel).`, [
      { text: "Go to Take Orders", onPress: () => router.replace("/") },
    ]);
  };

  return (
    <View style={[styles.container, { paddingTop: Math.max(insets.top, 24) + 12 }]}>
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>Restaurant Setup</Text>
        <Text style={styles.subtitle}>Stored 100% offline in local SQLite</Text>

        <View style={styles.card}>
          <AccessibleFormField
            label="Restaurant / Stall Name"
            placeholder="e.g., Spice Corner Cafe"
            hint="Displayed on the billing header and customer UPI payment notes."
            value={restaurantName}
            onChangeText={handleRestaurantNameChange}
            error={restaurantNameError}
            containerStyle={styles.firstField}
          />

          <AccessibleFormField
            label="Merchant UPI ID (for Dynamic QR Codes)"
            placeholder="e.g., yourname@okicici or 9876543210@paytm"
            hint="Leave blank if you only accept cash; QR bills will use this UPI ID automatically."
            autoCapitalize="none"
            keyboardType="email-address"
            value={upiId}
            onChangeText={setUpiId}
          />

          <Text style={styles.label}>Default GST Rate (%)</Text>
          <View style={styles.chipRow}>
            {GST_OPTIONS.map((rate) => (
              <TouchableOpacity
                key={rate}
                style={[styles.chip, gstRate === rate && styles.chipActive]}
                onPress={() => setGstRate(rate)}
              >
                <Text style={styles.chipText}>{rate === 0 ? "No GST (0%)" : `${rate}%`}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <AccessibleFormField
            label="Number of Dining Tables (+ Parcel)"
            placeholder="Custom table count (0–50, e.g. 15)"
            hint="Enter 0 for Parcel-only counter, or any number up to 50 tables."
            keyboardType="number-pad"
            maxLength={2}
            value={tableCountInput}
            onChangeText={handleTableTextChange}
            error={tableCountError}
            inputStyle={styles.tableCountInput}
            beforeInput={
              <View style={styles.chipRow}>
                {TABLE_COUNTS.map((cnt) => (
                  <TouchableOpacity
                    key={cnt}
                    style={[styles.chip, parsedTables === cnt && styles.chipActive]}
                    onPress={() => handleSelectTablePreset(cnt)}
                  >
                    <Text style={styles.chipText}>{cnt} Tables</Text>
                  </TouchableOpacity>
                ))}
              </View>
            }
          />
        </View>

        <TouchableOpacity style={styles.saveBtn} onPress={handleSave}>
          <Text style={styles.saveBtnText}>Save & Start Billing</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#0B1120", paddingHorizontal: 18 },
  title: { color: "#F8FAFC", fontSize: 22, fontWeight: "800" },
  subtitle: { color: "#10B981", fontSize: 12, marginBottom: 16 },
  card: { backgroundColor: "#1E293B", padding: 18, borderRadius: 14, marginBottom: 16 },
  firstField: { marginTop: 0 },
  label: { color: "#CBD5E1", fontSize: 13, fontWeight: "700", marginTop: 14, marginBottom: 6 },
  tableCountInput: { marginTop: 10 },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 },
  chip: { backgroundColor: "#0F172A", paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10 },
  chipActive: { backgroundColor: "#059669" },
  chipText: { color: "#F8FAFC", fontWeight: "700", fontSize: 13 },
  saveBtn: { backgroundColor: "#10B981", padding: 16, borderRadius: 12, alignItems: "center" },
  saveBtnText: { color: "#052E16", fontWeight: "800", fontSize: 16 },
});
