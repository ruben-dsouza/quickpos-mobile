import React, { useId } from "react";
import {
  StyleProp,
  Text,
  TextInput,
  TextInputProps,
  TextStyle,
  View,
  ViewStyle,
} from "react-native";

export interface LabeledTextInputProps
  extends Omit<TextInputProps, "accessibilityLabel" | "accessibilityLabelledBy"> {
  /** Visible label rendered above the input and exposed to assistive technology. */
  label: string;
  /** Optional override for the spoken accessibility label; defaults to `label`. */
  accessibilityLabel?: string;
  /** Optional visible hint rendered below the input and used as default accessibilityHint. */
  hint?: string;
  /** Optional explicit nativeID for the label element. */
  inputId?: string;
  /** Style for the wrapping container view. */
  containerStyle?: StyleProp<ViewStyle>;
  /** Style for the visible label Text. */
  labelStyle?: StyleProp<TextStyle>;
  /** Style for the optional visible hint Text. */
  hintStyle?: StyleProp<TextStyle>;
}

export function LabeledTextInput({
  label,
  accessibilityLabel,
  accessibilityHint,
  hint,
  inputId,
  containerStyle,
  labelStyle,
  hintStyle,
  ...rest
}: LabeledTextInputProps) {
  const generatedId = useId();
  const labelNativeId = inputId ?? `labeled-input-${generatedId}`;
  const resolvedAccessibilityLabel = accessibilityLabel ?? label;
  const resolvedAccessibilityHint = accessibilityHint ?? hint;

  return (
    <View style={containerStyle}>
      <Text nativeID={labelNativeId} style={labelStyle}>
        {label}
      </Text>
      <TextInput
        accessibilityLabel={resolvedAccessibilityLabel}
        accessibilityLabelledBy={labelNativeId}
        accessibilityHint={resolvedAccessibilityHint}
        {...rest}
      />
      {hint ? <Text style={hintStyle}>{hint}</Text> : null}
    </View>
  );
}
