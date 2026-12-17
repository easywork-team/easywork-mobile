import ReactTestRenderer from 'react-test-renderer';
import { Alert } from 'react-native';
import { TextInput } from 'react-native-paper';
import { initI18n, changeLanguage } from '../../src/i18n';
import { ConfirmShiftAvailabilityScreen } from '../../src/screens/employee/ConfirmShiftAvailabilityScreen';
import { TimeOffScreen, TimeOffHistoryScreen } from '../../src/screens/employee/TimeOffScreen';
import { SwapRequestScreen } from '../../src/screens/employee/SwapRequestScreen';
import { SwapRequestReviewScreen } from '../../src/screens/employee/SwapRequestReviewScreen';
import { BriefingsScreen, BriefingDetailScreen } from '../../src/screens/employee/BriefingsScreen';
import { ComplaintsScreen } from '../../src/screens/employee/ComplaintsScreen';
import { NotificationCenterScreen } from '../../src/screens/shared/NotificationCenterScreen';
import { addDays, formatDay, localDay, mondayOf } from '../../src/utils/dates';
import { apiError, fakeApi, reply } from '../support/fakeApi';
import { availability, briefing, ids, notification, shift, swap, timeOff } from '../support/fixtures';
import { press, renderInWorkspace, textOf } from '../support/render';

beforeAll(async () => {
  await initI18n();
  await ReactTestRenderer.act(async () => { await changeLanguage('en'); });
});

const nextMonday = addDays(mondayOf(localDay()), 7);
/** Grid cell `slot` (0-based) of day `day` (0 = Monday). */
const cell = (renderer: ReactTestRenderer.ReactTestRenderer, day: number, slot: number) => {
  const times = ['08:00–16:00', '12:00–20:00', '16:00–00:00'];
  const label = `${formatDay(addDays(nextMonday, day), 'en', { weekday: 'short', day: 'numeric' })}, ${times[slot]}`;
  return renderer.root.findAll(node => node.props.accessibilityLabel === label && typeof node.props.onPress === 'function')[0];
};

describe('ConfirmShiftAvailability', () => {
  test('selects slots up to the server maximum, skips occupied ones and replaces the week', async () => {
    const api = fakeApi()
      .get('/availability/:week', () => availability(nextMonday, { maxSelections: 2 }))
      .put('/availability/:week', request => availability(nextMonday, {
        status: 'submitted', slots: availability(nextMonday).slots.map(s => request.body.slots.some((x: { date: string; slotIndex: number }) => x.date === s.date && x.slotIndex === s.slotIndex) ? { ...s, state: 'confirmed' } : s),
      }));
    const { renderer } = await renderInWorkspace(ConfirmShiftAvailabilityScreen, { api, params: { weekStart: nextMonday } });
    expect(api.sent('GET', `/availability/${nextMonday}`)).toHaveLength(1);
    await ReactTestRenderer.act(async () => { cell(renderer, 0, 0).props.onPress(); }); // occupied: ignored
    await ReactTestRenderer.act(async () => { cell(renderer, 0, 1).props.onPress(); });
    await ReactTestRenderer.act(async () => { cell(renderer, 1, 1).props.onPress(); });
    await ReactTestRenderer.act(async () => { cell(renderer, 2, 1).props.onPress(); }); // over the cap
    expect(textOf(renderer)).toContain('2 of 2 shifts selected');
    await press(renderer, 'Submit (2/2 shifts)');
    expect(api.sent('PUT', `/availability/${nextMonday}`)[0].body).toEqual({
      preferredDays: [], note: '', slots: [{ date: nextMonday, slotIndex: 1 }, { date: addDays(nextMonday, 1), slotIndex: 1 }],
    });
    expect(textOf(renderer)).toContain('Availability submitted');
  });

  test('shows the server refusal when a slot became occupied', async () => {
    const api = fakeApi()
      .get('/availability/:week', () => availability(nextMonday))
      .put('/availability/:week', () => apiError(409, 'slot_occupied'));
    const { renderer } = await renderInWorkspace(ConfirmShiftAvailabilityScreen, { api, params: { weekStart: nextMonday } });
    await ReactTestRenderer.act(async () => { cell(renderer, 0, 1).props.onPress(); });
    await press(renderer, 'Submit (1/5 shifts)');
    expect(textOf(renderer)).toContain('This slot is already taken.');
  });
});

