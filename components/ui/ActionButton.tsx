import React from "react";
import {
  StyleProp,
  StyleSheet,
  Text,
  TextStyle,
  TouchableOpacity,
  ViewStyle,
} from "react-native";
import { THEME } from "../../constants/theme";

export type ActionButtonVariant = "primary" | "secondary" | "danger";

export interface ActionButtonProps {
  label: string;
  onPress: () => void;
  variant?: ActionButtonVariant;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  accessibilityLabel?: string;
  disabled?: boolean;
}

export function ActionButton({
  label,
  onPress,
  variant = "primary",
  style,
  textStyle,
  accessibilityLabel,
  disabled = false,
}: ActionButtonProps) {
  const palette = THEME.action[variant];

  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.base,
        style,
        { backgroundColor: palette.background },
        disabled && styles.disabled,
      ]}
    >
      <Text
        style={[
          styles.label,
          variant === "primary" ? styles.primaryLabel : styles.secondaryLabel,
          textStyle,
          { color: palette.foreground },
        ]}
      >
        {label}
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  base: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  label: {
    fontSize: 15,
  },
  primaryLabel: {
    fontWeight: "800",
  },
  secondaryLabel: {
    fontWeight: "700",
  },
  disabled: {
    opacity: 0.6,
  },
});
