import React from 'react';
import { StyleProp, StyleSheet, TextStyle, View, ViewStyle } from 'react-native';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { ActivityIndicator, Text } from 'react-native-paper';
import { colors, spacing } from '../../theme/tokens';

type TextVariant = React.ComponentProps<typeof Text>['variant'];

type EmptyStateProps = {
  icon?: string;
  iconSize?: number;
  iconColor?: string;
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  iconStyle?: StyleProp<TextStyle>;
  titleStyle?: StyleProp<TextStyle>;
  descriptionStyle?: StyleProp<TextStyle>;
  titleVariant?: TextVariant;
  descriptionVariant?: TextVariant;
};

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  iconSize = 48,
  iconColor = colors.disabled,
  title,
  description,
  action,
  style,
  iconStyle,
  titleStyle,
  descriptionStyle,
  titleVariant = 'titleMedium',
  descriptionVariant = 'bodySmall',
}) => (
  <View style={[styles.center, style]}>
    {icon ? (
      <MaterialCommunityIcons
        name={icon}
        size={iconSize}
        color={iconColor}
        style={iconStyle}
        accessibilityElementsHidden
        importantForAccessibility="no"
      />
    ) : null}
    <Text variant={titleVariant} style={titleStyle} accessibilityRole="header">
      {title}
    </Text>
    {description ? (
      <Text variant={descriptionVariant} style={descriptionStyle}>
        {description}
      </Text>
    ) : null}
    {action}
  </View>
);

type LoadingStateProps = {
  label?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  labelStyle?: StyleProp<TextStyle>;
};

export const LoadingState: React.FC<LoadingStateProps> = ({ label, style, labelStyle }) => (
  <View style={[styles.center, style]} accessibilityState={{ busy: true }}>
    <ActivityIndicator />
    {label ? <Text variant="bodySmall" style={[styles.loadingLabel, labelStyle]}>{label}</Text> : null}
  </View>
);

type ErrorStateProps = Omit<EmptyStateProps, 'icon' | 'iconColor'> & {
  icon?: string;
  iconColor?: string;
};

export const ErrorState: React.FC<ErrorStateProps> = ({
  icon = 'alert-circle-outline',
  iconColor = colors.destructive,
  ...props
}) => <EmptyState {...props} icon={icon} iconColor={iconColor} />;

const styles = StyleSheet.create({
  center: {
    alignItems: 'center',
  },
  loadingLabel: {
    color: colors.textSecondary,
    marginTop: spacing.sm,
  },
});
