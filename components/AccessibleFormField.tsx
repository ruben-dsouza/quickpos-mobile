import React, { useId } from "react";
import {
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  TextStyle,
  View,
  ViewStyle,
} from "react-native";

export interface AccessibleFormFieldProps extends TextInputProps {
  label: string;
  hint?: string;
  error?: string;
  beforeInput?: React.ReactNode;
  containerStyle?: StyleProp<ViewStyle>;
  labelStyle?: StyleProp<TextStyle>;
  inputStyle?: StyleProp<TextStyle>;
}

export function AccessibleFormField({
  label,
  hint,
  error,
  beforeInput,
  containerStyle,
  labelStyle,
  inputStyle,
  style,
  accessibilityLabel,
  accessibilityHint,
  placeholderTextColor = "#64748B",
  ...inputProps
}: AccessibleFormFieldProps) {
  const fieldId = useId();
  const labelId = `${fieldId}-label`;
  const hasError = Boolean(error);

  return (
    <View style={[styles.container, containerStyle]}>
      <Text nativeID={labelId} style={[styles.label, labelStyle]}>
        {label}
      </Text>
      {beforeInput}
      <TextInput
        {...inputProps}
        style={[
          styles.input,
          hasError && styles.inputError,
          inputStyle,
          style,
        ]}
        placeholderTextColor={placeholderTextColor}
        aria-labelledby={labelId}
        accessibilityLabel={accessibilityLabel ?? label}
        accessibilityHint={accessibilityHint ?? hint}
      />
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
      {hasError ? (
        <Text
          style={styles.errorText}
          accessibilityLiveRegion="polite"
          accessibilityRole="alert"
        >
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginTop: 12,
  },
  label: {
    color: "#CBD5E1",
    fontSize: 13,
    fontWeight: "700",
    marginBottom: 6,
  },
  input: {
    backgroundColor: "#0F172A",
    color: "#F8FAFC",
    borderRadius: 10,
    padding: 12,
    fontSize: 15,
    borderWidth: 1,
    borderColor: "transparent",
  },
  inputError: {
    borderColor: "#EF4444",
  },
  hint: {
    color: "#94A3B8",
    fontSize: 11,
    marginTop: 4,
  },
  errorText: {
    color: "#FCA5A5",
    fontSize: 12,
    fontWeight: "600",
    marginTop: 6,
  },
});
