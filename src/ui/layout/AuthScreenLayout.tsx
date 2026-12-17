import React from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleProp,
  StyleSheet,
  useWindowDimensions,
  View,
  ViewStyle,
} from 'react-native';
import { useTheme } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import { spacing } from '../../theme/tokens';

type Props = {
  children: React.ReactNode;
  contentStyle?: StyleProp<ViewStyle>;
  keyboardAware?: boolean;
  testID?: string;
};

export const AuthScreenLayout: React.FC<Props> = ({
  children,
  contentStyle,
  keyboardAware = false,
  testID,
}) => {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const horizontalPadding = width < 360 ? spacing.md : spacing.xl;

  const content = (
    <ScrollView
      contentContainerStyle={[styles.scroll, { paddingHorizontal: horizontalPadding }, contentStyle]}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}>
      <View style={styles.content}>{children}</View>
    </ScrollView>
  );

  return (
    <SafeAreaView
      testID={testID}
      style={[styles.container, { backgroundColor: theme.colors.background }]}>
      {keyboardAware ? (
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.container}>
          {content}
        </KeyboardAvoidingView>
      ) : content}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: {
    flexGrow: 1,
    paddingVertical: spacing.xl,
    paddingBottom: spacing.xxl * 4,
  },
  content: {
    alignSelf: 'center',
    maxWidth: 560,
    width: '100%',
  },
});
