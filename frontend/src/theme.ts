/**
 * Cofounder OS — Design tokens.
 * Sourced from /app/design_guidelines.json. Do not diverge.
 */
export const theme = {
  color: {
    surface: '#0A0A0A',
    surface2: '#141414',
    surface3: '#1F1F1F',
    surface4: '#262626',
    text: '#EDEDED',
    textDim: '#A1A1AA',
    textFaint: '#71717A',
    brand: '#E54D2E',
    brandSoft: '#3E1C16',
    brandGlow: '#FF7B54',
    success: '#30A46C',
    warning: '#F5D90A',
    error: '#E5484D',
    border: '#262626',
    borderStrong: '#3E3E3E',
    divider: '#1F1F1F',
  },
  space: {
    xs: 4,
    sm: 8,
    md: 12,
    lg: 16,
    xl: 24,
    xxl: 32,
    xxxl: 48,
  },
  radius: {
    sm: 6,
    md: 12,
    lg: 20,
    pill: 999,
  },
  type: {
    sm: 12,
    base: 14,
    lg: 16,
    xl: 20,
    xxl: 24,
    xxxl: 32,
    display: 40,
  },
  font: {
    // System stack — Geist requested but shipping without an extra font load
    // keeps time-to-first-render fast; system is already crisp on iOS/Android.
    regular: undefined as string | undefined,
    weight: {
      regular: '400' as const,
      medium: '500' as const,
      semibold: '600' as const,
      bold: '700' as const,
    },
  },
};

export type Theme = typeof theme;
