#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT_DIR = path.resolve(__dirname, "..");
const THEME_PATH = path.join(ROOT_DIR, "constants", "theme.ts");

function loadThemeTokens(themePath) {
  const source = fs.readFileSync(themePath, "utf8");
  const match = source.match(/export const THEME\s*=\s*(\{[\s\S]*?\})\s*as const;/);
  if (!match) {
    throw new Error(`Could not parse THEME object from ${themePath}`);
  }
  return vm.runInNewContext(`(${match[1]})`);
}

function hexToRgb(hex) {
  const normalized = hex.replace(/^#/, "");
  if (!/^[0-9a-fA-F]{6}$/.test(normalized)) {
    throw new Error(`Expected 6-digit hex color, received: ${hex}`);
  }
  return {
    r: parseInt(normalized.slice(0, 2), 16),
    g: parseInt(normalized.slice(2, 4), 16),
    b: parseInt(normalized.slice(4, 6), 16),
  };
}

function linearizeChannel(channel255) {
  const srgb = channel255 / 255;
  return srgb <= 0.04045 ? srgb / 12.92 : Math.pow((srgb + 0.055) / 1.055, 2.4);
}

function relativeLuminance(hex) {
  const { r, g, b } = hexToRgb(hex);
  return 0.2126 * linearizeChannel(r) + 0.7152 * linearizeChannel(g) + 0.0722 * linearizeChannel(b);
}

function contrastRatio(hexA, hexB) {
  const lumA = relativeLuminance(hexA);
  const lumB = relativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

function main() {
  const THEME = loadThemeTokens(THEME_PATH);

  const checks = [
    // WCAG 2.2 SC 1.4.3 Contrast (Minimum) - Text >= 4.5:1
    { name: "Primary button text", fg: THEME.action.primary.foreground, bg: THEME.action.primary.background, min: 4.5, criterion: "SC 1.4.3" },
    { name: "Secondary button text", fg: THEME.action.secondary.foreground, bg: THEME.action.secondary.background, min: 4.5, criterion: "SC 1.4.3" },
    { name: "Danger button text", fg: THEME.action.danger.foreground, bg: THEME.action.danger.background, min: 4.5, criterion: "SC 1.4.3" },
    { name: "Active chip text", fg: THEME.chip.selected.foreground, bg: THEME.chip.selected.background, min: 4.5, criterion: "SC 1.4.3" },
    { name: "Unselected chip text (screen)", fg: THEME.chip.unselectedOnScreen.foreground, bg: THEME.chip.unselectedOnScreen.background, min: 4.5, criterion: "SC 1.4.3" },
    { name: "Unselected chip text (card)", fg: THEME.chip.unselectedOnCard.foreground, bg: THEME.chip.unselectedOnCard.background, min: 4.5, criterion: "SC 1.4.3" },
    { name: "Occupied chip text", fg: THEME.chip.occupied.foreground, bg: THEME.chip.occupied.background, min: 4.5, criterion: "SC 1.4.3" },
    { name: "Primary text on screen", fg: THEME.text.primary, bg: THEME.surface.screen, min: 4.5, criterion: "SC 1.4.3" },
    { name: "Primary text on card", fg: THEME.text.primary, bg: THEME.surface.card, min: 4.5, criterion: "SC 1.4.3" },
    { name: "Secondary text on screen", fg: THEME.text.secondary, bg: THEME.surface.screen, min: 4.5, criterion: "SC 1.4.3" },
    { name: "Secondary text on card", fg: THEME.text.secondary, bg: THEME.surface.card, min: 4.5, criterion: "SC 1.4.3" },
    { name: "Muted text on screen", fg: THEME.text.muted, bg: THEME.surface.screen, min: 4.5, criterion: "SC 1.4.3" },
    { name: "Muted text on card", fg: THEME.text.muted, bg: THEME.surface.card, min: 4.5, criterion: "SC 1.4.3" },
    { name: "Input text on input surface", fg: THEME.input.text, bg: THEME.input.background, min: 4.5, criterion: "SC 1.4.3" },
    { name: "Input placeholder on input surface", fg: THEME.input.placeholder, bg: THEME.input.background, min: 4.5, criterion: "SC 1.4.3" },
    { name: "Accent text on screen", fg: THEME.text.accent, bg: THEME.surface.screen, min: 4.5, criterion: "SC 1.4.3" },
    { name: "Accent text on card", fg: THEME.text.accent, bg: THEME.surface.card, min: 4.5, criterion: "SC 1.4.3" },
    { name: "AccentLight text on card", fg: THEME.text.accentLight, bg: THEME.surface.card, min: 4.5, criterion: "SC 1.4.3" },
    { name: "AccentLight text on input", fg: THEME.text.accentLight, bg: THEME.surface.input, min: 4.5, criterion: "SC 1.4.3" },
    { name: "Warning text on card", fg: THEME.text.warning, bg: THEME.surface.card, min: 4.5, criterion: "SC 1.4.3" },
    { name: "Warning text on input", fg: THEME.text.warning, bg: THEME.surface.input, min: 4.5, criterion: "SC 1.4.3" },
    { name: "Info text on input", fg: THEME.text.info, bg: THEME.surface.input, min: 4.5, criterion: "SC 1.4.3" },
    { name: "Tab bar active tint", fg: THEME.tabBar.activeTint, bg: THEME.tabBar.background, min: 4.5, criterion: "SC 1.4.3" },
    { name: "Tab bar inactive tint", fg: THEME.tabBar.inactiveTint, bg: THEME.tabBar.background, min: 4.5, criterion: "SC 1.4.3" },

    // WCAG 2.2 SC 1.4.11 Non-text Contrast - UI components & boundaries >= 3.0:1
    { name: "Active chip vs card surface", fg: THEME.chip.selected.background, bg: THEME.surface.card, min: 3.0, criterion: "SC 1.4.11" },
    { name: "Active chip vs screen surface", fg: THEME.chip.selected.background, bg: THEME.surface.screen, min: 3.0, criterion: "SC 1.4.11" },
    { name: "Occupied chip border vs screen", fg: THEME.chip.occupied.border, bg: THEME.surface.screen, min: 3.0, criterion: "SC 1.4.11" },
    { name: "Occupied chip border vs occupied fill", fg: THEME.chip.occupied.border, bg: THEME.chip.occupied.background, min: 3.0, criterion: "SC 1.4.11" },
    { name: "Input resting border vs card", fg: THEME.input.border, bg: THEME.surface.card, min: 3.0, criterion: "SC 1.4.11" },
    { name: "Input resting border vs input fill", fg: THEME.input.border, bg: THEME.input.background, min: 3.0, criterion: "SC 1.4.11" },
    { name: "Input focused border vs card", fg: THEME.input.focusBorder, bg: THEME.surface.card, min: 3.0, criterion: "SC 1.4.11" },
    { name: "Input focused border vs input fill", fg: THEME.input.focusBorder, bg: THEME.input.background, min: 3.0, criterion: "SC 1.4.11" },
    { name: "Warning border vs card", fg: THEME.border.warning, bg: THEME.surface.card, min: 3.0, criterion: "SC 1.4.11" },
    { name: "Warning border vs input fill", fg: THEME.border.warning, bg: THEME.surface.input, min: 3.0, criterion: "SC 1.4.11" },
    { name: "Info border vs card", fg: THEME.border.info, bg: THEME.surface.card, min: 3.0, criterion: "SC 1.4.11" },
    { name: "Info border vs input fill", fg: THEME.border.info, bg: THEME.surface.input, min: 3.0, criterion: "SC 1.4.11" },
  ];

  let failures = 0;

  console.log("WCAG 2.2 Color Contrast Verification (constants/theme.ts)\n");
  for (const check of checks) {
    const ratio = contrastRatio(check.fg, check.bg);
    const passed = ratio >= check.min;
    if (!passed) failures += 1;
    const status = passed ? "PASS" : "FAIL";
    console.log(
      `[${status}] ${check.criterion.padEnd(9)} ${ratio.toFixed(2).padStart(5)}:1 (>= ${check.min.toFixed(1)}:1)  ${check.fg} on ${check.bg}  (${check.name})`
    );
  }

  // Screen adoption audit
  console.log("\nScreen Token & Component Adoption Audit\n");
  const screenFiles = [
    "app/index.tsx",
    "app/setup.tsx",
    "app/analytics.tsx",
    "app/_layout.tsx",
  ];

  for (const relPath of screenFiles) {
    const fullPath = path.join(ROOT_DIR, relPath);
    const content = fs.readFileSync(fullPath, "utf8");
    const hexMatches = content.match(/#[0-9a-fA-F]{3,8}\b/g) || [];
    const usesTheme = content.includes("../constants/theme");
    const rawTextInput = /<TextInput\b/.test(content);

    const fileErrors = [];
    if (!usesTheme) fileErrors.push("does not import constants/theme");
    if (hexMatches.length > 0) fileErrors.push(`contains hardcoded hex colors: ${[...new Set(hexMatches)].join(", ")}`);
    if (rawTextInput) fileErrors.push("contains raw <TextInput> instead of FormTextInput");

    if (fileErrors.length > 0) {
      failures += fileErrors.length;
      console.log(`[FAIL] ${relPath}: ${fileErrors.join("; ")}`);
    } else {
      console.log(`[PASS] ${relPath}: uses THEME tokens with zero hardcoded hex colors`);
    }
  }

  console.log(`\nSummary: ${checks.length} contrast pairs checked, ${screenFiles.length} screens audited, ${failures} failure(s).`);
  process.exit(failures === 0 ? 0 : 1);
}

main();
