import { MD3LightTheme } from 'react-native-paper';
import { colors } from './tokens';

export const lightTheme = {
  ...MD3LightTheme,
  colors: {
    ...MD3LightTheme.colors,
    primary: colors.primary,
    primaryContainer: colors.surfaceInfo,
    secondary: colors.info,
    secondaryContainer: '#E1F5FE',
    tertiary: '#00838F',
    tertiaryContainer: '#E0F7FA',
    surface: colors.surface,
    surfaceVariant: colors.surfaceMuted,
    background: colors.background,
    error: colors.destructive,
    errorContainer: colors.surfaceError,
    success: colors.success,
    successContainer: colors.surfaceSuccess,
    warning: colors.warning,
    warningContainer: colors.surfaceWarning,
    onPrimary: colors.onPrimary,
    onSecondary: colors.onPrimary,
    onSurface: colors.textPrimary,
    onSurfaceVariant: colors.textSecondary,
    outline: colors.border,
    shadow: colors.shadow,
  },
};

export type AppTheme = typeof lightTheme;
export default lightTheme;
