import React, { useState } from 'react';
import { View, StyleSheet, Share, RefreshControl } from 'react-native';
import { Text, Dialog, Portal, Snackbar } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { FormTextInput } from '../../components/forms/FormTextInput';
import { ApiErrorNotice, QueryBoundary, fieldError } from '../../components/ApiFeedback';
import { normalizePhone, validateInviteForm, validateRequired, validationResultToMessage } from '../../utils/validation';
import { AccessibleActionRow, AccessibleChip, AppButton, DecorativeIcon } from '../../components/accessibility/AccessibleControls';
import { EmptyState, Screen, ScreenHeader, ScreenScrollView } from '../../ui';
import { useAction, useQuery } from '../../api/hooks';
import { listShifts, Shift } from '../../api/schedule';
import { listStaffAdjustments } from '../../api/payroll';
import { createInvitation, createStaffRequest, listStaff, PAY_TYPES, PayOffer, PayType } from '../../api/staff';
import { useWorkspace } from '../../runtime/WorkspaceContext';
import { addDays, localDay } from '../../utils/dates';
import { monthRange } from '../../utils/money';

type Props = { navigation: any };
type DateFilter = 'today' | 'week' | 'all';

const AVATAR_COLORS = ['#1565C0', '#2E7D32', '#6A1B9A', '#E65100', '#00695C'];
const avatarColor = (id: string) => AVATAR_COLORS[id.charCodeAt(id.length - 1) % AVATAR_COLORS.length];
const shiftStatusBg = (status: string) => ({ active: '#E3F2FD', pending_approval: '#FFF8E1', approved: '#E8F5E9' } as Record<string, string>)[status] ?? '#F5F5F5';
const shiftStatusTextColor = (status: string) => ({ active: '#1565C0', pending_approval: '#E65100', approved: '#2E7D32' } as Record<string, string>)[status] ?? '#757575';

const shiftRange = (filter: DateFilter, today: string) =>
  filter === 'today' ? { from: today, to: today } : filter === 'week' ? { from: today, to: addDays(today, 6) } : { from: addDays(today, -30), to: addDays(today, 14) };

/** The shift to show for a person: today's, the next one this week, or the most recent one. */
function pickShift(shifts: Shift[], membershipId: string, filter: DateFilter): Shift | undefined {
  const own = shifts.filter(shift => shift.membershipId === membershipId).sort((a, b) => `${a.date}${a.startTime}`.localeCompare(`${b.date}${b.startTime}`));
  return filter === 'all' ? own[own.length - 1] : own[0];
}

/**
 * Staff list for managers (their locations' employees) and owners (employees
 * and managers). Managers request a hire from the owner; an owner invites
 * directly and shares the invitation link from the device.
 */
