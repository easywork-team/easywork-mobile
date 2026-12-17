import React from 'react';
import { StyleProp, TextStyle, View, ViewStyle } from 'react-native';
import { Text } from 'react-native-paper';

type TextVariant = React.ComponentProps<typeof Text>['variant'];

type ScreenHeaderProps = {
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  left?: React.ReactNode;
  right?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  titleStyle?: StyleProp<TextStyle>;
  subtitleStyle?: StyleProp<TextStyle>;
  titleVariant?: TextVariant;
  subtitleVariant?: TextVariant;
  titleContainerStyle?: StyleProp<ViewStyle>;
  accessibilityRole?: React.ComponentProps<typeof Text>['accessibilityRole'];
};

const renderText = (
  value: React.ReactNode,
  variant: TextVariant,
  style?: StyleProp<TextStyle>,
  accessibilityRole?: React.ComponentProps<typeof Text>['accessibilityRole'],
) => {
  if (value === undefined || value === null) return null;
  if (React.isValidElement(value)) return value;

  return (
    <Text variant={variant} style={style} accessibilityRole={accessibilityRole}>
      {value}
    </Text>
  );
};

export const ScreenHeader: React.FC<ScreenHeaderProps> = ({
  title,
  subtitle,
  left,
  right,
  style,
  titleStyle,
  subtitleStyle,
  titleVariant = 'headlineSmall',
  subtitleVariant = 'bodySmall',
  titleContainerStyle,
  accessibilityRole = 'header',
}) => {
  const titleNode = renderText(title, titleVariant, titleStyle, accessibilityRole);
  const subtitleNode = renderText(subtitle, subtitleVariant, subtitleStyle);
  const content = subtitleNode ? (
    <View style={titleContainerStyle}>
      {titleNode}
      {subtitleNode}
    </View>
  ) : titleNode;

  return (
    <View style={style}>
      {left}
      {content}
      {right}
    </View>
  );
};
