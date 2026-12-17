import React from 'react';
import {
  Pressable,
  PressableProps,
  StyleProp,
  StyleSheet,
  TextStyle,
  View,
  ViewStyle,
} from 'react-native';
import { Button, Card, Chip, Text } from 'react-native-paper';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { colors, controlSizes, elevation, opacity, radii, spacing, typography } from '../../theme/tokens';

type AccessibilityState = NonNullable<PressableProps['accessibilityState']>;

export type AccessiblePressableProps = Omit<PressableProps, 'accessibilityRole' | 'accessibilityLabel'> & {
  accessibilityLabel: string;
  accessibilityHint?: string;
  accessibilityRole?: PressableProps['accessibilityRole'];
  selected?: boolean;
  loading?: boolean;
  disabled?: boolean;
  accessibilityState?: AccessibilityState;
};

const buildAccessibilityState = ({
  disabled,
  selected,
  loading,
  accessibilityState,
}: Pick<AccessiblePressableProps, 'disabled' | 'selected' | 'loading' | 'accessibilityState'>) => ({
  ...accessibilityState,
  disabled: disabled || accessibilityState?.disabled || undefined,
  selected: selected ?? accessibilityState?.selected,
  busy: loading || accessibilityState?.busy || undefined,
});

export const AccessiblePressable: React.FC<AccessiblePressableProps> = ({
  accessibilityRole = 'button',
  accessibilityLabel,
  accessibilityHint,
  accessibilityState,
  selected,
  loading,
  disabled,
  onPress,
  hitSlop = 8,
  children,
  style,
  ...props
}) => {
  const inactive = disabled || loading;

  return (
    <Pressable
      {...props}
      accessible
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={buildAccessibilityState({ disabled, selected, loading, accessibilityState })}
      disabled={inactive}
      hitSlop={hitSlop}
      onPress={inactive ? undefined : onPress}
      style={({ pressed }) => [
        typeof style === 'function' ? style({ pressed } as any) : style,
        pressed && !inactive && styles.pressed,
        inactive && styles.disabled,
      ]}>
      {children}
    </Pressable>
  );
};

type AccessibleIconButtonProps = Omit<AccessiblePressableProps, 'children'> & {
  icon: string;
  size?: number;
  color?: string;
  style?: StyleProp<ViewStyle>;
  iconStyle?: StyleProp<TextStyle>;
  children?: React.ReactNode;
};

export const AccessibleIconButton: React.FC<AccessibleIconButtonProps> = ({
  icon,
  size = controlSizes.iconSize,
  color = colors.textPrimary,
  style,
  iconStyle,
  children,
  ...props
}) => (
  <AccessiblePressable {...props} style={[styles.iconButton, style]}>
    <MaterialCommunityIcons
      name={icon}
      size={size}
      color={color}
      style={iconStyle}
      accessibilityElementsHidden
      importantForAccessibility="no"
    />
    {children}
  </AccessiblePressable>
);

type AccessibleActionRowProps = AccessiblePressableProps & {
  style?: StyleProp<ViewStyle>;
};

export const AccessibleActionRow: React.FC<AccessibleActionRowProps> = ({ style, children, ...props }) => (
  <AccessiblePressable {...props} style={style}>
    {children}
  </AccessiblePressable>
);

type AccessibleActionCardProps = Omit<AccessiblePressableProps, 'children'> & {
  cardStyle?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
};

export const AccessibleActionCard: React.FC<AccessibleActionCardProps> = ({
  cardStyle,
  contentStyle,
  children,
  ...props
}) => (
  <AccessiblePressable {...props}>
    <Card style={[styles.card, styles.interactiveCard, cardStyle]} mode="elevated" elevation={elevation.interactiveCard}>
      <Card.Content style={[styles.cardContent, contentStyle]}>{children}</Card.Content>
    </Card>
  </AccessiblePressable>
);

type AccessibleChipProps = Omit<React.ComponentProps<typeof Chip>, 'accessibilityRole' | 'accessibilityLabel'> & {
  accessibilityLabel?: string;
  accessibilityHint?: string;
  loading?: boolean;
};

export const AccessibleChip: React.FC<AccessibleChipProps> = ({
  accessibilityLabel,
  accessibilityHint,
  selected,
  disabled,
  loading,
  onPress,
  children,
  ...props
}) => {
  const label = accessibilityLabel ?? (typeof children === 'string' ? children : undefined);
  const inactive = disabled || loading;

  if (!label) {
    throw new Error('AccessibleChip requires an accessibilityLabel when the visible label is not plain text.');
  }

  return (
    <Chip
      {...props}
      selected={selected}
      disabled={inactive}
      onPress={inactive ? undefined : onPress}
      style={[styles.chip, selected && styles.chipSelected, disabled && styles.disabled, props.style]}
      textStyle={[styles.chipText, selected && styles.chipSelectedText, props.textStyle]}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{
        selected: selected || undefined,
        disabled: disabled || undefined,
        busy: loading || undefined,
      }}>
      {children}
    </Chip>
  );
};

