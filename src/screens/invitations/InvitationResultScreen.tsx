import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import { RootStackParamList } from '../../navigation/types';
import { AppButton } from '../../components/accessibility/AccessibleControls';
import { colors, spacing } from '../../theme/tokens';

type Props = NativeStackScreenProps<RootStackParamList, 'InvitationResult'>;

export const InvitationResultScreen: React.FC<Props> = ({ navigation, route }) => {
  const theme = useTheme();
  const { t } = useTranslation();
  const accepted = route.params.status === 'accepted';
  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <View style={styles.content}>
        <MaterialCommunityIcons name={accepted ? 'check-circle' : 'close-circle'} size={76}
          color={accepted ? colors.success : colors.destructive} accessibilityElementsHidden importantForAccessibility="no" />
        <Text variant="headlineSmall" style={styles.title} accessibilityRole="header">
          {accepted ? t('invitation.acceptedTitle') : t('invitation.declinedTitle')}
        </Text>
        <Text variant="bodyLarge" style={styles.caption}>
          {accepted ? t('invitation.acceptedBody', { orgName: route.params.orgName }) : t('invitation.declinedBody', { orgName: route.params.orgName })}
        </Text>
        <AppButton style={styles.button} onPress={() => navigation.reset({
          index: 0, routes: [{ name: 'Workspace', params: route.params.organizationId ? { organizationId: route.params.organizationId } : undefined }],
        })}>
          {t('invitation.toWorkspace')}
        </AppButton>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  title: { color: colors.textPrimary, fontWeight: '700', textAlign: 'center', marginTop: spacing.lg },
  caption: { color: colors.textSecondary, textAlign: 'center', marginTop: spacing.sm },
  button: { width: '100%', marginTop: spacing.xxl },
});
