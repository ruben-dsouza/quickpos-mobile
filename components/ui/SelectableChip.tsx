import React from "react";
import { TouchableOpacity, TouchableOpacityProps } from "react-native";

export interface SelectableChipProps
  extends Omit<
    TouchableOpacityProps,
    "accessibilityRole" | "accessibilityLabel" | "accessibilityState"
  > {
  /** Whether this chip is currently selected. Exposed to assistive technology. */
  selected: boolean;
  /** Spoken label announced by TalkBack and VoiceOver. Required for WCAG 4.1.2. */
  accessibilityLabel: string;
  /** Optional hint describing what selecting the chip does. */
  accessibilityHint?: string;
}

export function SelectableChip({
  selected,
  accessibilityLabel,
  accessibilityHint,
  accessible = true,
  disabled = false,
  children,
  ...rest
}: SelectableChipProps) {
  return (
    <TouchableOpacity
      accessible={accessible}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{
        selected,
        disabled: Boolean(disabled),
      }}
      disabled={disabled}
      {...rest}
    >
      {children}
    </TouchableOpacity>
  );
}
