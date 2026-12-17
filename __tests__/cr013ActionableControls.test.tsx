import { Share } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { EmployeeHomeScreen } from '../src/screens/employee/EmployeeHomeScreen';
import { BriefingsScreen } from '../src/screens/employee/BriefingsScreen';
import { ProfileScreen } from '../src/screens/employee/ProfileScreen';
import { BriefingsOwnerScreen } from '../src/screens/owner/BriefingsOwnerScreen';
import { initI18n, changeLanguage } from '../src/i18n';
import { renderInWorkspace } from './support/render';
import { fakeApi, rawReply } from './support/fakeApi';
import { asRole, briefing, ids, membership, shift } from './support/fixtures';
import en from '../src/locales/en.json';
import ka from '../src/locales/ka.json';
import ru from '../src/locales/ru.json';

const activeRenderers: ReactTestRenderer.ReactTestRenderer[] = [];

const nodeText = (node: ReactTestRenderer.ReactTestInstance): string =>
  node.children
    .map(child => typeof child === 'string' ? child : nodeText(child))
    .join('');

const findNodesWithText = (renderer: ReactTestRenderer.ReactTestRenderer, text: string) =>
  renderer.root.findAll(node => nodeText(node).includes(text));

const findActionNodesWithText = (renderer: ReactTestRenderer.ReactTestRenderer, text: string) =>
  renderer.root.findAll(node => typeof node.props.onPress === 'function' && nodeText(node).includes(text));

const flattenKeys = (value: unknown, prefix = ''): string[] => {
  if (!value || typeof value !== 'object') {
    return [prefix];
  }

  return Object.entries(value as Record<string, unknown>).flatMap(([key, nested]) =>
    flattenKeys(nested, prefix ? `${prefix}.${key}` : key),
  );
};

describe('CR-013 actionable controls', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    await initI18n();
    await ReactTestRenderer.act(async () => {
      await changeLanguage('en');
    });
  });

  afterEach(() => {
    activeRenderers.splice(0).forEach(renderer => {
      ReactTestRenderer.act(() => {
        renderer.unmount();
      });
    });
  });

  test('employee rate history row navigates to earnings', async () => {
    const { renderer, navigation } = await renderInWorkspace(ProfileScreen);

    const rateHistory = renderer.root.findByProps({ title: 'Rate history' });
    ReactTestRenderer.act(() => {
      rateHistory.props.onPress();
    });

    expect(navigation.navigate).toHaveBeenCalledWith('EarningsTab');
    expect(rateHistory.props.accessibilityRole).toBe('button');
  });

  test('employee start-shift action is disabled with an explanation on approved time off', async () => {
    const api = fakeApi().get('/shifts', () => ({ items: [shift({ onTimeOff: true })] }));
    const { renderer } = await renderInWorkspace(EmployeeHomeScreen, { api });

    const startShiftButtons = renderer.root.findAll(
      node => node.props.accessibilityState?.disabled === true && nodeText(node).includes('Start shift'),
    );

    expect(startShiftButtons.length).toBeGreaterThan(0);
    expect(findNodesWithText(renderer, 'You have approved time off on this day.').length).toBeGreaterThan(0);
    // AppButton keeps the handler prop but never hands it to the touchable while disabled.
    expect(findActionNodesWithText(renderer, 'Start shift').filter(node => (node.type as { name?: string }).name !== 'AppButton')).toHaveLength(0);
  });

  test('employee briefing cards open the briefing detail', async () => {
    const api = fakeApi().get('/briefings', () => ({ items: [briefing({ title: 'Guest service standards' })], pendingCount: 1 }));
    const { renderer, navigation } = await renderInWorkspace(BriefingsScreen, { api });

    const guestServiceActions = findActionNodesWithText(renderer, 'Guest service standards');
    expect(guestServiceActions.length).toBeGreaterThan(0);
    await ReactTestRenderer.act(async () => {
      guestServiceActions[0].props.onPress();
    });
    expect(navigation.navigate).toHaveBeenCalledWith('BriefingDetail', { briefingId: ids.briefing });
  });

  test('employee onboarding document step stays unavailable and has no action', async () => {
    const api = fakeApi().get('/briefings', () => ({ items: [], pendingCount: 0 }));
    const { renderer } = await renderInWorkspace(BriefingsScreen, { api });
    const invitationsTab = findActionNodesWithText(renderer, 'Invitations')[0];

    await ReactTestRenderer.act(async () => {
      invitationsTab.props.onPress();
    });

    expect(findNodesWithText(renderer, 'This step unlocks after document upload is available.').length).toBeGreaterThan(0);
    expect(findActionNodesWithText(renderer, 'Complete')).toHaveLength(0);
  });

  test('owner briefing export performs an action and briefing cards are informational', async () => {
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' } as never);
    const api = fakeApi()
      .get('/briefings', () => ({ items: [{ ...briefing(), stats: { assigned: 1, completed: 0, incomplete: 1, percent: 0 } }], summary: { active: 1, assigned: 1, completed: 0, percent: 0 } }))
      .get('/briefings/:id/compliance-export', () => rawReply('"Employee"\r\n'));
    const { renderer } = await renderInWorkspace(BriefingsOwnerScreen, { api, user: { memberships: [asRole('owner')] } });
    const exportButton = findActionNodesWithText(renderer, 'Export CSV')[0];

    await ReactTestRenderer.act(async () => {
      exportButton.props.onPress();
    });

    expect(share).toHaveBeenCalledWith(expect.objectContaining({ message: '"Employee"\r\n' }));
    expect(findActionNodesWithText(renderer, 'Food safety')).toHaveLength(0);
    share.mockRestore();
  });

  test('owner profile wires user management', async () => {
    const { renderer, navigation } = await renderInWorkspace(ProfileScreen, { user: { memberships: [membership({ role: 'owner' })] } });
    const userManagement = renderer.root.findByProps({ title: 'User management' });

    ReactTestRenderer.act(() => {
      userManagement.props.onPress();
    });

    expect(userManagement.props.accessibilityRole).toBe('button');
    expect(navigation.navigate).toHaveBeenCalledWith('ManagerAssignment');
  });

  test('new CR-013 locale keys exist in English, Georgian, and Russian', () => {
    expect(flattenKeys(ka).sort()).toEqual(flattenKeys(en).sort());
    expect(flattenKeys(ru).sort()).toEqual(flattenKeys(en).sort());
    expect(en.employee.home.startShiftUnavailable).toBeTruthy();
    expect(ka.employee.home.startShiftUnavailable).toBeTruthy();
    expect(ru.employee.home.startShiftUnavailable).toBeTruthy();
  });
});
