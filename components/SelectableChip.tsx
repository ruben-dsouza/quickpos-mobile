import React from "react";
import { Platform, StyleProp, StyleSheet, Text, TouchableOpacity, View, ViewStyle } from "react-native";
import { Check } from "lucide-react-native";

const MIN_TOUCH_HEIGHT = Platform.OS === "android" ? 48 : 44;

export interface SelectableChipProps {
  label: string;
  selected: boolean;
  onPress: () => void;
  accessibilityLabel?: string;
  variant?: "surface" | "card";
  style?: StyleProp<ViewStyle>;
}

export function SelectableChip({
  label,
  selected,
  onPress,
  accessibilityLabel,
  variant = "surface",
  style,
}: SelectableChipProps) {
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.8}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={accessibilityLabel ?? label}
      style={[
        styles.chip,
        variant === "card" ? styles.chipCard : styles.chipSurface,
        selected && styles.chipSelected,
        style,
      ]}
    >
      {selected && (
        <View
          style={styles.iconWrapper}
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden={true}
        >
          <Check size={14} color="#F8FAFC" strokeWidth={3} />
        </View>
      )}
      <Text style={[styles.label, selected && styles.labelSelected]} numberOfLines={1}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    minHeight: MIN_TOUCH_HEIGHT,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: "#334155",
  },
  chipSurface: {
    backgroundColor: "#0F172A",
  },
  chipCard: {
    backgroundColor: "#1E293B",
  },
  chipSelected: {
    backgroundColor: "#059669",
    borderColor: "#F8FAFC",
  },
  iconWrapper: {
    marginRight: 5,
  },
  label: {
    color: "#E2E8F0",
    fontWeight: "700",
    fontSize: 13,
  },
  labelSelected: {
    color: "#F8FAFC",
  },
});
