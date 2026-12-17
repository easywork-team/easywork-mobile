import React from 'react';
import { StyleProp, TextStyle, View, ViewStyle } from 'react-native';
import { Text } from 'react-native-paper';

type TextVariant = React.ComponentProps<typeof Text>['variant'];

export const ListSection: React.FC<{
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}> = ({ children, style }) => <View style={style}>{children}</View>;

export const ListSectionLabel: React.FC<{
  children: React.ReactNode;
  style?: StyleProp<TextStyle>;
  variant?: TextVariant;
}> = ({ children, style, variant = 'labelSmall' }) => (
  <Text variant={variant} style={style}>
    {children}
  </Text>
);
