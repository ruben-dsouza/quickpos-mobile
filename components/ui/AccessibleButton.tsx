import React from "react";
import {
  AccessibilityState,
  TouchableOpacity,
  TouchableOpacityProps,
} from "react-native";

export interface AccessibleButtonProps
  extends Omit<
    TouchableOpacityProps,
    "accessibilityRole" | "accessibilityLabel" | "accessibilityState"
  > {
  /** Spoken label announced by TalkBack and VoiceOver. Required for WCAG 4.1.2. */
  accessibilityLabel: string;
  /** Optional hint describing the action result. */
  accessibilityHint?: string;
  /** Additional accessibility state merged with the disabled state. */
  accessibilityState?: Omit<AccessibilityState, "disabled">;
}

export function AccessibleButton({
  accessibilityLabel,
  accessibilityHint,
  accessibilityState,
  accessible = true,
  disabled = false,
  children,
  ...rest
}: AccessibleButtonProps) {
  return (
    <TouchableOpacity
      accessible={accessible}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{
        ...accessibilityState,
        disabled: Boolean(disabled),
      }}
      disabled={disabled}
      {...rest}
    >
      {children}
    </TouchableOpacity>
  );
}
