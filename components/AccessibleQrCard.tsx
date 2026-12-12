import React from "react";
import { StyleSheet, Text, View } from "react-native";
import QRCode from "react-native-qrcode-svg";
import { buildUpiUri } from "../lib/upi";

export interface AccessibleQrCardProps {
  upiId: string;
  payeeName: string;
  amount: number;
  tableLabel: string;
  billNote: string;
  size?: number;
}

export function AccessibleQrCard({
  upiId,
  payeeName,
  amount,
  tableLabel,
  billNote,
  size = 180,
}: AccessibleQrCardProps) {
  const formattedAmount = amount.toFixed(2);
  const upiUri = buildUpiUri({
    upiId,
    payeeName,
    amount,
    billNote,
  });

  const qrAccessibilityLabel = `UPI payment QR code for ${payeeName}, UPI ID ${upiId}, ${tableLabel}, total ₹${formattedAmount}`;

  return (
    <View style={styles.container}>
      <View
        style={styles.qrWrapper}
        accessible={true}
        accessibilityRole="image"
        accessibilityLabel={qrAccessibilityLabel}
      >
        <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden={true}>
          <QRCode value={upiUri} size={size} />
        </View>
      </View>

      <View style={styles.detailsBox}>
        <Text style={styles.payeeName} selectable={true}>
          {payeeName}
        </Text>
        <Text style={styles.upiId} selectable={true}>
          UPI ID: {upiId}
        </Text>
        <Text style={styles.amount} selectable={true}>
          Amount: ₹{formattedAmount}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    width: "100%",
    marginVertical: 8,
  },
  qrWrapper: {
    backgroundColor: "#FFFFFF",
    padding: 14,
    borderRadius: 12,
    marginBottom: 12,
  },
  detailsBox: {
    width: "100%",
    backgroundColor: "#0F172A",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#334155",
    paddingHorizontal: 14,
    paddingVertical: 10,
    alignItems: "center",
    gap: 2,
  },
  payeeName: {
    color: "#F8FAFC",
    fontSize: 14,
    fontWeight: "700",
    textAlign: "center",
  },
  upiId: {
    color: "#CBD5E1",
    fontSize: 13,
    fontWeight: "600",
    textAlign: "center",
  },
  amount: {
    color: "#34D399",
    fontSize: 15,
    fontWeight: "800",
    marginTop: 2,
    textAlign: "center",
  },
});
