import React from 'react';
import { StyleProp, StyleSheet, ViewStyle } from 'react-native';
import { Card, Text } from 'react-native-paper';
import { colors, elevation, radii, spacing, typography } from '../theme/tokens';

interface Props {
  title?: string;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

export const SectionCard: React.FC<Props> = ({ title, children, style }) => (
  <Card style={[styles.card, style]} mode="elevated" elevation={elevation.staticCard}>
    <Card.Content>
      {title && <Text variant="labelLarge" style={styles.title}>{title}</Text>}
      {children}
    </Card.Content>
  </Card>
);

const styles = StyleSheet.create({
  card: {
    marginHorizontal: spacing.lg,
    marginVertical: 6,
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
  },
  title: {
    ...typography.sectionLabel,
    marginBottom: spacing.sm,
    textTransform: 'uppercase',
  },
});
