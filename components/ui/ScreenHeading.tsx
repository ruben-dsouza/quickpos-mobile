import React from "react";
import { Text, TextProps } from "react-native";

export interface ScreenHeadingProps extends Omit<TextProps, "accessibilityRole"> {
  /** Heading text content. */
  children: React.ReactNode;
}

export function ScreenHeading({ children, ...rest }: ScreenHeadingProps) {
  return (
    <Text accessibilityRole="header" {...rest}>
      {children}
    </Text>
  );
}
