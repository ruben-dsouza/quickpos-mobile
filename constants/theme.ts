export interface ColorPair {
  readonly background: string;
  readonly foreground: string;
}

/**
 * Semantic dark-mode color tokens verified against WCAG 2.2 AA:
 * - Text pairs meet SC 1.4.3 Contrast (Minimum) >= 4.5:1 (Technique G18).
 * - UI control and focus boundaries meet SC 1.4.11 Non-text Contrast >= 3.0:1 (Technique G195).
 */
export const THEME = {
  surface: {
    screen: "#0B1120",
    card: "#1E293B",
    input: "#0F172A",
    tabBar: "#0F172A",
    qr: "#FFFFFF",
    backdrop: "rgba(0,0,0,0.75)",
  },
  text: {
    primary: "#F8FAFC",
    secondary: "#CBD5E1",
    muted: "#94A3B8",
    placeholder: "#94A3B8",
    accent: "#10B981",
    accentLight: "#34D399",
    warning: "#FBBF24",
    info: "#38BDF8",
  },
  border: {
    subtle: "#1E293B",
    dashed: "#334155",
    input: "#94A3B8",
    inputFocus: "#10B981",
    warning: "#F59E0B",
    info: "#38BDF8",
  },
  action: {
    primary: {
      background: "#10B981",
      foreground: "#052E16",
    },
    secondary: {
      background: "#334155",
      foreground: "#F8FAFC",
    },
    danger: {
      background: "#991B1B",
      foreground: "#F8FAFC",
    },
  },
  chip: {
    selected: {
      background: "#10B981",
      foreground: "#052E16",
    },
    unselectedOnScreen: {
      background: "#1E293B",
      foreground: "#F8FAFC",
    },
    unselectedOnCard: {
      background: "#0F172A",
      foreground: "#F8FAFC",
    },
    occupied: {
      background: "#1E3A2F",
      foreground: "#F8FAFC",
      border: "#10B981",
    },
  },
  tabBar: {
    background: "#0F172A",
    borderTop: "#1E293B",
    activeTint: "#10B981",
    inactiveTint: "#94A3B8",
  },
  input: {
    background: "#0F172A",
    text: "#F8FAFC",
    placeholder: "#94A3B8",
    border: "#94A3B8",
    borderWidth: 1.5,
    focusBorder: "#10B981",
    focusBorderWidth: 2,
  },
} as const;
