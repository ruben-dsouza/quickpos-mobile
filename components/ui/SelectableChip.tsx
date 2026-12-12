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

export type SelectableChipSurface = "screen" | "card";

export interface SelectableChipProps {
  label: string;
  selected: boolean;
  onPress: () => void;
  surface?: SelectableChipSurface;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  accessibilityLabel?: string;
}

export function SelectableChip({
  label,
  selected,
  onPress,
  surface = "card",
  style,
  textStyle,
  accessibilityLabel,
}: SelectableChipProps) {
  const palette = selected
    ? THEME.chip.selected
    : surface === "screen"
      ? THEME.chip.unselectedOnScreen
      : THEME.chip.unselectedOnCard;

  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.base, style, { backgroundColor: palette.background }]}
    >
      <Text
        style={[
          styles.label,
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
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
  },
  label: {
    fontWeight: "700",
    fontSize: 14,
  },
});
