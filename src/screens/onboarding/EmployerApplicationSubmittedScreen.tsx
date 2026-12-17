import React from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { Button, Card, Text, useTheme } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import { RootStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'EmployerApplicationSubmitted'>;

export const EmployerApplicationSubmittedScreen: React.FC<Props> = ({ navigation, route }) => {
  const theme = useTheme();
  const { t } = useTranslation();

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <View style={styles.content}>
        <MaterialCommunityIcons name="check-circle" size={76} color="#2E7D32" />
        <Text variant="headlineSmall" style={styles.title}>{t('onboarding.applicationUnderReview')}</Text>
        <Text variant="bodyLarge" style={styles.caption}>
          {t('onboarding.applicationReceived', { applicationId: route.params.applicationId })}
        </Text>

        <Card style={styles.card}>
          <Card.Content>
            <Text variant="titleMedium" style={styles.cardTitle}>{t('onboarding.nextSteps')}</Text>
            <Text variant="bodyMedium" style={styles.body}>
              {t('onboarding.nextStepsBody')}
            </Text>
          </Card.Content>
        </Card>

        <Button mode="contained" icon="open-in-new" style={styles.button} onPress={() => { Linking.openURL('https://easywork.ge').catch(() => undefined); }}>
          {t('onboarding.continueWeb')}
        </Button>
        <Button mode="text" onPress={() => navigation.reset({ index: 0, routes: [{ name: 'Workspace' }] })}>{t('onboarding.backToMobileLogin')}</Button>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  title: { color: '#1A1A1A', fontWeight: '700', textAlign: 'center', marginTop: 16 },
  caption: { color: '#5F5F5F', textAlign: 'center', marginTop: 8 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 8, marginVertical: 24, width: '100%' },
  cardTitle: { fontWeight: '700', color: '#1A1A1A', marginBottom: 6 },
  body: { color: '#5F5F5F' },
  button: { borderRadius: 8, width: '100%' },
});
