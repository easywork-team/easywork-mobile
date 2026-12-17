import React, { useState } from 'react';
import { View, StyleSheet, ScrollView, RefreshControl } from 'react-native';
import { Text, Dialog, Portal, RadioButton, Snackbar, useTheme } from 'react-native-paper';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { AccessibleActionRow, AppButton, DecorativeIcon } from '../../components/accessibility/AccessibleControls';
import { ApiErrorNotice, QueryBoundary } from '../../components/ApiFeedback';
import { useAction, useQuery } from '../../api/hooks';
import { assignLocationManager, listLocations, listStaff, Location } from '../../api/staff';
import { useWorkspace } from '../../runtime/WorkspaceContext';

const AVATAR_COLORS = ['#1565C0', '#2E7D32', '#6A1B9A', '#E65100', '#00695C'];
const avatarColor = (id: string) => AVATAR_COLORS[id.charCodeAt(id.length - 1) % AVATAR_COLORS.length];
const NONE = '';

/** Owner: one responsible manager per location (`PATCH /locations/:id { managerId }`). */
export const ManagerAssignmentScreen: React.FC = () => {
  const theme = useTheme();
  const { t } = useTranslation();
  const { api } = useWorkspace();
  const query = useQuery(async signal => {
    const [locations, managers] = await Promise.all([listLocations(api, signal), listStaff(api, { role: 'manager' }, signal)]);
    return { locations, managers: managers.filter(manager => manager.status !== 'inactive') };
  }, [api]);
  const save = useAction();
  const [editing, setEditing] = useState<Location | null>(null);
  const [selected, setSelected] = useState(NONE);
  const [snack, setSnack] = useState('');
  const locations = query.data?.locations ?? [];
  const managers = query.data?.managers ?? [];

  const openDialog = (location: Location) => { save.clearError(); setSelected(location.managerId ?? NONE); setEditing(location); };
  const handleSave = async () => {
    if (!editing) return;
    const updated = await save.run(() => assignLocationManager(api, editing.id, selected || null));
    if (!updated) return;
    query.setData(previous => ({ managers, ...previous, locations: (previous?.locations ?? []).map(item => (item.id === updated.id ? updated : item)) }));
    setEditing(null);
    setSnack(updated.managerName
      ? t('owner.managerAssignment.assignedSnack', { manager: updated.managerName, location: updated.name })
      : t('owner.managerAssignment.clearedSnack', { location: updated.name }));
  };

  return (
    <SafeAreaView edges={['bottom', 'left', 'right']} style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={query.refreshing} onRefresh={() => query.reload('refresh')} />}>
        <Text variant="bodySmall" style={styles.hint}>{t('owner.managerAssignment.hint')}</Text>
        <QueryBoundary loading={query.loading} error={query.error} onRetry={() => query.reload()} hasData={!!query.data}>
          <Text variant="labelSmall" style={styles.sectionLabel}>{t('owner.home.locations')}</Text>
          {locations.map(location => (
            <AccessibleActionRow key={location.id}
              accessibilityLabel={`${location.name}, ${location.managerName ?? t('owner.managerAssignment.unassigned')}`}
              accessibilityHint={t('accessibility.hints.assignManager')} onPress={() => openDialog(location)}>
              <View style={styles.locationCard}>
                <View style={styles.locationInfo}>
                  <View style={styles.row}>
                    <DecorativeIcon name="map-marker" size={16} color="#5F5F5F" />
                    <Text variant="titleMedium" style={styles.locationName}>{location.name}</Text>
                  </View>
                  {location.address ? <Text variant="bodySmall" style={styles.locationAddress}>{location.address}</Text> : null}
                </View>
                {location.managerId && location.managerName ? (
                  <View style={styles.managerBadge}>
                    <View style={[styles.managerAvatar, { backgroundColor: avatarColor(location.managerId) }]}>
                      <Text style={styles.managerAvatarText}>{location.managerName.charAt(0)}</Text>
                    </View>
                    <Text variant="bodySmall" style={styles.managerName}>{location.managerName}</Text>
                  </View>
                ) : (
                  <View style={styles.unassignedBadge}><Text style={styles.unassignedText}>{t('owner.managerAssignment.unassigned')}</Text></View>
                )}
                <Text style={styles.editArrow}>›</Text>
              </View>
            </AccessibleActionRow>
          ))}

          <Text variant="labelSmall" style={[styles.sectionLabel, styles.managersLabel]}>{t('owner.managerAssignment.managers')}</Text>
          {managers.length === 0 && <Text variant="bodySmall" style={styles.hint}>{t('owner.managerAssignment.noManagers')}</Text>}
          {managers.map(manager => {
            const assigned = locations.filter(location => location.managerId === manager.id);
            return (
              <View key={manager.id} style={styles.managerCard}>
                <View style={[styles.mgCardAvatar, { backgroundColor: avatarColor(manager.id) }]}>
                  <Text style={styles.managerAvatarText}>{manager.initials || manager.name.charAt(0)}</Text>
                </View>
                <View style={styles.mgCardInfo}>
                  <Text variant="titleSmall" style={styles.mgCardName}>{manager.name}</Text>
                  <Text variant="bodySmall" style={styles.mgCardLevel}>{manager.email ?? manager.phone ?? t('settings.managerRole')}</Text>
                  {assigned.length > 0 ? (
                    <View style={styles.row}>
                      <MaterialCommunityIcons name="map-marker" size={14} color="#1565C0" />
                      <Text variant="bodySmall" style={styles.mgCardLocations}>{assigned.map(location => location.name).join(', ')}</Text>
                    </View>
                  ) : (
                    <Text variant="bodySmall" style={styles.mgCardNoLocation}>{t('owner.managerAssignment.noLocations')}</Text>
                  )}
                </View>
              </View>
            );
          })}
        </QueryBoundary>
        <View style={styles.spacer} />
      </ScrollView>

      <Portal>
        <Dialog visible={!!editing} onDismiss={save.busy ? undefined : () => setEditing(null)}>
          <Dialog.Title>{t('owner.managerAssignment.assignManager')}</Dialog.Title>
          <Dialog.ScrollArea style={styles.dialogArea}>
            <ScrollView>
              <RadioButton.Group onValueChange={setSelected} value={selected}>
                <RadioButton.Item label={t('owner.managerAssignment.unassigned')} value={NONE} />
                {managers.map(manager => <RadioButton.Item key={manager.id} label={manager.name} value={manager.id} />)}
              </RadioButton.Group>
            </ScrollView>
          </Dialog.ScrollArea>
          <ApiErrorNotice error={save.error} style={styles.dialogError} />
          <Dialog.Actions>
            <AppButton variant="text" onPress={() => setEditing(null)} disabled={save.busy}>{t('common.cancel')}</AppButton>
            <AppButton variant="text" onPress={handleSave} loading={save.busy}
              disabled={!editing || (editing.managerId ?? NONE) === selected}>{t('common.save')}</AppButton>
          </Dialog.Actions>
        </Dialog>
      </Portal>
      <Snackbar visible={!!snack} onDismiss={() => setSnack('')} duration={3000}>{snack}</Snackbar>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { padding: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  hint: { color: '#9E9E9E', textAlign: 'center', marginBottom: 16 },
  sectionLabel: { color: '#9E9E9E', letterSpacing: 0, fontSize: 11, marginBottom: 10 },
  managersLabel: { marginTop: 20 },
  locationCard: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFFFFF', borderRadius: 14, padding: 14, marginBottom: 10, gap: 12,
    elevation: 1, shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 4,
  },
  locationInfo: { flex: 1 },
  locationName: { fontWeight: '700', color: '#1A1A1A' },
  locationAddress: { color: '#9E9E9E', marginTop: 2 },
  managerBadge: { flexDirection: 'row', alignItems: 'center', gap: 8, maxWidth: '45%' },
  managerAvatar: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  managerAvatarText: { color: '#FFFFFF', fontWeight: '700', fontSize: 13 },
  managerName: { color: '#1A1A1A', fontWeight: '600', flexShrink: 1 },
  unassignedBadge: { backgroundColor: '#FFEBEE', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  unassignedText: { color: '#C62828', fontSize: 12, fontWeight: '600' },
  editArrow: { fontSize: 22, color: '#BDBDBD', marginLeft: 4 },
  managerCard: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFFFFF', borderRadius: 14, padding: 14, marginBottom: 10, gap: 12,
    elevation: 1, shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 4,
  },
  mgCardAvatar: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  mgCardInfo: { flex: 1 },
  mgCardName: { fontWeight: '700', color: '#1A1A1A' },
  mgCardLevel: { color: '#9E9E9E', marginTop: 1 },
  mgCardLocations: { color: '#1565C0', marginTop: 4, fontWeight: '500' },
  mgCardNoLocation: { color: '#BDBDBD', marginTop: 4, fontStyle: 'italic' },
  dialogArea: { maxHeight: 320 },
  dialogError: { marginHorizontal: 24 },
  spacer: { height: 40 },
});
