import React, { useState } from "react";
import { StyleSheet, TextInput, TextInputProps } from "react-native";
import { THEME } from "../../constants/theme";

export interface FormTextInputProps extends TextInputProps {}

export function FormTextInput({
  style,
  placeholderTextColor = THEME.input.placeholder,
  onFocus,
  onBlur,
  ...rest
}: FormTextInputProps) {
  const [isFocused, setIsFocused] = useState(false);

  const handleFocus: TextInputProps["onFocus"] = (event) => {
    setIsFocused(true);
    onFocus?.(event);
  };

  const handleBlur: TextInputProps["onBlur"] = (event) => {
    setIsFocused(false);
    onBlur?.(event);
  };

  return (
    <TextInput
      {...rest}
      placeholderTextColor={placeholderTextColor}
      onFocus={handleFocus}
      onBlur={handleBlur}
      style={[
        styles.input,
        style,
        isFocused ? styles.focused : styles.resting,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  input: {
    backgroundColor: THEME.input.background,
    color: THEME.input.text,
    borderRadius: 10,
    padding: 12,
    fontSize: 15,
  },
  resting: {
    borderWidth: THEME.input.borderWidth,
    borderColor: THEME.input.border,
  },
  focused: {
    borderWidth: THEME.input.focusBorderWidth,
    borderColor: THEME.input.focusBorder,
  },
});
