import React from 'react';
import { StyleProp, TextStyle, View, ViewStyle } from 'react-native';
import { Text } from 'react-native-paper';

type TextVariant = React.ComponentProps<typeof Text>['variant'];

type FormSectionProps = {
  children: React.ReactNode;
  title?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  titleStyle?: StyleProp<TextStyle>;
  titleVariant?: TextVariant;
};

export const FormSection: React.FC<FormSectionProps> = ({
  children,
  title,
  style,
  titleStyle,
  titleVariant = 'titleMedium',
}) => (
  <View style={style}>
    {title ? <Text variant={titleVariant} style={titleStyle}>{title}</Text> : null}
    {children}
  </View>
);

export const FormFieldGroup: React.FC<{
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}> = ({ children, style }) => <View style={style}>{children}</View>;

export const FormActions: React.FC<{
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}> = ({ children, style }) => <View style={style}>{children}</View>;