describe('Time off', () => {
  test('submits a request with type, dates and note', async () => {
    const api = fakeApi().post('/time-off-requests', request => reply(201, timeOff({ ...request.body, warnings: [] })));
    const { renderer, navigation } = await renderInWorkspace(TimeOffScreen, { api });
    await press(renderer, 'Sick leave');
    const note = renderer.root.findAllByType(TextInput).find(node => node.props.label === 'Note (optional)')!;
    await ReactTestRenderer.act(async () => { note.props.onChangeText('Flu'); });
    await press(renderer, 'Send request');
    const tomorrow = addDays(localDay(), 1);
    expect(api.sent('POST', '/time-off-requests')[0].body).toEqual({ type: 'sick', startDate: tomorrow, endDate: tomorrow, note: 'Flu' });
    expect(navigation.navigate).toHaveBeenCalledWith('TimeOffHistory');
  });

  test('history shows status and manager note, and cancels a pending request after confirmation', async () => {
    const alert = jest.spyOn(Alert, 'alert');
    const api = fakeApi()
      .get('/time-off-requests', () => ({ items: [timeOff(), timeOff({ id: ids.shift2, status: 'rejected', managerNote: 'Too many people off' })] }))
      .delete('/time-off-requests/:id', () => reply(204));
    const { renderer } = await renderInWorkspace(TimeOffHistoryScreen, { api });
    expect(textOf(renderer)).toContain('Too many people off');
    expect(textOf(renderer)).toContain('Pending');
    await press(renderer, 'Cancel request');
    const confirm = alert.mock.calls[0][2]!.find(button => button.style === 'destructive')!;
    await ReactTestRenderer.act(async () => { confirm.onPress!(); });
    expect(api.sent('DELETE', `/time-off-requests/${ids.timeOff}`)).toHaveLength(1);
    expect(api.sent('GET', '/time-off-requests').length).toBeGreaterThanOrEqual(2);
    alert.mockRestore();
  });
});

describe('Swaps', () => {
  test('requests a swap with a colleague\'s compatible shift', async () => {
    const api = fakeApi()
      .get('/shifts/:id', () => shift({ date: addDays(localDay(), 2) }))
      .get('/swap-candidates', () => ({ items: [{ membershipId: ids.colleague, name: 'Luka Kapanadze', initials: 'LK', position: 'Barista',
        shift: { id: ids.colleagueShift, date: addDays(localDay(), 2), startTime: '16:00', endTime: '00:00' } }] }))
      .post('/swap-requests', () => reply(201, swap({ requesterId: ids.membership, receiverId: ids.colleague })));
    const { renderer, navigation } = await renderInWorkspace(SwapRequestScreen, { api, params: { shiftId: ids.shift } });
    expect(api.sent('GET', '/swap-candidates')[0].query).toEqual({ shiftId: ids.shift });
    await press(renderer, 'Luka Kapanadze');
    await press(renderer, 'Send request');
    expect(api.sent('POST', '/swap-requests')[0].body).toEqual({ shiftId: ids.shift, receiverShiftId: ids.colleagueShift, note: '' });
    expect(navigation.goBack).toHaveBeenCalled();
  });

  test('the colleague accepts an incoming swap request', async () => {
    const api = fakeApi()
      .get('/swap-requests/:id', () => swap())
      .post('/swap-requests/:id/responses', () => swap({ status: 'pending_manager' }));
    const { renderer } = await renderInWorkspace(SwapRequestReviewScreen, { api, params: { swapId: ids.swap } });
    expect(textOf(renderer)).toContain('Swap request from Luka Kapanadze');
    expect(textOf(renderer)).toContain('Doctor visit');
    await press(renderer, 'Accept swap');
    expect(api.sent('POST', `/swap-requests/${ids.swap}/responses`)[0].body).toEqual({ response: 'accept' });
    expect(textOf(renderer)).toContain('Waiting for manager');
  });
});

