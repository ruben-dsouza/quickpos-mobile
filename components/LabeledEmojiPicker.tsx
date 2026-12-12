import React from "react";
import { Platform, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Check } from "lucide-react-native";

const MIN_TOUCH_SIZE = Platform.OS === "android" ? 48 : 44;

export interface EmojiOption {
  emoji: string;
  label: string;
}

export const EMOJI_OPTIONS: readonly EmojiOption[] = [
  { emoji: "☕", label: "Hot drink" },
  { emoji: "🍔", label: "Burger" },
  { emoji: "🫓", label: "Flatbread" },
  { emoji: "🍜", label: "Noodles" },
  { emoji: "🍛", label: "Curry" },
  { emoji: "🍪", label: "Cookie" },
  { emoji: "🍲", label: "Stew" },
  { emoji: "🍹", label: "Cold drink" },
];

export interface LabeledEmojiPickerProps {
  value: string;
  onChange: (emoji: string) => void;
  options?: readonly EmojiOption[];
  accessibilityLabel?: string;
}

export function LabeledEmojiPicker({
  value,
  onChange,
  options = EMOJI_OPTIONS,
  accessibilityLabel = "Dish icon",
}: LabeledEmojiPickerProps) {
  return (
    <View
      style={styles.rowWrap}
      accessibilityRole="radiogroup"
      accessibilityLabel={accessibilityLabel}
    >
      {options.map((option) => {
        const selected = value === option.emoji;
        return (
          <TouchableOpacity
            key={option.emoji}
            style={[styles.emojiBtn, selected && styles.emojiBtnActive]}
            onPress={() => onChange(option.emoji)}
            activeOpacity={0.8}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            accessibilityLabel={option.label}
          >
            <Text
              style={styles.emojiText}
              importantForAccessibility="no"
              accessibilityElementsHidden={true}
            >
              {option.emoji}
            </Text>
            {selected && (
              <View
                style={styles.checkBadge}
                importantForAccessibility="no-hide-descendants"
                accessibilityElementsHidden={true}
              >
                <Check size={10} color="#052E16" strokeWidth={3.5} />
              </View>
            )}
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  rowWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  emojiBtn: {
    position: "relative",
    minWidth: MIN_TOUCH_SIZE,
    minHeight: MIN_TOUCH_SIZE,
    backgroundColor: "#0F172A",
    borderRadius: 10,
    borderWidth: 2,
    borderColor: "#334155",
    alignItems: "center",
    justifyContent: "center",
    padding: 6,
  },
  emojiBtnActive: {
    backgroundColor: "#064E3B",
    borderColor: "#F8FAFC",
  },
  emojiText: {
    fontSize: 22,
  },
  checkBadge: {
    position: "absolute",
    top: -4,
    right: -4,
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: "#052E16",
    alignItems: "center",
    justifyContent: "center",
  },
});
