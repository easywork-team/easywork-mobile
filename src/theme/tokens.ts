export const colors = {
  background: '#F8F9FA',
  surface: '#FFFFFF',
  surfaceMuted: '#F5F5F5',
  surfaceInfo: '#E3F2FD',
  surfaceSuccess: '#E8F5E9',
  surfaceWarning: '#FFF3E0',
  surfaceError: '#FFEBEE',
  textPrimary: '#1A1A1A',
  textSecondary: '#5F5F5F',
  textMuted: '#9E9E9E',
  border: '#E0E0E0',
  borderStrong: '#BDBDBD',
  primary: '#1565C0',
  primaryPressed: '#0D47A1',
  destructive: '#C62828',
  success: '#2E7D32',
  warning: '#E65100',
  info: '#0277BD',
  disabled: '#BDBDBD',
  onPrimary: '#FFFFFF',
  shadow: '#000000',
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
};

export const radii = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  pill: 999,
};

export const typography = {
  screenTitle: { fontWeight: '700' as const, color: colors.textPrimary },
  sectionLabel: {
    color: colors.textMuted,
    letterSpacing: 0,
    fontSize: 11,
    fontWeight: '600' as const,
  },
  body: { color: colors.textPrimary },
  secondaryBody: { color: colors.textSecondary },
  label: { color: colors.textSecondary, fontWeight: '600' as const },
  helper: { color: colors.textMuted, fontSize: 12 },
  button: { fontWeight: '700' as const },
  badge: { fontSize: 11, fontWeight: '700' as const },
};

export const controlSizes = {
  buttonMinHeight: 44,
  compactButtonMinHeight: 36,
  iconTouch: 44,
  iconSize: 24,
  chipMinHeight: 36,
  cardPadding: spacing.lg,
};

export const opacity = {
  pressed: 0.78,
  disabled: 0.48,
};

export const elevation = {
  staticCard: 1,
  interactiveCard: 1,
  featuredCard: 4,
} as const;