describe('Briefings', () => {
  test('lists assigned briefings with the pending count', async () => {
    const api = fakeApi().get('/briefings', () => ({ items: [briefing(), briefing({ id: ids.shift2, title: 'Fire drill', myStatus: 'completed', completedAt: new Date().toISOString() })], pendingCount: 1 }));
    const { renderer, navigation } = await renderInWorkspace(BriefingsScreen, { api });
    expect(textOf(renderer)).toContain('1 pending');
    expect(textOf(renderer)).toContain('Fire drill');
    await press(renderer, 'Food safety');
    expect(navigation.navigate).toHaveBeenCalledWith('BriefingDetail', { briefingId: ids.briefing });
  });

  test('acknowledges only after every checklist item and consent, with an Idempotency-Key', async () => {
    const api = fakeApi()
      .get('/briefings/:id', () => briefing())
      .put('/briefings/:id/acknowledgment', () => ({ briefingId: ids.briefing, status: 'completed', completedAt: new Date().toISOString(), latitude: null, longitude: null, checklistItemIds: [ids.checklist1, ids.checklist2] }));
    const { renderer } = await renderInWorkspace(BriefingDetailScreen, { api, params: { briefingId: ids.briefing } });
    expect(textOf(renderer)).toContain('Wash hands before every shift.');
    await press(renderer, 'Acknowledge briefing');
    expect(api.sent('PUT', `/briefings/${ids.briefing}/acknowledgment`)).toHaveLength(0);
    await press(renderer, 'I wash my hands');
    await press(renderer, 'I wear gloves');
    await press(renderer, 'I have read and understood this briefing.');
    await press(renderer, 'Acknowledge briefing');
    const sent = api.sent('PUT', `/briefings/${ids.briefing}/acknowledgment`)[0];
    expect(sent.body).toEqual({ checklistItemIds: [ids.checklist1, ids.checklist2], consent: true });
    expect(sent.headers['Idempotency-Key']).toBeTruthy();
    expect(textOf(renderer)).toContain('Acknowledgement confirmed');
  });
});

describe('Complaints', () => {
  test('files a complaint to an allowed recipient and shows it in the list', async () => {
    const api = fakeApi()
      .get('/complaints', () => ({ items: [] }))
      .get('/complaints/recipients', () => ({ items: [{ id: ids.manager, name: 'Giorgi Manager', initials: 'GM', level: 'manager' }] }))
      .post('/complaints', request => reply(201, { id: ids.complaint, direction: 'sent', employeeId: ids.membership, employeeName: 'Nino Beridze',
        recipientId: ids.manager, recipientName: 'Giorgi Manager', recipientLevel: 'manager', text: request.body.text, status: 'submitted',
        submittedAt: new Date().toISOString(), resolvedAt: null, managerNote: null }));
    const { renderer } = await renderInWorkspace(ComplaintsScreen, { api });
    expect(api.sent('GET', '/complaints')[0].query).toEqual({ box: 'sent' });
    await press(renderer, 'File complaint');
    await press(renderer, 'Giorgi Manager');
    const input = renderer.root.findAllByType(TextInput).find(node => node.props.accessibilityLabel === 'Complaint text')!;
    await ReactTestRenderer.act(async () => { input.props.onChangeText('Schedule changes are announced too late'); });
    await press(renderer, 'Submit');
    expect(api.sent('POST', '/complaints')[0].body).toEqual({ recipientId: ids.manager, text: 'Schedule changes are announced too late' });
    expect(textOf(renderer)).toContain('Schedule changes are announced too late');
    expect(textOf(renderer)).toContain('Complaint submitted');
  });
});

describe('Notifications', () => {
  test('lists notifications, marks one read and opens its destination, then marks all read', async () => {
    const api = fakeApi()
      .get('/notifications', () => ({ items: [notification(), notification({ id: ids.event, type: 'briefing_published', key: 'briefing.published', params: { briefingId: ids.event, title: 'Fire safety', dueDate: null }, destination: null }), notification({ id: ids.shift, key: 'something.new', read: true, destination: null })], unreadCount: 2, nextBefore: null }))
      .patch('/notifications/:id', request => notification({ read: true, readAt: new Date().toISOString(), ...request.body }))
      .post('/notifications/read-all', () => ({ updated: 1 }));
    const { renderer, navigation } = await renderInWorkspace(NotificationCenterScreen, { api });
    expect(textOf(renderer)).toContain('2 unread');
    expect(textOf(renderer)).toContain('Rustaveli: Mon 11.05 09:00–17:00');
    expect(textOf(renderer)).toContain('New briefing');
    expect(textOf(renderer)).toContain('Fire safety');
    expect(textOf(renderer)).toContain('Notification');
    await press(renderer, 'New shift');
    expect(api.sent('PATCH', `/notifications/${ids.notification}`)[0].body).toEqual({ read: true });
    expect(navigation.navigate).toHaveBeenCalledWith('ShiftDetail', { shiftId: ids.shift });
    expect(textOf(renderer)).toContain('1 unread');
    await press(renderer, 'Mark all as read');
    expect(api.sent('POST', '/notifications/read-all')).toHaveLength(1);
    expect(textOf(renderer)).toContain('0 unread');
  });
});
