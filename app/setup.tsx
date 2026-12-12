import React, { useCallback, useState } from "react";
import { Alert, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { AdminGate } from "../components/AdminGate";
import { useAdminSession } from "../lib/AdminSessionContext";
import { AdminAuthorizationError } from "../lib/adminSession";
import { getSettings, saveSettings } from "../lib/db";
import { isValidPinFormat } from "../lib/pinAuth";

const GST_OPTIONS = [0, 5, 12, 18];
const TABLE_COUNTS = [4, 6, 8, 10, 12];

export default function SetupScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const {
    sessionToken,
    enrollPinAndUnlock,
    changePin,
    touchSession,
    lockSession,
  } = useAdminSession();

  const [isConfigured, setIsConfigured] = useState<boolean>(() => getSettings().is_configured === 1);
  const [restaurantName, setRestaurantName] = useState("QuickPOS");
  const [upiId, setUpiId] = useState("");
  const [gstRate, setGstRate] = useState(5);
  const [tableCountInput, setTableCountInput] = useState("6");

  // Initial setup PIN enrollment fields (is_configured === 0)
  const [initialPin, setInitialPin] = useState("");
  const [confirmInitialPin, setConfirmInitialPin] = useState("");
  const [saving, setSaving] = useState(false);

  // PIN change fields (is_configured === 1)
  const [currentPin, setCurrentPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [confirmNewPin, setConfirmNewPin] = useState("");
  const [changingPin, setChangingPin] = useState(false);

  useFocusEffect(
    useCallback(() => {
      const current = getSettings();
      setIsConfigured(current.is_configured === 1);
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

  const handleSave = async () => {
    if (saving) return;
    if (!restaurantName.trim()) {
      Alert.alert("Missing Name", "Please enter your restaurant or cafe name.");
      return;
    }

    const count = Number.isNaN(parsedTables) ? 0 : Math.min(Math.max(parsedTables, 0), 50);

    if (!isConfigured) {
      if (!isValidPinFormat(initialPin)) {
        Alert.alert("Invalid Owner PIN", "Please create a 4-to-6-digit numeric Owner PIN.");
        return;
      }
      if (initialPin !== confirmInitialPin) {
        Alert.alert("PIN Mismatch", "Owner PIN and Confirm PIN must match.");
        return;
      }
      setSaving(true);
      try {
        const token = await enrollPinAndUnlock(initialPin);
        saveSettings(
          { restaurant_name: restaurantName, upi_id: upiId, gst_rate: gstRate, table_count: count },
          token
        );
        setIsConfigured(true);
        setInitialPin("");
        setConfirmInitialPin("");
        Alert.alert("Setup Complete", `Restaurant profile saved (${count} tables + Parcel) and Owner PIN enabled.`, [
          { text: "Go to Take Orders", onPress: () => router.replace("/") },
        ]);
      } catch (err: any) {
        Alert.alert("Setup Error", err?.message ?? "Could not save restaurant settings.");
      } finally {
        setSaving(false);
      }
      return;
    }

    setSaving(true);
    try {
      touchSession();
      saveSettings(
        { restaurant_name: restaurantName, upi_id: upiId, gst_rate: gstRate, table_count: count },
        sessionToken
      );
      Alert.alert("Saved", `Restaurant profile updated (${count} tables + Parcel).`, [
        { text: "Go to Take Orders", onPress: () => router.replace("/") },
      ]);
    } catch (err: any) {
      if (err instanceof AdminAuthorizationError) {
        lockSession();
        Alert.alert("Session Expired", "Please enter your Owner PIN again to save settings.");
      } else {
        Alert.alert("Save Error", err?.message ?? "Could not save restaurant settings.");
      }
    } finally {
      setSaving(false);
    }
  };

  const handleChangePin = async () => {
    if (changingPin) return;
    if (!isValidPinFormat(currentPin)) {
      Alert.alert("Invalid Current PIN", "Please enter your current 4-to-6-digit Owner PIN.");
      return;
    }
    if (!isValidPinFormat(newPin)) {
      Alert.alert("Invalid New PIN", "New Owner PIN must be 4 to 6 numeric digits.");
      return;
    }
    if (newPin !== confirmNewPin) {
      Alert.alert("PIN Mismatch", "New PIN and Confirm New PIN must match.");
      return;
    }

    setChangingPin(true);
    try {
      const result = await changePin(currentPin, newPin);
      if (!result.ok) {
        Alert.alert("PIN Change Failed", result.error ?? "Current PIN verification failed.");
        return;
      }
      setCurrentPin("");
      setNewPin("");
      setConfirmNewPin("");
      Alert.alert("Owner PIN Updated", "Your new Owner PIN has been saved securely.");
    } catch (err: any) {
      Alert.alert("Error", err?.message ?? "Could not update Owner PIN.");
    } finally {
      setChangingPin(false);
    }
  };

  const formContent = (
    <View style={[styles.container, { paddingTop: isConfigured ? 16 : Math.max(insets.top, 24) + 12 }]}>
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
        <Text style={styles.title}>Restaurant Setup</Text>
        <Text style={styles.subtitle}>Stored 100% offline in local SQLite • PIN secured in device keystore</Text>

        <View style={styles.card}>
          <Text style={styles.label}>Restaurant / Stall Name</Text>
          <TextInput
            style={styles.input}
            placeholder="e.g., Spice Corner Cafe"
            placeholderTextColor="#64748B"
            value={restaurantName}
            onChangeText={setRestaurantName}
          />

          <Text style={styles.label}>Merchant UPI ID (for Dynamic QR Codes)</Text>
          <TextInput
            style={styles.input}
            placeholder="e.g., yourname@okicici or 9876543210@paytm"
            placeholderTextColor="#64748B"
            autoCapitalize="none"
            keyboardType="email-address"
            value={upiId}
            onChangeText={setUpiId}
          />
          <Text style={styles.hint}>Leave blank if you only accept cash; QR bills will use this UPI ID automatically.</Text>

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

          <Text style={styles.label}>Number of Dining Tables (+ Parcel)</Text>
          <View style={styles.chipRow}>
            {TABLE_COUNTS.map((cnt) => (
              <TouchableOpacity
                key={cnt}
                style={[styles.chip, parsedTables === cnt && styles.chipActive]}
                onPress={() => setTableCountInput(String(cnt))}
              >
                <Text style={styles.chipText}>{cnt} Tables</Text>
              </TouchableOpacity>
            ))}
          </View>
          <TextInput
            style={[styles.input, { marginTop: 10 }]}
            placeholder="Custom table count (0–50, e.g. 15)"
            placeholderTextColor="#64748B"
            keyboardType="number-pad"
            maxLength={2}
            value={tableCountInput}
            onChangeText={handleTableTextChange}
          />
          <Text style={styles.hint}>Enter 0 for Parcel-only counter, or any number up to 50 tables.</Text>
        </View>

        {!isConfigured ? (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Owner Security PIN</Text>
            <Text style={styles.hint}>
              Required to protect UPI settings and sales exports. Daily cashier billing stays unlocked.
            </Text>

            <Text style={styles.label}>Create Owner PIN (4–6 digits)</Text>
            <TextInput
              style={styles.pinInput}
              placeholder="Enter 4–6 digit PIN"
              placeholderTextColor="#64748B"
              keyboardType="number-pad"
              secureTextEntry
              maxLength={6}
              value={initialPin}
              onChangeText={(text) => setInitialPin(text.replace(/[^0-9]/g, ""))}
            />

            <Text style={styles.label}>Confirm Owner PIN</Text>
            <TextInput
              style={styles.pinInput}
              placeholder="Re-enter Owner PIN"
              placeholderTextColor="#64748B"
              keyboardType="number-pad"
              secureTextEntry
              maxLength={6}
              value={confirmInitialPin}
              onChangeText={(text) => setConfirmInitialPin(text.replace(/[^0-9]/g, ""))}
            />
          </View>
        ) : null}

        <TouchableOpacity style={[styles.saveBtn, saving && styles.disabledBtn]} onPress={handleSave} disabled={saving}>
          <Text style={styles.saveBtnText}>
            {saving ? "Saving..." : isConfigured ? "Save Settings" : "Save & Start Billing"}
          </Text>
        </TouchableOpacity>

        {isConfigured ? (
          <View style={[styles.card, { marginTop: 20 }]}>
            <Text style={styles.sectionTitle}>Change Owner PIN</Text>
            <Text style={styles.hint}>Verify your current Owner PIN before setting a new 4-to-6-digit PIN.</Text>

            <Text style={styles.label}>Current Owner PIN</Text>
            <TextInput
              style={styles.pinInput}
              placeholder="Enter current PIN"
              placeholderTextColor="#64748B"
              keyboardType="number-pad"
              secureTextEntry
              maxLength={6}
              value={currentPin}
              onChangeText={(text) => setCurrentPin(text.replace(/[^0-9]/g, ""))}
            />

            <Text style={styles.label}>New Owner PIN (4–6 digits)</Text>
            <TextInput
              style={styles.pinInput}
              placeholder="Enter new 4–6 digit PIN"
              placeholderTextColor="#64748B"
              keyboardType="number-pad"
              secureTextEntry
              maxLength={6}
              value={newPin}
              onChangeText={(text) => setNewPin(text.replace(/[^0-9]/g, ""))}
            />

            <Text style={styles.label}>Confirm New Owner PIN</Text>
            <TextInput
              style={styles.pinInput}
              placeholder="Re-enter new PIN"
              placeholderTextColor="#64748B"
              keyboardType="number-pad"
              secureTextEntry
              maxLength={6}
              value={confirmNewPin}
              onChangeText={(text) => setConfirmNewPin(text.replace(/[^0-9]/g, ""))}
            />

            <TouchableOpacity
              style={[styles.changePinBtn, changingPin && styles.disabledBtn]}
              onPress={handleChangePin}
              disabled={changingPin}
            >
              <Text style={styles.changePinBtnText}>{changingPin ? "Updating PIN..." : "Update Owner PIN"}</Text>
            </TouchableOpacity>
          </View>
        ) : null}
      </ScrollView>
    </View>
  );

  if (isConfigured) {
    return (
      <AdminGate
        title="Setup Locked"
        subtitle="Enter the Owner PIN to update restaurant settings, UPI ID, or security PIN."
      >
        {formContent}
      </AdminGate>
    );
  }

  return formContent;
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#0B1120", paddingHorizontal: 18 },
  title: { color: "#F8FAFC", fontSize: 22, fontWeight: "800" },
  subtitle: { color: "#10B981", fontSize: 12, marginBottom: 16 },
  sectionTitle: { color: "#F8FAFC", fontSize: 16, fontWeight: "800" },
  card: { backgroundColor: "#1E293B", padding: 18, borderRadius: 14, marginBottom: 16 },
  label: { color: "#CBD5E1", fontSize: 13, fontWeight: "700", marginTop: 14, marginBottom: 6 },
  hint: { color: "#94A3B8", fontSize: 11, marginTop: 4 },
  input: { backgroundColor: "#0F172A", color: "#F8FAFC", borderRadius: 10, padding: 12, fontSize: 15 },
  pinInput: { backgroundColor: "#0F172A", color: "#F8FAFC", borderRadius: 10, padding: 12, fontSize: 16, letterSpacing: 4 },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 },
  chip: { backgroundColor: "#0F172A", paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10 },
  chipActive: { backgroundColor: "#059669" },
  chipText: { color: "#F8FAFC", fontWeight: "700", fontSize: 13 },
  saveBtn: { backgroundColor: "#10B981", padding: 16, borderRadius: 12, alignItems: "center" },
  saveBtnText: { color: "#052E16", fontWeight: "800", fontSize: 16 },
  changePinBtn: { backgroundColor: "#334155", padding: 14, borderRadius: 10, alignItems: "center", marginTop: 16 },
  changePinBtnText: { color: "#F8FAFC", fontWeight: "700", fontSize: 14 },
  disabledBtn: { opacity: 0.5 },
});
