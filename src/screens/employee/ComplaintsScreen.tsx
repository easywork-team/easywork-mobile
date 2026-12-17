import React, { useState } from 'react';
import { View, StyleSheet, ScrollView, TouchableOpacity, RefreshControl } from 'react-native';
import { Text, Card, TextInput, Divider, Snackbar, useTheme } from 'react-native-paper';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { StatusBadge } from '../../components/StatusBadge';
import { AppButton } from '../../components/accessibility/AccessibleControls';
import { useWorkspace } from '../../runtime/WorkspaceContext';
import { useAction, useQuery } from '../../api/hooks';
import { Complaint, ComplaintRecipient, fileComplaint, listComplaintRecipients, listComplaints } from '../../api/briefings';
import { ApiErrorNotice, QueryBoundary, fieldError } from '../../components/ApiFeedback';

type Props = { navigation: any };

const statusVariant = (status: Complaint['status']) => (status === 'resolved' ? 'success' : 'info');

export const ComplaintsScreen: React.FC<Props> = () => {
  const theme = useTheme();
  const { t, i18n } = useTranslation();
  const { api } = useWorkspace();
  const query = useQuery(async signal => {
    const [complaints, recipients] = await Promise.all([listComplaints(api, signal), listComplaintRecipients(api, signal)]);
    return { complaints, recipients };
  }, [api]);
  const submit = useAction();
  const [showForm, setShowForm] = useState(false);
  const [selectedRecipient, setSelectedRecipient] = useState<ComplaintRecipient | null>(null);
  const [text, setText] = useState('');
  const [snack, setSnack] = useState('');
  const complaints = query.data?.complaints ?? [];
  const recipients = query.data?.recipients ?? [];
  const locale = i18n.language;
  const levelLabel = (level: ComplaintRecipient['level']) => t(`employee.complaints.managerLevel.${level}`);

  const closeForm = () => {
    setShowForm(false);
    setText('');
    setSelectedRecipient(null);
    submit.clearError();
  };

  const handleSubmit = async () => {
    if (!selectedRecipient || text.trim().length < 10) return;
    const created = await submit.run(() => fileComplaint(api, { recipientId: selectedRecipient.id, text: text.trim() }));
    if (!created) return;
    query.setData(previous => ({ recipients, complaints: [created, ...(previous?.complaints ?? [])] }));
    closeForm();
    setSnack(t('employee.complaints.submitted'));
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.colors.background }]} edges={['bottom']}>
      <View style={styles.header}>
        <Text variant="headlineSmall" style={styles.title}>{t('employee.complaints.title')}</Text>
        <AppButton compact icon="plus" onPress={() => setShowForm(true)} disabled={!query.data || recipients.length === 0}>
          {t('employee.complaints.fileComplaint')}
        </AppButton>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={query.refreshing} onRefresh={() => query.reload('refresh')} />}>
        <QueryBoundary loading={query.loading} error={query.error} onRetry={() => query.reload()} hasData={!!query.data}>
          {query.data && recipients.length === 0 && (
            <Text variant="bodySmall" style={styles.hint}>{t('employee.complaints.noRecipients')}</Text>
          )}
          {complaints.length === 0 && !showForm && (
            <View style={styles.empty}>
              <MaterialCommunityIcons name="email-outline" size={48} color="#BDBDBD" style={styles.emptyEmoji} />
              <Text variant="titleMedium" style={styles.emptyText}>{t('employee.complaints.emptyTitle')}</Text>
              <Text variant="bodySmall" style={styles.emptyBody}>{t('employee.complaints.emptyBody')}</Text>
            </View>
          )}

          {showForm && (
            <Card style={styles.formCard} mode="elevated" elevation={2}>
              <Card.Content>
                <Text variant="labelLarge" style={styles.sectionLabel}>{t('employee.complaints.recipient')}</Text>
                <Text variant="bodySmall" style={styles.hint}>{t('employee.complaints.recipientHint')}</Text>
                <View style={styles.recipientRow}>
                  {recipients.map(recipient => {
                    const active = selectedRecipient?.id === recipient.id;
                    return (
                      <TouchableOpacity
                        key={recipient.id}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: active }}
                        accessibilityLabel={`${recipient.name}, ${levelLabel(recipient.level)}`}
                        onPress={() => setSelectedRecipient(recipient)}
                        style={[styles.recipientOption, active && styles.recipientOptionActive]}>
                        <View style={styles.recipientAvatar}>
                          <Text style={styles.recipientAvatarText}>{recipient.initials || recipient.name.charAt(0)}</Text>
                        </View>
                        <Text variant="bodySmall" style={[styles.recipientName, active && styles.recipientNameActive]} numberOfLines={1}>
                          {recipient.name}
                        </Text>
                        <Text variant="bodySmall" style={[styles.recipientLevel, active && styles.recipientNameActive]}>{levelLabel(recipient.level)}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
                <Divider style={styles.divider} />
                <Text variant="labelLarge" style={styles.sectionLabel}>{t('employee.complaints.complaintText')}</Text>
                <TextInput value={text} onChangeText={setText} mode="outlined" multiline numberOfLines={4} maxLength={500}
                  placeholder={t('employee.complaints.placeholder')} accessibilityLabel={t('employee.complaints.complaintText')}
                  style={styles.textInput} error={!!fieldError(submit.error, 'text')} />
                <Text variant="bodySmall" style={styles.charCount}>{t('employee.complaints.charCount', { count: text.trim().length })}</Text>
                <ApiErrorNotice error={submit.error} style={styles.notice} />
                <View style={styles.formActions}>
                  <AppButton variant="secondary" onPress={closeForm} disabled={submit.busy}>{t('common.cancel')}</AppButton>
                  <AppButton onPress={handleSubmit} loading={submit.busy}
                    disabled={!selectedRecipient || text.trim().length < 10 || submit.busy} icon="send">
                    {t('common.submit')}
                  </AppButton>
                </View>
              </Card.Content>
            </Card>
          )}

          {complaints.map(complaint => (
            <Card key={complaint.id} style={styles.complaintCard} mode="elevated" elevation={1}>
              <Card.Content>
                <View style={styles.complaintHeader}>
                  <View style={styles.complaintInfo}>
                    <Text variant="bodyMedium" style={styles.complaintText} numberOfLines={3}>{complaint.text}</Text>
                    <Text variant="bodySmall" style={styles.complaintMeta}>
                      {t('employee.complaints.recipientMeta', { name: complaint.recipientName, level: levelLabel(complaint.recipientLevel) })}
                    </Text>
                    {complaint.submittedAt && (
                      <Text variant="bodySmall" style={styles.complaintDate}>
                        {new Date(complaint.submittedAt).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' })}
                      </Text>
                    )}
                  </View>
                  <StatusBadge label={t(`employee.complaints.status.${complaint.status}`)} variant={statusVariant(complaint.status)} />
                </View>
                {complaint.managerNote && (
                  <View style={styles.managerNote}>
                    <Text variant="bodySmall" style={styles.responseLabel}>{t('employee.complaints.managerResponse')}</Text>
                    <Text variant="bodySmall" style={styles.responseText}>{complaint.managerNote}</Text>
                  </View>
                )}
              </Card.Content>
            </Card>
          ))}
        </QueryBoundary>
        <View style={styles.bottomSpacer} />
      </ScrollView>

      <Snackbar visible={!!snack} onDismiss={() => setSnack('')} duration={3000}>{snack}</Snackbar>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingTop: 16, paddingBottom: 8, gap: 12 },
  title: { fontWeight: '700', color: '#1A1A1A', flex: 1 },
  scroll: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16 },
  empty: { alignItems: 'center', paddingTop: 80, paddingHorizontal: 32 },
  emptyEmoji: { marginBottom: 16 },
  emptyText: { fontWeight: '600', color: '#1A1A1A', marginBottom: 8, textAlign: 'center' },
  emptyBody: { color: '#5F5F5F', textAlign: 'center' },
  formCard: { borderRadius: 16, backgroundColor: '#FFFFFF', marginBottom: 12 },
  sectionLabel: { color: '#9E9E9E', letterSpacing: 0, fontSize: 11, marginBottom: 8 },
  hint: { color: '#9E9E9E', marginBottom: 12 },
  recipientRow: { flexDirection: 'row', gap: 10, flexWrap: 'wrap', marginBottom: 8 },
  recipientOption: {
    alignItems: 'center', paddingVertical: 10, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1.5,
    borderColor: '#E0E0E0', backgroundColor: '#F5F5F5', minWidth: 90, maxWidth: 160,
  },
  recipientOptionActive: { borderColor: '#1565C0', backgroundColor: '#E3F2FD' },
  recipientAvatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#1565C0', alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  recipientAvatarText: { color: '#FFFFFF', fontWeight: '700' },
  recipientName: { color: '#1A1A1A', fontWeight: '600', fontSize: 12 },
  recipientNameActive: { color: '#1565C0' },
  recipientLevel: { color: '#9E9E9E', fontSize: 10, textAlign: 'center' },
  divider: { marginVertical: 16 },
  textInput: { backgroundColor: '#FFFFFF', marginBottom: 4 },
  charCount: { color: '#9E9E9E', textAlign: 'right', marginBottom: 16 },
  notice: { marginBottom: 12 },
  formActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, flexWrap: 'wrap' },
  complaintCard: { borderRadius: 16, backgroundColor: '#FFFFFF', marginBottom: 10 },
  complaintHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  complaintInfo: { flex: 1 },
  complaintText: { fontWeight: '600', color: '#1A1A1A', marginBottom: 4 },
  complaintMeta: { color: '#5F5F5F', marginBottom: 2 },
  complaintDate: { color: '#9E9E9E' },
  managerNote: { backgroundColor: '#E3F2FD', borderRadius: 8, padding: 10, marginTop: 10 },
  responseLabel: { color: '#1565C0', fontWeight: '600', marginBottom: 2 },
  responseText: { color: '#5F5F5F' },
  bottomSpacer: { height: 32 },
});
