import React, { useEffect, useMemo, useState } from 'react';
import { View, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { Text, Snackbar, useTheme, Divider } from 'react-native-paper';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { AppButton } from '../../components/accessibility/AccessibleControls';
import { useWorkspace } from '../../runtime/WorkspaceContext';
import { useAction, useQuery } from '../../api/hooks';
import { Availability, getAvailability, replaceAvailability } from '../../api/schedule';
import { ApiErrorNotice, QueryBoundary } from '../../components/ApiFeedback';
import { addDays, formatDay, localDay, mondayOf } from '../../utils/dates';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { WorkspaceStackParamList } from '../../navigation/types';

type SlotState = 'neutral' | 'confirmed' | 'occupied';
type Props = { navigation: NativeStackNavigationProp<WorkspaceStackParamList, 'ConfirmShiftAvailability'>; route?: { params?: { weekStart?: string } } };

const CELL_CONFIG: Record<SlotState, { bg: string; border: string; icon: string; iconName?: string; iconColor: string }> = {
  neutral: { bg: '#FFFFFF', border: '#E0E0E0', icon: '○', iconColor: '#BDBDBD' },
  confirmed: { bg: '#E8F5E9', border: '#81C784', icon: '✓', iconColor: '#2E7D32' },
  occupied: { bg: '#F5F5F5', border: '#E0E0E0', icon: '', iconName: 'lock', iconColor: '#9E9E9E' },
};

const keyOf = (date: string, slotIndex: number) => `${date}#${slotIndex}`;
const selectedFrom = (availability: Availability) =>
  new Set(availability.slots.filter(slot => slot.state === 'confirmed').map(slot => keyOf(slot.date, slot.slotIndex)));

export const ConfirmShiftAvailabilityScreen: React.FC<Props> = ({ navigation, route }) => {
  const theme = useTheme();
  const { t, i18n } = useTranslation();
  const { api } = useWorkspace();
  const weekStart = route?.params?.weekStart ?? addDays(mondayOf(localDay()), 7);
  const query = useQuery(signal => getAvailability(api, weekStart, signal), [api, weekStart]);
  const save = useAction();
  const availability = query.data;
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState(false);
  const [snack, setSnack] = useState('');
  const [limitSnack, setLimitSnack] = useState(false);

  useEffect(() => {
    if (availability) setSelected(selectedFrom(availability));
  }, [availability]);

  const max = availability?.maxSelections ?? 5;
  const submitted = availability?.status === 'submitted';
  const isLocked = submitted && !editing;
  const slotHeaders = useMemo(() => availability
    ? availability.slots.filter(slot => slot.date === availability.dates[0]) : [], [availability]);
  const stateOf = (date: string, slotIndex: number): SlotState => {
    const slot = availability?.slots.find(item => item.date === date && item.slotIndex === slotIndex);
    if (slot?.state === 'occupied') return 'occupied';
    return selected.has(keyOf(date, slotIndex)) ? 'confirmed' : 'neutral';
  };

  const handleTap = (date: string, slotIndex: number) => {
    if (isLocked || save.busy) return;
    const state = stateOf(date, slotIndex);
    if (state === 'occupied') return;
    if (state === 'neutral' && selected.size >= max) {
      setLimitSnack(true);
      return;
    }
    setSelected(previous => {
      const next = new Set(previous);
      const key = keyOf(date, slotIndex);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  };

  const handleSave = async () => {
    if (!availability) return;
    const wasSubmitted = submitted;
    const slots = [...selected].map(key => {
      const [date, index] = key.split('#');
      return { date, slotIndex: Number(index) };
    });
    const updated = await save.run(() => replaceAvailability(api, weekStart, {
      preferredDays: availability.preferredDays, slots, note: availability.note,
    }));
    if (!updated) return;
    query.setData(updated);
    setEditing(false);
    setSnack(t(wasSubmitted ? 'employee.availability.changesSaved' : 'employee.availability.sentToManager'));
  };

  const formatWeekday = (date: string) => formatDay(date, i18n.language, { weekday: 'short', day: 'numeric' });

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.colors.background }]} edges={['bottom']}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        <Text variant="titleMedium" style={styles.weekTitle}>
          {formatDay(weekStart, i18n.language, { day: 'numeric', month: 'long' })} – {formatDay(addDays(weekStart, 6), i18n.language, { day: 'numeric', month: 'long' })}
        </Text>
        <QueryBoundary loading={query.loading} error={query.error} onRetry={() => query.reload()} hasData={!!availability}>
          {availability && <>
            {isLocked && (
              <View style={[styles.statusBanner, styles.submittedBanner]}>
                <MaterialCommunityIcons name="check-circle" size={18} color="#2E7D32" />
                <Text variant="bodyMedium" style={[styles.bannerText, styles.success]}>{t('employee.availability.submitted')}</Text>
                <AppButton variant="text" compact onPress={() => setEditing(true)} textColor="#1565C0">{t('common.edit')}</AppButton>
              </View>
            )}
            {editing && (
              <View style={[styles.statusBanner, styles.editBanner]}>
                <MaterialCommunityIcons name="pencil" size={18} color="#E65100" />
                <Text variant="bodyMedium" style={[styles.bannerText, styles.warning]}>{t('employee.availability.editMode')}</Text>
              </View>
            )}

            <View style={styles.counterRow}>
              <View style={styles.counterBox}>
                <Text variant="displaySmall" style={[styles.counterNum, selected.size >= max ? styles.success : styles.primary]}>
                  {selected.size}
                </Text>
                <Text variant="bodySmall" style={styles.counterLabel}>
                  {t('employee.availability.selectedCount', { count: selected.size, max })}
                </Text>
              </View>
              <View style={styles.counterDivider} />
              <View style={styles.legendBlock}>
                <Text variant="labelSmall" style={styles.legendTitle}>{t('employee.availability.legendTitle')}</Text>
                {(['neutral', 'confirmed', 'occupied'] as SlotState[]).map(state => {
                  const cfg = CELL_CONFIG[state];
                  return (
                    <View key={state} style={styles.legendRow}>
                      <View style={[styles.legendSwatch, { backgroundColor: cfg.bg, borderColor: cfg.border }]}>
                        {cfg.iconName
                          ? <MaterialCommunityIcons name={cfg.iconName} size={10} color={cfg.iconColor} />
                          : <Text style={[styles.legendIcon, { color: cfg.iconColor }]}>{cfg.icon}</Text>}
                      </View>
                      <Text variant="bodySmall" style={styles.legendLabel}>{t(`employee.availability.status.${state}`)}</Text>
                    </View>
                  );
                })}
                <Text variant="bodySmall" style={styles.tapHint}>{t('employee.availability.tapHint')}</Text>
              </View>
            </View>

            <View style={styles.gridWrapper}>
              <View style={styles.gridHeaderRow}>
                <View style={styles.dayLabelCell} />
                {slotHeaders.map(slot => (
                  <View key={slot.slotIndex} style={styles.slotHeaderCell}>
                    <Text variant="labelSmall" style={styles.slotHeaderLabel}>{t('employee.availability.slotLabel', { number: slot.slotIndex + 1 })}</Text>
                    <Text style={styles.slotHeaderTime}>{slot.startTime}–{slot.endTime}</Text>
                  </View>
                ))}
              </View>
              <Divider />
              {availability.dates.map((day, index) => (
                <View key={day} style={[styles.gridRow, index % 2 === 1 && styles.gridRowAlt]}>
                  <View style={styles.dayLabelCell}>
                    <Text variant="labelMedium" style={styles.dayLabel}>{formatWeekday(day)}</Text>
                  </View>
                  {slotHeaders.map(header => {
                    const state = stateOf(day, header.slotIndex);
                    const cfg = CELL_CONFIG[state];
                    return (
                      <TouchableOpacity
                        key={header.slotIndex}
                        accessibilityRole="checkbox"
                        accessibilityLabel={`${formatWeekday(day)}, ${header.startTime}–${header.endTime}`}
                        accessibilityHint={t(`employee.availability.status.${state}`)}
                        accessibilityState={{ checked: state === 'confirmed', disabled: state === 'occupied' || isLocked }}
                        style={[styles.slotCell, { backgroundColor: cfg.bg, borderColor: cfg.border }, isLocked && styles.slotLocked]}
                        onPress={() => handleTap(day, header.slotIndex)}
                        activeOpacity={state === 'occupied' || isLocked ? 1 : 0.6}>
                        {cfg.iconName
                          ? <MaterialCommunityIcons name={cfg.iconName} size={16} color={cfg.iconColor} />
                          : <Text style={[styles.slotIcon, { color: cfg.iconColor }]}>{cfg.icon}</Text>}
                      </TouchableOpacity>
                    );
                  })}
                </View>
              ))}
            </View>

            {!isLocked && (
              <View style={styles.instructionBox}>
                <Text variant="bodySmall" style={styles.instruction}>{t('employee.availability.toggleInstruction')}</Text>
              </View>
            )}

            <ApiErrorNotice error={save.error} style={styles.notice} />
            <View style={styles.actions}>
              {!submitted && (
                <AppButton onPress={handleSave} loading={save.busy} disabled={save.busy || selected.size === 0} icon="send">
                  {t('employee.availability.submit', { count: selected.size, max })}
                </AppButton>
              )}
              {editing && (
                <AppButton onPress={handleSave} loading={save.busy} disabled={save.busy} icon="content-save">
                  {t('employee.availability.saveChanges')}
                </AppButton>
              )}
              <AppButton variant="secondary" onPress={() => navigation.goBack()} disabled={save.busy}>
                {isLocked ? t('common.close') : t('common.back')}
              </AppButton>
            </View>
          </>}
        </QueryBoundary>
        <View style={styles.bottomSpacer} />
      </ScrollView>
      <Snackbar visible={!!snack} onDismiss={() => setSnack('')} duration={3000}>{snack}</Snackbar>
      <Snackbar visible={limitSnack} onDismiss={() => setLimitSnack(false)} duration={2500} style={styles.limitSnack}>
        {t('employee.availability.maxSelected', { max })}
      </Snackbar>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { paddingBottom: 16 },
  weekTitle: { marginHorizontal: 16, marginTop: 12, fontWeight: '700', color: '#1A1A1A' },
  statusBanner: {
    flexDirection: 'row', alignItems: 'center', marginHorizontal: 16, marginTop: 12, marginBottom: 4,
    borderRadius: 12, padding: 12, gap: 8,
  },
  bannerText: { flex: 1, fontWeight: '600' },
  submittedBanner: { backgroundColor: '#E8F5E9' },
  editBanner: { backgroundColor: '#FFF8E1' },
  success: { color: '#2E7D32' },
  warning: { color: '#E65100' },
  primary: { color: '#1565C0' },
  counterRow: {
    flexDirection: 'row', marginHorizontal: 16, marginTop: 14, marginBottom: 12, backgroundColor: '#FFFFFF',
    borderRadius: 14, elevation: 1, shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 4, padding: 14, gap: 14, alignItems: 'flex-start',
  },
  counterBox: { alignItems: 'center', minWidth: 56 },
  counterNum: { fontWeight: '800', lineHeight: 48 },
  counterLabel: { color: '#5F5F5F', textAlign: 'center', lineHeight: 16 },
  counterDivider: { width: 1, alignSelf: 'stretch', backgroundColor: '#E0E0E0' },
  legendBlock: { flex: 1, gap: 6 },
  legendTitle: { color: '#9E9E9E', marginBottom: 2 },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  legendSwatch: { width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  legendIcon: { fontSize: 10 },
  legendLabel: { color: '#5F5F5F', flex: 1 },
  tapHint: { color: '#9E9E9E', marginTop: 4, fontStyle: 'italic' },
  gridWrapper: {
    marginHorizontal: 16, borderRadius: 14, backgroundColor: '#FFFFFF', elevation: 2, shadowColor: '#000',
    shadowOpacity: 0.06, shadowRadius: 6, overflow: 'hidden', paddingBottom: 6,
  },
  gridHeaderRow: { flexDirection: 'row', paddingVertical: 10, paddingHorizontal: 8, backgroundColor: '#F8F9FA' },
  dayLabelCell: { width: 64, justifyContent: 'center' },
  slotHeaderCell: { flex: 1, alignItems: 'center' },
  slotHeaderLabel: { color: '#1A1A1A', fontWeight: '700' },
  slotHeaderTime: { fontSize: 10, color: '#9E9E9E' },
  gridRow: { flexDirection: 'row', paddingHorizontal: 8, paddingVertical: 6, alignItems: 'center' },
  gridRowAlt: { backgroundColor: '#FAFAFA' },
  dayLabel: { color: '#1A1A1A' },
  slotCell: { flex: 1, minHeight: 44, marginHorizontal: 4, borderRadius: 10, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  slotLocked: { opacity: 0.85 },
  slotIcon: { fontSize: 18, fontWeight: '700' },
  instructionBox: { marginHorizontal: 16, marginTop: 10 },
  instruction: { color: '#757575' },
  notice: { marginHorizontal: 16, marginTop: 12 },
  actions: { marginHorizontal: 16, marginTop: 16, gap: 10 },
  bottomSpacer: { height: 40 },
  limitSnack: { backgroundColor: '#C62828' },
});
