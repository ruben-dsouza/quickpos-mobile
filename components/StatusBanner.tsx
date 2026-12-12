import React from "react";
import { Platform, StyleProp, StyleSheet, Text, View, ViewStyle } from "react-native";
import { StatusState } from "../hooks/useStatusAnnouncer";

interface StatusBannerProps {
  status: StatusState;
  style?: StyleProp<ViewStyle>;
}

export function StatusBanner({ status, style }: StatusBannerProps) {
  const isVisible = status.visible && status.message.length > 0;
  const isAssertive = status.priority === "assertive";

  return (
    <View
      accessible
      importantForAccessibility="yes"
      accessibilityLiveRegion={Platform.OS === "android" ? status.priority : "none"}
      accessibilityRole={isAssertive ? "alert" : "text"}
      pointerEvents={isVisible ? "auto" : "none"}
      style={[
        isVisible ? styles.banner : styles.srOnly,
        isVisible && (isAssertive ? styles.assertiveBanner : styles.politeBanner),
        isVisible ? style : undefined,
      ]}
    >
      <Text
        style={[
          isVisible ? styles.bannerText : styles.srOnlyText,
          isVisible && (isAssertive ? styles.assertiveText : styles.politeText),
        ]}
      >
        {status.message}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 12,
  },
  politeBanner: {
    backgroundColor: "#064E3B",
    borderColor: "#10B981",
  },
  assertiveBanner: {
    backgroundColor: "#7F1D1D",
    borderColor: "#F87171",
  },
  bannerText: {
    fontSize: 14,
    fontWeight: "600",
    lineHeight: 20,
  },
  politeText: {
    color: "#ECFDF5",
  },
  assertiveText: {
    color: "#FEF2F2",
  },
  srOnly: {
    position: "absolute",
    width: 1,
    height: 1,
    overflow: "hidden",
    opacity: 0,
  },
  srOnlyText: {
    fontSize: 1,
  },
});
