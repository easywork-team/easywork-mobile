import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet } from 'react-native';
import { Checkbox, Dialog, Portal, Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { AppButton } from './accessibility/AccessibleControls';
import { FormTextInput } from './forms/FormTextInput';
import { ApiErrorNotice } from './ApiFeedback';
import { useAction } from '../api/hooks';
import { randomId } from '../api/ids';
import { decideTimesheet, Shift } from '../api/schedule';
import { TenantRequester } from '../api/tenantScope';
import { validateNotes, validateRequiredNoteForm, validationResultToMessage } from '../utils/validation';

export type DecisionTarget = {
  shiftId: string;
  decision: 'approve' | 'reject';
  /** Overtime still to acknowledge (flag present, not yet acknowledged). */
  overtimeMinutes: number;
};

/** Minutes of overtime a manager must acknowledge before approving, or 0. */
export const overtimeToAcknowledge = (timesheet: { flags: string[]; overtimeAcknowledged: boolean; overtimeMinutes: number }) =>
  timesheet.flags.includes('overtime') && !timesheet.overtimeAcknowledged ? Math.max(timesheet.overtimeMinutes, 1) : 0;

/**
 * Approve (optional note, overtime acknowledgment when flagged) or reject
 * (reason of at least five characters) one timesheet. One Idempotency-Key per
 * attempt, reused on retry, so a lost response never decides twice.
 */
export function TimesheetDecisionDialog({ api, target, onDismiss, onDecided }: {
  api: TenantRequester;
  target: DecisionTarget | null;
  onDismiss: () => void;
  onDecided: (shift: Shift, decision: 'approve' | 'reject') => void;
}) {
  const { t } = useTranslation();
  const [note, setNote] = useState('');
  const [acknowledged, setAcknowledged] = useState(false);
  const [touched, setTouched] = useState(false);
  const action = useAction();
  const key = useRef<string | null>(null);
  const { clearError } = action;

  useEffect(() => {
    setNote(''); setAcknowledged(false); setTouched(false); clearError();
    key.current = null;
  }, [target?.shiftId, target?.decision, clearError]);

  if (!target) return null;
  const reject = target.decision === 'reject';
  const noteCheck = reject ? validateRequiredNoteForm({ note }, 5).note : validateNotes(note, { maxLength: 500 });
  const needsAck = !reject && target.overtimeMinutes > 0;
  const canSubmit = noteCheck.valid && (!needsAck || acknowledged) && !action.busy;

  const submit = async () => {
    setTouched(true);
    if (!canSubmit) return;
    key.current ??= randomId();
    const shift = await action.run(() => decideTimesheet(api, target.shiftId, {
      decision: target.decision,
      ...(note.trim() ? { note: note.trim() } : {}),
      ...(needsAck ? { overtimeAcknowledged: true } : {}),
    }, key.current!));
    if (!shift) return;
    key.current = null;
    onDecided(shift, target.decision);
  };

  return (
    <Portal>
      <Dialog visible onDismiss={action.busy ? undefined : onDismiss}>
        <Dialog.Title>{reject ? t('manager.approvals.rejectDialogTitle') : t('manager.approvals.approveDialogTitle')}</Dialog.Title>
        <Dialog.Content>
          {needsAck && (
            <>
              <Text variant="bodySmall" style={styles.overtime}>{t('manager.timesheet.confirmOvertimeBeforeApproval', { count: target.overtimeMinutes })}</Text>
              <Checkbox.Item label={t('manager.timesheet.confirmOvertime')} status={acknowledged ? 'checked' : 'unchecked'}
                onPress={() => setAcknowledged(value => !value)} mode="android" position="leading" />
            </>
          )}
          <FormTextInput label={reject ? t('manager.approvals.requiredReason') : t('manager.approvals.optionalNote')}
            accessibilityLabel={reject ? t('manager.approvals.requiredReason') : t('manager.approvals.optionalNote')}
            value={note} onChangeText={setNote} onBlur={() => setTouched(true)} multiline numberOfLines={3} maxLength={500}
            errorText={touched || note ? validationResultToMessage(noteCheck) : undefined} />
          <ApiErrorNotice error={action.error} style={styles.error} />
        </Dialog.Content>
        <Dialog.Actions>
          <AppButton variant="text" onPress={onDismiss} disabled={action.busy}>{t('common.cancel')}</AppButton>
          <AppButton variant={reject ? 'destructive' : 'primary'} onPress={submit} loading={action.busy} disabled={!canSubmit}>
            {reject ? t('manager.approvals.reject') : t('manager.approvals.approve')}
          </AppButton>
        </Dialog.Actions>
      </Dialog>
    </Portal>
  );
}

const styles = StyleSheet.create({
  overtime: { color: '#E65100', marginBottom: 4 },
  error: { marginTop: 8 },
});
