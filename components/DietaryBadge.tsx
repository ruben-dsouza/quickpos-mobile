import React from "react";
import { StyleProp, StyleSheet, Text, View, ViewStyle } from "react-native";
import { Circle, Triangle } from "lucide-react-native";

export interface DietaryBadgeProps {
  isVeg: boolean;
  style?: StyleProp<ViewStyle>;
}

export function DietaryBadge({ isVeg, style }: DietaryBadgeProps) {
  const label = isVeg ? "Veg" : "Non-Veg";

  return (
    <View style={[styles.badge, isVeg ? styles.vegBadge : styles.nonVegBadge, style]}>
      <View
        style={styles.shapeWrapper}
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden={true}
      >
        {isVeg ? (
          <Circle size={9} color="#34D399" fill="#34D399" strokeWidth={2} />
        ) : (
          <Triangle size={9} color="#F87171" fill="#F87171" strokeWidth={2} />
        )}
      </View>
      <Text style={[styles.text, isVeg ? styles.vegText : styles.nonVegText]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
  },
  vegBadge: {
    backgroundColor: "#064E3B",
    borderColor: "#34D399",
  },
  nonVegBadge: {
    backgroundColor: "#450A0A",
    borderColor: "#F87171",
  },
  shapeWrapper: {
    marginRight: 4,
  },
  text: {
    fontSize: 11,
    fontWeight: "700",
  },
  vegText: {
    color: "#ECFDF5",
  },
  nonVegText: {
    color: "#FEF2F2",
  },
});
