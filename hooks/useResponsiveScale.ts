import { useWindowDimensions } from "react-native";
import { FONT_SCALE_THRESHOLDS, LAYOUT_TOKENS } from "../constants/layout";

export interface ResponsiveScaleState {
  fontScale: number;
  width: number;
  height: number;
  isLargeText: boolean;
  isExtraLargeText: boolean;
  isSingleColumn: boolean;
  shouldStackHeader: boolean;
  shouldStackCartBar: boolean;
  shouldStackKpiCards: boolean;
  menuCardWidth: "48%" | "100%";
  menuColumns: 1 | 2;
}

export function computeResponsiveLayout(
  fontScale: number,
  width: number,
  height = 0
): ResponsiveScaleState {
  const safeFontScale = Number.isFinite(fontScale) && fontScale > 0 ? fontScale : 1;
  const isLargeText = safeFontScale >= FONT_SCALE_THRESHOLDS.large;
  const isExtraLargeText = safeFontScale >= FONT_SCALE_THRESHOLDS.extraLarge;
  const isSingleColumn = isExtraLargeText;

  return {
    fontScale: safeFontScale,
    width,
    height,
    isLargeText,
    isExtraLargeText,
    isSingleColumn,
    shouldStackHeader: isLargeText,
    shouldStackCartBar: isLargeText,
    shouldStackKpiCards: isLargeText,
    menuCardWidth: isSingleColumn
      ? LAYOUT_TOKENS.singleColumnCardWidth
      : LAYOUT_TOKENS.twoColumnCardWidth,
    menuColumns: isSingleColumn ? 1 : 2,
  };
}

export function useResponsiveScale(): ResponsiveScaleState {
  const { fontScale, width, height } = useWindowDimensions();
  return computeResponsiveLayout(fontScale, width, height);
}