type AccessibleStatusControlProps = AccessiblePressableProps & {
  label: string;
  variant?: 'success' | 'warning' | 'error' | 'info' | 'default';
  style?: StyleProp<ViewStyle>;
};

const STATUS_COLORS = {
  success: { bg: colors.surfaceSuccess, text: colors.success },
  warning: { bg: colors.surfaceWarning, text: colors.warning },
  error: { bg: colors.surfaceError, text: colors.destructive },
  info: { bg: colors.surfaceInfo, text: colors.primary },
  default: { bg: colors.surfaceMuted, text: colors.textSecondary },
};

export const AccessibleStatusControl: React.FC<AccessibleStatusControlProps> = ({
  label,
  variant = 'default',
  style,
  ...props
}) => {
  const palette = STATUS_COLORS[variant];

  return (
    <AccessiblePressable {...props} style={[styles.statusControl, { backgroundColor: palette.bg }, style]}>
      <Text style={[styles.statusText, { color: palette.text }]}>{label}</Text>
    </AccessiblePressable>
  );
};

export const DecorativeIcon: React.FC<{
  name: string;
  size?: number;
  color?: string;
  style?: StyleProp<TextStyle>;
}> = ({ name, size = 20, color = '#5F5F5F', style }) => (
  <MaterialCommunityIcons
    name={name}
    size={size}
    color={color}
    style={style}
    accessibilityElementsHidden
    importantForAccessibility="no"
  />
);

export const StaticCard: React.FC<{
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}> = ({ children, style }) => (
  <View accessible={false} style={[styles.card, style]}>
    {children}
  </View>
);

type AppButtonVariant = 'primary' | 'secondary' | 'destructive' | 'text';

type AppButtonProps = React.ComponentProps<typeof Button> & {
  variant?: AppButtonVariant;
};

const buttonMode: Record<AppButtonVariant, React.ComponentProps<typeof Button>['mode']> = {
  primary: 'contained',
  secondary: 'outlined',
  destructive: 'outlined',
  text: 'text',
};

export const AppButton: React.FC<AppButtonProps> = ({
  variant = 'primary',
  compact,
  style,
  contentStyle,
  labelStyle,
  textColor,
  buttonColor,
  disabled,
  loading,
  onPress,
  accessibilityState,
  ...props
}) => {
  const inactive = disabled || loading;
  const isDestructive = variant === 'destructive';

  return (
    <Button
      {...props}
      mode={props.mode ?? buttonMode[variant]}
      compact={compact}
      disabled={inactive}
      loading={loading}
      onPress={inactive ? undefined : onPress}
      accessibilityState={{
        ...accessibilityState,
        disabled: disabled || accessibilityState?.disabled || undefined,
        busy: loading || accessibilityState?.busy || undefined,
      }}
      buttonColor={buttonColor}
      textColor={textColor ?? (isDestructive ? colors.destructive : undefined)}
      style={[
        styles.button,
        compact && styles.compactButton,
        isDestructive && styles.destructiveButton,
        disabled && styles.disabled,
        style,
      ]}
      contentStyle={[styles.buttonContent, compact && styles.compactButtonContent, contentStyle]}
      labelStyle={[styles.buttonLabel, labelStyle]}
    />
  );
};

const styles = StyleSheet.create({
  iconButton: {
    position: 'relative',
    minWidth: controlSizes.iconTouch,
    minHeight: controlSizes.iconTouch,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceMuted,
  },
  pressed: {
    opacity: opacity.pressed,
  },
  disabled: {
    opacity: opacity.disabled,
  },
  card: {
    marginHorizontal: spacing.lg,
    marginVertical: 6,
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
  },
  interactiveCard: {
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardContent: {
    padding: controlSizes.cardPadding,
  },
  chip: {
    minHeight: controlSizes.chipMinHeight,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipSelected: {
    backgroundColor: colors.surfaceInfo,
    borderColor: colors.primary,
  },
  chipText: {
    color: colors.textSecondary,
  },
  chipSelectedText: {
    color: colors.primary,
    fontWeight: '700',
  },
  statusControl: {
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radii.md,
    alignSelf: 'flex-start',
    minHeight: 32,
    justifyContent: 'center',
  },
  statusText: {
    ...typography.badge,
  },
  button: {
    borderRadius: radii.md,
    borderColor: colors.border,
  },
  compactButton: {
    borderRadius: radii.sm,
  },
  destructiveButton: {
    borderColor: colors.destructive,
  },
  buttonContent: {
    minHeight: controlSizes.buttonMinHeight,
    paddingHorizontal: spacing.sm,
  },
  compactButtonContent: {
    minHeight: controlSizes.compactButtonMinHeight,
  },
  buttonLabel: {
    ...typography.button,
  },
});