export const ManagerEmployeesScreen: React.FC<Props> = ({ navigation }) => {
  const { t } = useTranslation();
  const { api, tenant } = useWorkspace();
  const isOwner = tenant.role === 'owner';
  const today = localDay();
  const [dateFilter, setDateFilter] = useState<DateFilter>('today');
  const [showHire, setShowHire] = useState(false);
  const [inviteType, setInviteType] = useState<'email' | 'phone'>('email');
  const [name, setName] = useState('');
  const [inviteValue, setInviteValue] = useState('');
  const [comment, setComment] = useState('');
  const [rate, setRate] = useState('');
  const [payType, setPayType] = useState<PayType>('hourly');
  const [locationId, setLocationId] = useState(tenant.locations[0]?.id);
  const [submitted, setSubmitted] = useState(false);
  const [snack, setSnack] = useState('');
  const hire = useAction();

  const staff = useQuery(async signal => {
    const people = await listStaff(api, isOwner ? {} : { role: 'employee' }, signal);
    return people.filter(person => person.role === 'employee' || (isOwner && person.role === 'manager'));
  }, [api, isOwner]);
  const range = shiftRange(dateFilter, today);
  const month = monthRange(today);
  const extras = useQuery(async signal => {
    const [shifts, penalties] = await Promise.all([
      listShifts(api, range, signal),
      listStaffAdjustments(api, { kind: 'penalty', ...month }, signal),
    ]);
    const penaltyCount = new Map<string, number>();
    penalties.items.forEach(item => penaltyCount.set(item.membershipId, (penaltyCount.get(item.membershipId) ?? 0) + 1));
    return { shifts, penaltyCount };
  }, [api, range.from, range.to, month.from]);

  const inviteErrors = validateInviteForm({ type: inviteType, value: inviteValue, comment });
  const nameError = validateRequired(name);
  const amount = Number(rate.replace(',', '.'));
  // Hourly: a rate up to ₾10,000/h. Fixed: a monthly salary up to ₾1,000,000 and no hourly rate.
  const rateValid = rate.trim() !== '' && Number.isFinite(amount) && amount > 0 && amount <= (payType === 'fixed' ? 1_000_000 : 10_000);
  const offer: PayOffer = payType === 'fixed' ? { payType: 'fixed', monthlySalary: amount } : { payType: 'hourly', hourlyRate: amount };
  const canSubmit = nameError.valid && inviteErrors.value.valid && inviteErrors.comment.valid && rateValid && !!locationId && !hire.busy;
  const show = (result: Parameters<typeof validationResultToMessage>[0], value: string) => (submitted || value ? validationResultToMessage(result) : undefined);
  const amountServerError = fieldError(hire.error, payType === 'fixed' ? 'monthlySalary' : 'hourlyRate') ?? fieldError(hire.error, 'payType');

  const resetHire = () => { setName(''); setInviteValue(''); setComment(''); setRate(''); setPayType('hourly'); setSubmitted(false); hire.clearError(); };
  const handleSubmit = async () => {
    setSubmitted(true);
    if (!canSubmit || !locationId) return;
    const contact = inviteType === 'email' ? { email: inviteValue.trim() } : { phone: normalizePhone(inviteValue) };
    if (isOwner) {
      const invitation = await hire.run(() => createInvitation(api, { role: 'employee', name: name.trim(), locationId, ...offer, ...contact }));
      if (!invitation) return;
      setShowHire(false); resetHire();
      setSnack(t('manager.employees.invitationCreated'));
      Share.share({ message: t('manager.employees.inviteMessage', { organization: tenant.organizationName, url: invitation.url }), url: invitation.url })
        .catch(() => setSnack(t('manager.employees.shareFailed', { url: invitation.url })));
      return;
    }
    const request = await hire.run(() => createStaffRequest(api, {
      type: 'hire', candidateName: name.trim(), locationId, ...offer, comment: comment.trim(),
      ...(inviteType === 'email' ? { candidateEmail: inviteValue.trim() } : { candidatePhone: normalizePhone(inviteValue) }),
    }));
    if (!request) return;
    setShowHire(false); resetHire();
    setSnack(t('manager.employees.addRequestSent'));
  };

  const people = staff.data ?? [];
  return (
    <Screen style={styles.container}>
      <ScreenHeader title={t('manager.employees.title')} titleStyle={styles.title} style={styles.header}
        right={(
          <View style={styles.headerActions}>
            {isOwner && (
              <AppButton variant="secondary" compact icon="account-tie" onPress={() => navigation.navigate('ManagerAssignment')}>
                {t('manager.employees.managers')}
              </AppButton>
            )}
            <AppButton variant="secondary" compact icon="account-plus" disabled={tenant.locations.length === 0} onPress={() => { resetHire(); setShowHire(true); }}>
              {t('manager.employees.add')}
            </AppButton>
          </View>
        )} />

      <View style={styles.filterRow}>
        {(['today', 'week', 'all'] as const).map(filter => (
          <AccessibleChip key={filter} selected={dateFilter === filter} onPress={() => setDateFilter(filter)}>
            {t(`manager.employees.filter.${filter}`)}
          </AccessibleChip>
        ))}
      </View>

      <ScreenScrollView contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={staff.refreshing} onRefresh={() => { staff.reload('refresh'); extras.reload('refresh'); }} />}>
        {extras.error ? <ApiErrorNotice error={extras.error} onRetry={() => extras.reload()} style={styles.notice} /> : null}
        <QueryBoundary loading={staff.loading} error={staff.error} onRetry={() => staff.reload()} hasData={!!staff.data}>
          {staff.data && people.length === 0 && <EmptyState icon="account-group" style={styles.empty} title={t('manager.employees.empty')} />}
          {people.map(person => {
            const shift = extras.data ? pickShift(extras.data.shifts, person.id, dateFilter) : undefined;
            const penaltyCount = extras.data?.penaltyCount.get(person.id) ?? 0;
            const subtitle = [person.position ?? (person.role === 'manager' ? t('settings.managerRole') : null), person.locationName].filter(Boolean).join(' · ') || '—';
            return (
              <AccessibleActionRow key={person.id}
                accessibilityLabel={`${person.name}, ${subtitle}, ${shift ? t(`employee.shift.status.${shift.status}`) : t('manager.employees.noShift')}`}
                accessibilityHint={t('accessibility.hints.openEmployeeDetails')}
                onPress={() => navigation.navigate('EmployeeDetailManager', { employeeId: person.id })}>
                <View style={styles.empCard}>
                  <View style={[styles.avatar, { backgroundColor: avatarColor(person.id) }]}><Text style={styles.avatarText}>{person.initials || person.name.charAt(0)}</Text></View>
                  <View style={styles.empInfo}>
                    <Text variant="titleSmall" style={styles.empName}>{person.name}</Text>
                    <Text variant="bodySmall" style={styles.empSub}>{subtitle}</Text>
                    <View style={styles.badgeRow}>
                      {shift ? (
                        <View style={[styles.badge, { backgroundColor: shiftStatusBg(shift.status) }]}>
                          <Text style={[styles.badgeText, { color: shiftStatusTextColor(shift.status) }]}>
                            {shift.startTime}–{shift.endTime} · {t(`employee.shift.status.${shift.status}`)}
                          </Text>
                        </View>
                      ) : (
                        <View style={[styles.badge, styles.badgeMuted]}><Text style={[styles.badgeText, styles.badgeMutedText]}>{t('manager.employees.noShift')}</Text></View>
                      )}
                      {person.status === 'onboarding' && (
                        <View style={[styles.badge, styles.badgeWarn]}><Text style={[styles.badgeText, styles.badgeWarnText]}>{t('manager.employees.onboarding')}</Text></View>
                      )}
                      {person.status === 'onboarding' && person.payoutTermsAcceptedAt === null && (
                        <View style={[styles.badge, styles.badgeWarn]}><Text style={[styles.badgeText, styles.badgeWarnText]}>{t('manager.employees.termsNotAccepted')}</Text></View>
                      )}
                      {!person.hasIban && (
                        <View style={[styles.badge, styles.badgeError]}><Text style={[styles.badgeText, styles.badgeErrorText]}>{t('owner.payroll.noIban')}</Text></View>
                      )}
                      {penaltyCount > 0 && (
                        <View style={[styles.badge, styles.badgeError, styles.badgeIcon]}>
                          <DecorativeIcon name="alert" size={12} color="#C62828" />
                          <Text style={[styles.badgeText, styles.badgeErrorText]}>{penaltyCount}</Text>
                        </View>
                      )}
                    </View>
                  </View>
                  <Text style={styles.arrow}>›</Text>
                </View>
              </AccessibleActionRow>
            );
          })}
        </QueryBoundary>
        <View style={styles.spacer} />
      </ScreenScrollView>

      <Portal>
        <Dialog visible={showHire} onDismiss={hire.busy ? undefined : () => setShowHire(false)}>
          <Dialog.Title>{isOwner ? t('manager.employees.addEmployee') : t('manager.employees.requestAddEmployee')}</Dialog.Title>
          <Dialog.ScrollArea style={styles.dialogArea}>
            <ScreenScrollView>
              <Text variant="bodySmall" style={styles.dialogHint}>{isOwner ? t('manager.employees.ownerInviteHint') : t('manager.employees.managerInviteHint')}</Text>
              <FormTextInput label={t('manager.employees.candidateName')} value={name} onChangeText={setName} style={styles.field}
                errorText={show(nameError, name) ?? fieldError(hire.error, isOwner ? 'name' : 'candidateName')} />
              <View style={styles.toggleRow}>
                <AccessibleChip selected={inviteType === 'email'} onPress={() => setInviteType('email')}>{t('common.email')}</AccessibleChip>
                <AccessibleChip selected={inviteType === 'phone'} onPress={() => setInviteType('phone')}>{t('common.phone')}</AccessibleChip>
              </View>
              <FormTextInput label={inviteType === 'email' ? t('manager.employees.emailAddress') : t('manager.employees.phoneNumber')}
                value={inviteValue} onChangeText={setInviteValue} keyboardType={inviteType === 'email' ? 'email-address' : 'phone-pad'}
                autoCapitalize="none" style={styles.field} errorText={show(inviteErrors.value, inviteValue)} />
              <Text variant="bodySmall" style={styles.dialogHint}>{t('manager.employees.payType')}</Text>
              <View style={styles.toggleRow}>
                {PAY_TYPES.map(type => (
                  <AccessibleChip key={type} selected={payType === type} onPress={() => setPayType(type)}>{t(`manager.employees.payTypes.${type}`)}</AccessibleChip>
                ))}
              </View>
              <FormTextInput label={payType === 'fixed' ? t('manager.employees.monthlySalary') : t('manager.employees.hourlyRate')}
                value={rate} onChangeText={setRate} keyboardType="decimal-pad" style={styles.field}
                helperText={payType === 'fixed' ? t('manager.employees.monthlySalaryHint') : undefined}
                errorText={(submitted || rate) && !rateValid
                  ? t(payType === 'fixed' ? 'manager.employees.monthlySalaryInvalid' : 'manager.employees.hourlyRateInvalid') : amountServerError} />
              {tenant.locations.length > 1 && <>
                <Text variant="bodySmall" style={styles.dialogHint}>{t('manager.employees.location')}</Text>
                <View style={styles.toggleRow}>
                  {tenant.locations.map(location => (
                    <AccessibleChip key={location.id} selected={locationId === location.id} onPress={() => setLocationId(location.id)}>{location.name}</AccessibleChip>
                  ))}
                </View>
              </>}
              {!isOwner && (
                <FormTextInput label={t('manager.employees.commentOptional')} value={comment} onChangeText={setComment} multiline numberOfLines={2}
                  maxLength={500} errorText={show(inviteErrors.comment, comment)} />
              )}
              <ApiErrorNotice error={hire.error} style={styles.field} />
            </ScreenScrollView>
          </Dialog.ScrollArea>
          <Dialog.Actions>
            <AppButton variant="text" onPress={() => setShowHire(false)} disabled={hire.busy}>{t('common.cancel')}</AppButton>
            <AppButton variant="text" onPress={handleSubmit} loading={hire.busy} disabled={!canSubmit}>
              {isOwner ? t('manager.employees.createInvitation') : t('common.submit')}
            </AppButton>
          </Dialog.Actions>
        </Dialog>
      </Portal>

      <Snackbar visible={!!snack} onDismiss={() => setSnack('')} duration={3000}>{snack}</Snackbar>
    </Screen>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingTop: 16, paddingBottom: 8, gap: 12 },
  headerActions: { flexDirection: 'row', gap: 8 },
  title: { fontWeight: '700', color: '#1A1A1A', flex: 1 },
  filterRow: { flexDirection: 'row', paddingHorizontal: 16, gap: 8, paddingBottom: 8, flexWrap: 'wrap' },
  scroll: { paddingHorizontal: 16, paddingTop: 4 },
  notice: { marginBottom: 8 },
  empty: { paddingVertical: 48 },
  empCard: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFFFFF', borderRadius: 14, padding: 14, marginBottom: 10, gap: 12,
    elevation: 1, shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 4,
  },
  avatar: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#FFFFFF', fontWeight: '700', fontSize: 16 },
  empInfo: { flex: 1 },
  empName: { fontWeight: '700', color: '#1A1A1A' },
  empSub: { color: '#5F5F5F', marginBottom: 4 },
  badgeRow: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  badge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8 },
  badgeIcon: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  badgeText: { fontSize: 11, fontWeight: '600' },
  badgeMuted: { backgroundColor: '#F5F5F5' },
  badgeMutedText: { color: '#9E9E9E' },
  badgeWarn: { backgroundColor: '#FFF8E1' },
  badgeWarnText: { color: '#E65100' },
  badgeError: { backgroundColor: '#FFEBEE' },
  badgeErrorText: { color: '#C62828' },
  arrow: { fontSize: 24, color: '#BDBDBD' },
  dialogArea: { maxHeight: 460, paddingHorizontal: 24 },
  dialogHint: { color: '#5F5F5F', marginBottom: 12, marginTop: 8 },
  field: { marginBottom: 10 },
  toggleRow: { flexDirection: 'row', gap: 8, marginBottom: 12, flexWrap: 'wrap' },
  spacer: { height: 40 },
});
