import React from 'react';
import { View, StyleSheet, ScrollView } from 'react-native';
import { Text, Card, List, Divider, useTheme } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { useTranslation } from 'react-i18next';
import { LanguageSelector } from '../../components/LanguageSelector';
import { AppButton } from '../../components/accessibility/AccessibleControls';
import { useWorkspace } from '../../runtime/WorkspaceContext';
import { awaitingPayoutTerms } from '../../api/users';

type Props = { navigation: any };

const Arrow = () => <Text style={styles.arrow}>›</Text>;
const iconFor = (icon: string) => (props: { color: string; style?: object }) => <List.Icon {...props} icon={icon} />;

/** Profile tab for every role: identity, organization and account actions from `/users/me`. */
export const ProfileScreen: React.FC<Props> = ({ navigation }) => {
  const theme = useTheme();
  const { t } = useTranslation();
  const { user, tenant, switchOrganization, signOut } = useWorkspace();
  const isEmployee = tenant.role === 'employee';
  const roleLabel = tenant.role === 'owner' ? t('settings.ownerRole') : tenant.role === 'manager' ? t('settings.managerRole')
    : tenant.position ?? t('onboarding.employee');
  const locationLabel = tenant.role === 'owner'
    ? t('settings.locationsCount', { count: tenant.locations.length })
    : tenant.locations.map(location => location.name).join(', ');
  const field = (title: string | null, description: string, icon: string, mono = false) => (
    <List.Item title={title || t('common.notProvided')} description={description}
      left={iconFor(icon)} titleStyle={[styles.listTitle, mono && styles.mono]} />
  );
  const link = (title: string, icon: string, onPress: () => void, hint?: string) => (
    <List.Item title={title} left={iconFor(icon)} right={Arrow} onPress={onPress}
      accessibilityRole="button" accessibilityHint={hint} titleStyle={styles.listTitle} />
  );

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        <View style={styles.avatarSection}>
          <View style={[styles.avatarCircle, tenant.role === 'manager' && styles.managerAvatar, tenant.role === 'owner' && styles.ownerAvatar]}>
            <Text style={styles.avatarText}>{user.initials || user.displayName.charAt(0)}</Text>
          </View>
          <Text variant="headlineSmall" style={styles.name}>{user.displayName}</Text>
          <Text variant="bodyMedium" style={styles.role}>{roleLabel} · {tenant.organizationName}</Text>
          {locationLabel ? (
            <View style={styles.locationRow}>
              <MaterialCommunityIcons name="map-marker" size={14} color="#9E9E9E" />
              <Text variant="bodySmall" style={styles.location}>{locationLabel}</Text>
            </View>
          ) : null}
        </View>

        {awaitingPayoutTerms(user) && (
          <Card style={[styles.card, styles.termsCard]} mode="elevated" elevation={1}>
            <Card.Content>
              <Text variant="titleSmall" style={styles.termsTitle}>{t('payoutTerms.promptTitle')}</Text>
              <Text variant="bodySmall" style={styles.termsBody}>{t('payoutTerms.promptBody')}</Text>
              <AppButton compact icon="file-sign" onPress={() => navigation.navigate('AccountSettings')} style={styles.termsButton}>
                {t('payoutTerms.review')}
              </AppButton>
            </Card.Content>
          </Card>
        )}

        <Card style={styles.card} mode="elevated" elevation={1}>
          <Card.Content>
            <Text variant="labelLarge" style={styles.sectionLabel}>{t('settings.settings').toUpperCase()}</Text>
            <LanguageSelector showHint />
            <Divider />
            {link(t('settings.accountSettings'), 'account-cog', () => navigation.navigate('AccountSettings'))}
            {user.memberships.length > 1 && <>
              <Divider />
              {link(t('tenantRecords.chooseOrganization'), 'domain', switchOrganization)}
            </>}
          </Card.Content>
        </Card>

        <Card style={styles.card} mode="elevated" elevation={1}>
          <Card.Content>
            <Text variant="labelLarge" style={styles.sectionLabel}>{t('settings.personalData').toUpperCase()}</Text>
            {field(user.displayName, t('settings.fullName'), 'account')}
            <Divider />
            {field(user.residence, t('settings.residence'), 'home')}
            <Divider />
            {field(user.identificationNumberMasked, t('settings.passportNumber'), 'card-account-details', true)}
          </Card.Content>
        </Card>

        <Card style={styles.card} mode="elevated" elevation={1}>
          <Card.Content>
            <Text variant="labelLarge" style={styles.sectionLabel}>{t('settings.contactInfo').toUpperCase()}</Text>
            {field(user.email, t('common.email'), 'email')}
            <Divider />
            {field(user.phone, t('common.phone'), 'phone')}
          </Card.Content>
        </Card>

        {isEmployee && (
          <Card style={styles.card} mode="elevated" elevation={1}>
            <Card.Content>
              <Text variant="labelLarge" style={styles.sectionLabel}>{t('settings.paymentInfo').toUpperCase()}</Text>
              {field(`${t('common.currency')}${tenant.hourlyRate.toFixed(2)}/${t('common.hour')}`, t('settings.hourlyRate'), 'cash')}
              <Divider />
              {field(user.ibanMasked, 'IBAN', 'bank', true)}
            </Card.Content>
          </Card>
        )}

        <Card style={styles.card} mode="elevated" elevation={1}>
          <Card.Content>
            <Text variant="labelLarge" style={styles.sectionLabel}>{(isEmployee ? t('settings.actions') : t('settings.management')).toUpperCase()}</Text>
            {isEmployee && <>
              {link(t('settings.complaints'), 'email-send', () => navigation.navigate('Complaints'))}
              <Divider />
              {link(t('settings.requests'), 'file-document-edit', () => navigation.navigate('Requests'))}
              <Divider />
              {link(t('settings.rateHistory'), 'chart-line', () => navigation.navigate('EarningsTab'), t('settings.rateHistoryHint'))}
              <Divider />
            </>}
            {tenant.role === 'manager' && <>
              {link(t('manager.home.cashRequest'), 'cash', () => navigation.navigate('CashRequest'))}
              <Divider />
              {link(t('manager.lateArrivals.title'), 'clock-alert', () => navigation.navigate('LateArrivals'))}
              <Divider />
            </>}
            {tenant.role === 'owner' && <>
              {link(t('settings.userManagement'), 'account-group', () => navigation.navigate('ManagerAssignment'), t('settings.userManagementHint'))}
              <Divider />
              {link(t('owner.payroll.title'), 'credit-card', () => navigation.navigate('PayrollSummary'))}
              <Divider />
            </>}
            {link(t('settings.notifications'), 'bell', () => navigation.navigate('NotificationCenter'))}
          </Card.Content>
        </Card>

        <AppButton variant="destructive" onPress={signOut} style={styles.logoutBtn} icon="logout">
          {t('settings.logout')}
        </AppButton>
        <View style={styles.bottomSpacer} />
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { paddingBottom: 16 },
  avatarSection: { alignItems: 'center', paddingTop: 32, paddingBottom: 24 },
  avatarCircle: { width: 88, height: 88, borderRadius: 44, backgroundColor: '#1565C0', alignItems: 'center', justifyContent: 'center', marginBottom: 12, elevation: 4 },
  managerAvatar: { backgroundColor: '#0277BD' },
  ownerAvatar: { backgroundColor: '#00838F' },
  avatarText: { color: '#FFFFFF', fontSize: 32, fontWeight: '700' },
  name: { fontWeight: '700', color: '#1A1A1A', textAlign: 'center' },
  role: { color: '#5F5F5F', marginTop: 4, textAlign: 'center' },
  locationRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  location: { color: '#9E9E9E' },
  card: { marginHorizontal: 16, marginVertical: 6, borderRadius: 8, backgroundColor: '#FFFFFF' },
  sectionLabel: { color: '#9E9E9E', letterSpacing: 0, fontSize: 11, marginBottom: 8 },
  listTitle: { color: '#1A1A1A', fontWeight: '500' },
  mono: { fontFamily: 'monospace' },
  arrow: { fontSize: 20, color: '#BDBDBD', alignSelf: 'center' },
  logoutBtn: { marginHorizontal: 16, marginTop: 16 },
  termsCard: { backgroundColor: '#FFF3E0' },
  termsTitle: { color: '#E65100', fontWeight: '700' },
  termsBody: { color: '#5F5F5F', marginTop: 4 },
  termsButton: { alignSelf: 'flex-start', marginTop: 8 },
  bottomSpacer: { height: 32 },
});
