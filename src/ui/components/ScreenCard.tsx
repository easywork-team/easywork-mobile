import React from 'react';
import { StyleProp, TextStyle, ViewStyle } from 'react-native';
import { Card, Text } from 'react-native-paper';
import { AccessibleActionCard } from '../../components/accessibility/AccessibleControls';

type PaperCardProps = React.ComponentProps<typeof Card>;
type TextVariant = React.ComponentProps<typeof Text>['variant'];

type ScreenCardProps = Omit<PaperCardProps, 'children'> & {
  children: React.ReactNode;
  contentStyle?: React.ComponentProps<typeof Card.Content>['style'];
  title?: string;
  titleStyle?: StyleProp<TextStyle>;
  titleVariant?: TextVariant;
};

export const ScreenCard: React.FC<ScreenCardProps> = ({
  children,
  contentStyle,
  title,
  titleStyle,
  titleVariant = 'labelLarge',
  ...cardProps
}) => (
  <Card {...(cardProps as any)}>
    <Card.Content style={contentStyle}>
      {title ? <Text variant={titleVariant} style={titleStyle}>{title}</Text> : null}
      {children}
    </Card.Content>
  </Card>
);

type InteractiveScreenCardProps = React.ComponentProps<typeof AccessibleActionCard> & {
  cardStyle?: StyleProp<ViewStyle>;
};

export const InteractiveScreenCard: React.FC<InteractiveScreenCardProps> = props => (
  <AccessibleActionCard {...props} />
);
