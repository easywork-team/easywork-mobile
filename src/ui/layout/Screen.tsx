import React from 'react';
import { ScrollView, StyleProp, StyleSheet, ViewStyle } from 'react-native';
import { useTheme } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';

type SafeAreaEdges = React.ComponentProps<typeof SafeAreaView>['edges'];
type ScrollViewProps = React.ComponentProps<typeof ScrollView>;

type ScreenProps = {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  backgroundColor?: string;
  edges?: SafeAreaEdges;
  testID?: string;
};

export const Screen: React.FC<ScreenProps> = ({
  children,
  style,
  backgroundColor,
  edges,
  testID,
}) => {
  const theme = useTheme();

  return (
    <SafeAreaView
      edges={edges}
      testID={testID}
      style={[styles.container, { backgroundColor: backgroundColor ?? theme.colors.background }, style]}>
      {children}
    </SafeAreaView>
  );
};

export const ScreenScrollView: React.FC<ScrollViewProps> = ({
  showsVerticalScrollIndicator = false,
  children,
  ...props
}) => (
  <ScrollView showsVerticalScrollIndicator={showsVerticalScrollIndicator} {...props}>
    {children}
  </ScrollView>
);

const styles = StyleSheet.create({
  container: { flex: 1 },
});
