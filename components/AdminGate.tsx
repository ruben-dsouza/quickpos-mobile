import React, { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Lock, ShieldCheck } from "lucide-react-native";
import { useAdminSession } from "../lib/AdminSessionContext";
import { getPinRateLimitStatus, isValidPinFormat } from "../lib/pinAuth";

interface AdminGateProps {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}

export function AdminGate({ title, subtitle, children }: AdminGateProps) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const {
    isAuthenticated,
    hasPin,
    unlockWithPin,
    enrollPinAndUnlock,
    lockSession,
  } = useAdminSession();

  const [pin, setPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [lockedUntil, setLockedUntil] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(0);

  useEffect(() => {
    if (isAuthenticated) {
      setPin("");
      setConfirmPin("");
      setErrorMsg(null);
      setLockedUntil(0);
      setSecondsLeft(0);
      return;
    }
    let mounted = true;
    void getPinRateLimitStatus().then((status) => {
      if (!mounted) return;
      if (status.isLockedOut) {
        setLockedUntil(status.lockedUntil);
        setSecondsLeft(Math.ceil(status.retryAfterMs / 1000));
      }
    });
    return () => {
      mounted = false;
    };
  }, [isAuthenticated]);

  useEffect(() => {
    if (lockedUntil <= Date.now()) {
      setSecondsLeft(0);
      return;
    }
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((lockedUntil - Date.now()) / 1000));
      setSecondsLeft(remaining);
      if (remaining === 0) {
        setLockedUntil(0);
      }
    };
    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [lockedUntil]);

  if (hasPin === null) {
    return (
      <View style={[styles.container, styles.center, { paddingTop: Math.max(insets.top, 28) + 12 }]}>
        <ActivityIndicator size="large" color="#10B981" />
        <Text style={styles.loadingText}>Checking owner security...</Text>
      </View>
    );
  }

  // Legacy upgrade path: configured store (is_configured === 1) without a PIN hash yet
  if (!hasPin) {
    const handleLegacyEnroll = async () => {
      if (!isValidPinFormat(pin)) {
        setErrorMsg("Owner PIN must be 4 to 6 numeric digits.");
        return;
      }
      if (pin !== confirmPin) {
        setErrorMsg("PINs do not match. Please re-enter.");
        return;
      }
      setSubmitting(true);
      setErrorMsg(null);
      try {
        await enrollPinAndUnlock(pin);
        setPin("");
        setConfirmPin("");
      } catch (err: any) {
        setErrorMsg(err?.message ?? "Failed to save Owner PIN.");
      } finally {
        setSubmitting(false);
      }
    };

    return (
      <View style={[styles.container, { paddingTop: Math.max(insets.top, 28) + 12 }]}>
        <View style={styles.card}>
          <View style={styles.iconBadge}>
            <ShieldCheck color="#10B981" size={28} />
          </View>
          <Text style={styles.title}>Set Up Owner PIN</Text>
          <Text style={styles.subtitle}>
            Protect your UPI ID, store settings, and sales exports with a 4-to-6-digit Owner PIN. Cashier billing stays unlocked.
          </Text>

          <Text style={styles.label}>Create Owner PIN (4–6 digits)</Text>
          <TextInput
            style={styles.input}
            placeholder="Enter 4–6 digit PIN"
            placeholderTextColor="#64748B"
            keyboardType="number-pad"
            secureTextEntry
            maxLength={6}
            value={pin}
            onChangeText={(text) => {
              setPin(text.replace(/[^0-9]/g, ""));
              setErrorMsg(null);
            }}
          />

          <Text style={styles.label}>Confirm Owner PIN</Text>
          <TextInput
            style={styles.input}
            placeholder="Re-enter Owner PIN"
            placeholderTextColor="#64748B"
            keyboardType="number-pad"
            secureTextEntry
            maxLength={6}
            value={confirmPin}
            onChangeText={(text) => {
              setConfirmPin(text.replace(/[^0-9]/g, ""));
              setErrorMsg(null);
            }}
          />

          {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

          <TouchableOpacity
            style={[styles.primaryBtn, submitting && styles.disabledBtn]}
            onPress={handleLegacyEnroll}
            disabled={submitting}
          >
            <Text style={styles.primaryBtnText}>{submitting ? "Saving PIN..." : "Set Owner PIN & Unlock"}</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.secondaryBtn} onPress={() => router.replace("/")}>
            <Text style={styles.secondaryBtnText}>Back to Take Orders</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  if (!isAuthenticated) {
    const isCoolingDown = secondsLeft > 0;

    const handleUnlock = async () => {
      if (isCoolingDown || submitting) return;
      setSubmitting(true);
      setErrorMsg(null);
      try {
        const result = await unlockWithPin(pin);
        if (!result.ok) {
          setPin("");
          setErrorMsg(result.error ?? "Incorrect PIN.");
          if (result.lockedUntil && result.lockedUntil > Date.now()) {
            setLockedUntil(result.lockedUntil);
            setSecondsLeft(Math.ceil((result.lockedUntil - Date.now()) / 1000));
          }
        }
      } finally {
        setSubmitting(false);
      }
    };

    return (
      <View style={[styles.container, { paddingTop: Math.max(insets.top, 28) + 12 }]}>
        <View style={styles.card}>
          <View style={styles.iconBadge}>
            <Lock color="#10B981" size={28} />
          </View>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.subtitle}>{subtitle}</Text>

          <Text style={styles.label}>Owner PIN</Text>
          <TextInput
            style={styles.input}
            placeholder="Enter 4–6 digit PIN"
            placeholderTextColor="#64748B"
            keyboardType="number-pad"
            secureTextEntry
            maxLength={6}
            editable={!isCoolingDown && !submitting}
            value={pin}
            onChangeText={(text) => {
              setPin(text.replace(/[^0-9]/g, ""));
              setErrorMsg(null);
            }}
            onSubmitEditing={handleUnlock}
          />

          {isCoolingDown ? (
            <Text style={styles.errorText}>Too many failed attempts. Try again in {secondsLeft}s.</Text>
          ) : errorMsg ? (
            <Text style={styles.errorText}>{errorMsg}</Text>
          ) : null}

          <TouchableOpacity
            style={[styles.primaryBtn, (isCoolingDown || submitting || pin.length < 4) && styles.disabledBtn]}
            onPress={handleUnlock}
            disabled={isCoolingDown || submitting || pin.length < 4}
          >
            <Text style={styles.primaryBtnText}>
              {submitting ? "Verifying..." : isCoolingDown ? `Locked (${secondsLeft}s)` : "Unlock Admin Session"}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.secondaryBtn} onPress={() => router.replace("/")}>
            <Text style={styles.secondaryBtnText}>Back to Take Orders</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: "#0B1120" }}>
      <View style={[styles.sessionBar, { paddingTop: Math.max(insets.top, 24) + 8 }]}>
        <View style={styles.sessionBadge}>
          <ShieldCheck color="#10B981" size={16} />
          <Text style={styles.sessionText}>Owner Session Active (Auto-locks on idle/background)</Text>
        </View>
        <TouchableOpacity style={styles.lockNowBtn} onPress={lockSession}>
          <Text style={styles.lockNowText}>Lock</Text>
        </TouchableOpacity>
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#0B1120", paddingHorizontal: 18, justifyContent: "center" },
  center: { alignItems: "center" },
  loadingText: { color: "#94A3B8", fontSize: 14, marginTop: 12 },
  card: { backgroundColor: "#1E293B", padding: 22, borderRadius: 16 },
  iconBadge: {
    width: 52,
    height: 52,
    borderRadius: 14,
    backgroundColor: "#0F172A",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
  },
  title: { color: "#F8FAFC", fontSize: 22, fontWeight: "800" },
  subtitle: { color: "#94A3B8", fontSize: 13, marginTop: 6, lineHeight: 19 },
  label: { color: "#CBD5E1", fontSize: 13, fontWeight: "700", marginTop: 16, marginBottom: 6 },
  input: {
    backgroundColor: "#0F172A",
    color: "#F8FAFC",
    borderRadius: 10,
    padding: 14,
    fontSize: 18,
    letterSpacing: 4,
  },
  errorText: { color: "#F87171", fontSize: 13, fontWeight: "600", marginTop: 10 },
  primaryBtn: {
    backgroundColor: "#10B981",
    padding: 15,
    borderRadius: 12,
    alignItems: "center",
    marginTop: 18,
  },
  disabledBtn: { opacity: 0.5 },
  primaryBtnText: { color: "#052E16", fontWeight: "800", fontSize: 15 },
  secondaryBtn: {
    backgroundColor: "#334155",
    padding: 13,
    borderRadius: 12,
    alignItems: "center",
    marginTop: 10,
  },
  secondaryBtnText: { color: "#F8FAFC", fontWeight: "700", fontSize: 14 },
  sessionBar: {
    backgroundColor: "#0F172A",
    borderBottomWidth: 1,
    borderBottomColor: "#1E293B",
    paddingHorizontal: 16,
    paddingBottom: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  sessionBadge: { flexDirection: "row", alignItems: "center", gap: 6, flex: 1 },
  sessionText: { color: "#94A3B8", fontSize: 11, fontWeight: "600", flexShrink: 1 },
  lockNowBtn: {
    backgroundColor: "#1E293B",
    borderWidth: 1,
    borderColor: "#334155",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  lockNowText: { color: "#F8FAFC", fontSize: 12, fontWeight: "700" },
});
