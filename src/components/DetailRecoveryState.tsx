import React from 'react';
import { StyleSheet, View } from 'react-native';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { Button, Text, useTheme } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

type RecoveryRole = 'manager' | 'owner';
type RecoveryKind = 'notFound' | 'unauthorized';

type Props = {
  kind: RecoveryKind;
  role: RecoveryRole;
  navigation: {
    canGoBack?: () => boolean;
    goBack?: () => void;
    navigate?: (...args: any[]) => void;
  };
};

const roleHomeRoute = {
  manager: ['ManagerTabs', { screen: 'ManagerHome' }],
  owner: ['OwnerTabs', { screen: 'OwnerHome' }],
} as const;

export const navigateToRoleHome = (navigation: Props['navigation'], role: RecoveryRole) => {
  const [route, params] = roleHomeRoute[role];
  navigation.navigate?.(route, params);
};

export const DetailRecoveryState: React.FC<Props> = ({ kind, role, navigation }) => {
  const theme = useTheme();
  const { t } = useTranslation();
  const canGoBack = navigation.canGoBack?.() === true;

  const handleBack = () => {
    if (canGoBack) {
      navigation.goBack?.();
      return;
    }
    navigateToRoleHome(navigation, role);
  };

  const handleHome = () => navigateToRoleHome(navigation, role);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <View style={styles.content} accessible={false}>
        <View style={[styles.iconFrame, kind === 'unauthorized' && styles.warningFrame]}>
          <MaterialCommunityIcons
            name={kind === 'notFound' ? 'file-search-outline' : 'lock-alert-outline'}
            size={42}
            color={kind === 'notFound' ? '#1565C0' : '#C62828'}
            accessibilityElementsHidden
            importantForAccessibility="no"
          />
        </View>
        <Text
          variant="headlineSmall"
          style={styles.title}
          accessibilityRole="header">
          {t(`recovery.${kind}.title`)}
        </Text>
        <Text variant="bodyMedium" style={styles.description}>
          {t(`recovery.${kind}.description`)}
        </Text>
        <Text variant="bodySmall" style={styles.guidance}>
          {t('recovery.guidance.returnToList')}
        </Text>
        <View style={styles.actions}>
          <Button
            mode="contained"
            icon="arrow-left"
            onPress={handleBack}
            accessibilityLabel={t('recovery.actions.backA11y')}
            style={styles.button}
            contentStyle={styles.buttonContent}>
            {t('recovery.actions.back')}
          </Button>
          <Button
            mode="outlined"
            icon="home"
            onPress={handleHome}
            accessibilityLabel={t('recovery.actions.homeA11y', { role: t(`recovery.role.${role}`) })}
            style={styles.button}
            contentStyle={styles.buttonContent}>
            {t('recovery.actions.home')}
          </Button>
        </View>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  iconFrame: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#E3F2FD',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  warningFrame: { backgroundColor: '#FFEBEE' },
  title: {
    color: '#1A1A1A',
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 8,
  },
  description: {
    color: '#5F5F5F',
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: 8,
  },
  guidance: {
    color: '#757575',
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 24,
  },
  actions: {
    width: '100%',
    gap: 10,
  },
  button: { borderRadius: 12 },
  buttonContent: { minHeight: 48 },
});
