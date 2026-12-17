import React, { useState } from 'react';
import { View, StyleSheet, ScrollView, TouchableOpacity, Alert } from 'react-native';
import { Text, Card, TextInput, useTheme } from 'react-native-paper';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { AppButton } from '../../components/accessibility/AccessibleControls';
import { useWorkspace } from '../../runtime/WorkspaceContext';
import { useAction, useQuery } from '../../api/hooks';
import { randomId } from '../../api/ids';
import { getShift, listSwapCandidates, requestSwap } from '../../api/schedule';
import { ApiErrorNotice, QueryBoundary } from '../../components/ApiFeedback';
import { dayToDate, formatDay } from '../../utils/dates';

type Props = {
  navigation: any;
  route: { params: { shiftId: string } };
};

export const SwapRequestScreen: React.FC<Props> = ({ navigation, route }) => {
  const theme = useTheme();
  const { t, i18n } = useTranslation();
  const { api } = useWorkspace();
  const { shiftId } = route.params;
  const query = useQuery(async signal => {
    const [shift, candidates] = await Promise.all([getShift(api, shiftId, signal), listSwapCandidates(api, shiftId, signal)]);
    return { shift, candidates };
  }, [api, shiftId]);
  const send = useAction();
  const [selectedShiftId, setSelectedShiftId] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const myShift = query.data?.shift;
  const candidates = query.data?.candidates ?? [];

  const handleSend = async () => {
    if (!selectedShiftId) return;
    const created = await send.run(() => requestSwap(api, { shiftId, receiverShiftId: selectedShiftId, note: note.trim() }, randomId()));
    if (!created) return;
    Alert.alert(t('employee.swap.title'), t('employee.swap.requestSent'));
    navigation.goBack();
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.colors.background }]} edges={['bottom']}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <Text variant="headlineSmall" style={styles.title}>{t('employee.swap.title')}</Text>
        <QueryBoundary loading={query.loading} error={query.error} onRetry={() => query.reload()} hasData={!!query.data}>
          {myShift && <>
            <Card style={styles.myShiftCard} mode="elevated" elevation={1}>
              <Card.Content>
                <Text variant="labelLarge" style={styles.sectionLabel}>{t('employee.swap.yourRequest').toUpperCase()}</Text>
                <View style={styles.shiftInfo}>
                  <View style={styles.shiftBadge}>
                    <Text style={styles.shiftDate}>{dayToDate(myShift.date).getDate()}</Text>
                    <Text style={styles.shiftMonth}>{formatDay(myShift.date, i18n.language, { month: 'short' })}</Text>
                  </View>
                  <View>
                    <Text variant="titleMedium" style={styles.shiftTime}>{myShift.startTime} – {myShift.endTime}</Text>
                    <Text variant="bodySmall" style={styles.muted}>{myShift.locationName}</Text>
                    {myShift.position ? <Text variant="bodySmall" style={styles.muted}>{myShift.position}</Text> : null}
                  </View>
                </View>
              </Card.Content>
            </Card>

            <Card style={styles.colleagueCard} mode="elevated" elevation={1}>
              <Card.Content>
                <Text variant="labelLarge" style={styles.sectionLabel}>{t('employee.swap.selectColleague').toUpperCase()}</Text>
                {candidates.length === 0 ? (
                  <View style={styles.empty}>
                    <MaterialCommunityIcons name="account-off-outline" size={32} color="#BDBDBD" />
                    <Text variant="bodyMedium" style={styles.muted}>{t('employee.swap.noColleagues')}</Text>
                  </View>
                ) : (
                  candidates.map(candidate => {
                    const isSelected = selectedShiftId === candidate.shift.id;
                    return (
                      <TouchableOpacity
                        key={candidate.shift.id}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: isSelected }}
                        accessibilityLabel={`${candidate.name}, ${candidate.shift.startTime} – ${candidate.shift.endTime}`}
                        onPress={() => setSelectedShiftId(candidate.shift.id)}
                        style={[styles.colleagueRow, isSelected && styles.colleagueRowSelected]}>
                        <View style={styles.avatarCircle}>
                          <Text style={styles.avatarText}>{candidate.initials || candidate.name.charAt(0)}</Text>
                        </View>
                        <View style={styles.colleagueInfo}>
                          <Text variant="titleSmall" style={styles.colleagueName}>{candidate.name}</Text>
                          <Text variant="bodySmall" style={styles.muted}>
                            {candidate.shift.startTime} – {candidate.shift.endTime}{candidate.position ? ` · ${candidate.position}` : ''}
                          </Text>
                        </View>
                        <View style={[styles.radio, isSelected && styles.radioSelected]}>
                          {isSelected && <View style={styles.radioDot} />}
                        </View>
                      </TouchableOpacity>
                    );
                  })
                )}
              </Card.Content>
            </Card>

            <Card style={styles.noteCard} mode="elevated" elevation={1}>
              <Card.Content>
                <TextInput label={t('employee.timeOff.noteOptional')} value={note} onChangeText={setNote}
                  mode="outlined" multiline numberOfLines={2} maxLength={500} style={styles.noteInput} />
              </Card.Content>
            </Card>

            <ApiErrorNotice error={send.error} style={styles.notice} />
            <AppButton onPress={handleSend} disabled={!selectedShiftId || send.busy} loading={send.busy} icon="swap-horizontal">
              {t('employee.swap.sendRequest')}
            </AppButton>
          </>}
        </QueryBoundary>
        <View style={styles.bottomSpacer} />
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { padding: 16 },
  title: { fontWeight: '700', color: '#1A1A1A', marginBottom: 16 },
  sectionLabel: { color: '#9E9E9E', letterSpacing: 0, fontSize: 11, marginBottom: 12 },
  myShiftCard: { borderRadius: 16, backgroundColor: '#FFFFFF', marginBottom: 12 },
  shiftInfo: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  shiftBadge: { width: 48, height: 56, borderRadius: 12, backgroundColor: '#E3F2FD', alignItems: 'center', justifyContent: 'center' },
  shiftDate: { fontSize: 20, fontWeight: '700', color: '#1565C0' },
  shiftMonth: { fontSize: 11, color: '#1565C0', fontWeight: '600' },
  shiftTime: { fontWeight: '700' },
  muted: { color: '#5F5F5F' },
  colleagueCard: { borderRadius: 16, backgroundColor: '#FFFFFF', marginBottom: 12 },
  empty: { alignItems: 'center', gap: 8, paddingVertical: 16 },
  colleagueRow: {
    flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderRadius: 12, paddingHorizontal: 8,
    gap: 12, marginBottom: 4, borderWidth: 1.5, borderColor: 'transparent', minHeight: 48,
  },
  colleagueRowSelected: { borderColor: '#1565C0', backgroundColor: '#E3F2FD' },
  avatarCircle: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#1565C0', alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#FFFFFF', fontWeight: '700' },
  colleagueInfo: { flex: 1 },
  colleagueName: { fontWeight: '600' },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: '#BDBDBD', alignItems: 'center', justifyContent: 'center' },
  radioSelected: { borderColor: '#1565C0' },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#1565C0' },
  noteCard: { borderRadius: 16, backgroundColor: '#FFFFFF', marginBottom: 12 },
  noteInput: { backgroundColor: '#FFFFFF' },
  notice: { marginBottom: 12 },
  bottomSpacer: { height: 32 },
});
