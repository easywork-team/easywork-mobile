import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { PaperProvider } from 'react-native-paper';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { DetailRecoveryState } from '../src/components/DetailRecoveryState';
import { initI18n, changeLanguage } from '../src/i18n';
import { EmployeeDetailManagerScreen } from '../src/screens/manager/EmployeeDetailManagerScreen';
import { EmployeePayrollDetailScreen } from '../src/screens/owner/EmployeePayrollDetailScreen';
import { LocationDetailScreen } from '../src/screens/owner/LocationDetailScreen';
import en from '../src/locales/en.json';
import ka from '../src/locales/ka.json';
import ru from '../src/locales/ru.json';
import lightTheme from '../src/theme';
import { TimesheetDetailScreen } from '../src/screens/manager/TimesheetDetailScreen';
import { apiError, fakeApi } from './support/fakeApi';
import { asRole, ids, ownRecord, payPeriod, rewardProgress, staffMember } from './support/fixtures';
import { renderInWorkspace, textOf } from './support/render';

const activeRenderers: ReactTestRenderer.ReactTestRenderer[] = [];
const manager = { memberships: [asRole('manager')] };
const owner = { memberships: [asRole('owner')] };

const renderWithTheme = async (node: React.ReactElement) => {
  let renderer: ReactTestRenderer.ReactTestRenderer | undefined;

  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(<PaperProvider theme={lightTheme}>{node}</PaperProvider>);
  });

  activeRenderers.push(renderer!);
  return renderer!;
};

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

describe('CR-014 detail recovery states', () => {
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

  test('manager valid detail record renders normally', async () => {
    const api = fakeApi()
      .get('/staff/:id', () => staffMember())
      .get('/reward-progress', () => rewardProgress())
      .get('/shifts', () => ({ items: [] }))
      .get('/staff-adjustments', () => ({ items: [], totals: { penaltyCount: 0, penaltyAmount: 0, points: 0 } }));
    const { renderer } = await renderInWorkspace(EmployeeDetailManagerScreen, { api, user: manager, params: { employeeId: ids.membership } });
    expect(textOf(renderer)).toContain('nino@example.ge');
    expect(textOf(renderer)).not.toContain(en.recovery.notFound.title);
  });

  test('manager missing record renders not-found state', async () => {
    const api = fakeApi()
      .get('/staff/:id', () => apiError(404, 'not_found'))
      .get('/reward-progress', () => apiError(404, 'not_found'))
      .get('/shifts', () => ({ items: [] }));
    const { renderer } = await renderInWorkspace(EmployeeDetailManagerScreen, { api, user: manager, params: { employeeId: ids.colleague } });
    expect(findNodesWithText(renderer, en.recovery.notFound.title).length).toBeGreaterThan(0);
  });

  test('manager unauthorized record renders unauthorized state without restricted content', async () => {
    const api = fakeApi()
      .get('/staff/:id', () => apiError(403, 'forbidden'))
      .get('/reward-progress', () => rewardProgress())
      .get('/shifts', () => ({ items: [] }));
    const { renderer } = await renderInWorkspace(EmployeeDetailManagerScreen, { api, user: manager, params: { employeeId: ids.colleague } });
    const tree = textOf(renderer);
    expect(tree).toContain(en.recovery.unauthorized.title);
    expect(tree).not.toContain('nino@example.ge');
    expect(tree).not.toContain('★');
  });

  test('owner valid detail record renders normally', async () => {
    const api = fakeApi().get('/payroll-records/:id', () => ({
      ...ownRecord(), period: payPeriod(), from: payPeriod().startDate, to: payPeriod().endDate, advancesList: [], adjustmentsList: [], tipsList: [],
    }));
    const { renderer } = await renderInWorkspace(EmployeePayrollDetailScreen, { api, user: owner, params: { employeeId: ids.membership } });
    expect(textOf(renderer)).toContain('GE29NB0000000101904917');
  });

  test('owner missing record renders not-found state', async () => {
    const api = fakeApi().get('/locations/:id', () => apiError(404, 'not_found')).get('/financial-summaries', () => apiError(404, 'not_found'));
    const { renderer } = await renderInWorkspace(LocationDetailScreen, { api, user: owner, params: { locationId: ids.colleague } });
    expect(findNodesWithText(renderer, en.recovery.notFound.title).length).toBeGreaterThan(0);
  });

  test('missing route parameter is handled safely', async () => {
    const { renderer, api } = await renderInWorkspace(EmployeePayrollDetailScreen, { user: owner, params: {} });
    expect(findNodesWithText(renderer, en.recovery.notFound.title).length).toBeGreaterThan(0);
    expect(api.sent('GET', /^\/payroll-records/)).toHaveLength(0);
  });

  test('a timesheet the manager cannot see renders unauthorized, a stale one not-found', async () => {
    const forbidden = await renderInWorkspace(TimesheetDetailScreen, { api: fakeApi().get('/shifts/:id', () => apiError(403, 'forbidden')), user: manager, params: { shiftId: ids.shift } });
    expect(textOf(forbidden.renderer)).toContain(en.recovery.unauthorized.title);
    const stale = await renderInWorkspace(TimesheetDetailScreen, { api: fakeApi().get('/shifts/:id', () => apiError(404, 'not_found')), user: manager, params: { shiftId: ids.shift2 } });
    expect(textOf(stale.renderer)).toContain(en.recovery.notFound.title);
  });

  test('not-found Back action uses goBack when a previous route exists', async () => {
    const navigation = { navigate: jest.fn(), canGoBack: () => true, goBack: jest.fn() };
    const renderer = await renderWithTheme(
      <DetailRecoveryState kind="notFound" role="manager" navigation={navigation} />,
    );

    await ReactTestRenderer.act(async () => {
      findActionNodesWithText(renderer, en.recovery.actions.back)[0].props.onPress();
    });

    expect(navigation.goBack).toHaveBeenCalledTimes(1);
    expect(navigation.navigate).not.toHaveBeenCalled();
  });

  test('not-found Home action routes to role-correct Manager Home', async () => {
    const navigation = { navigate: jest.fn(), canGoBack: () => true, goBack: jest.fn() };
    const renderer = await renderWithTheme(
      <DetailRecoveryState kind="notFound" role="manager" navigation={navigation} />,
    );

    await ReactTestRenderer.act(async () => {
      findActionNodesWithText(renderer, en.recovery.actions.home)[0].props.onPress();
    });

    expect(navigation.navigate).toHaveBeenCalledWith('ManagerTabs', { screen: 'ManagerHome' });
  });

  test('unauthorized Home action routes to role-correct Owner Home', async () => {
    const navigation = { navigate: jest.fn(), canGoBack: () => true, goBack: jest.fn() };
    const renderer = await renderWithTheme(
      <DetailRecoveryState kind="unauthorized" role="owner" navigation={navigation} />,
    );

    await ReactTestRenderer.act(async () => {
      findActionNodesWithText(renderer, en.recovery.actions.home)[0].props.onPress();
    });

    expect(navigation.navigate).toHaveBeenCalledWith('OwnerTabs', { screen: 'OwnerHome' });
  });

  test('manager recovery never routes to Owner Home when Back falls through', async () => {
    const navigation = { navigate: jest.fn(), canGoBack: () => false, goBack: jest.fn() };
    const renderer = await renderWithTheme(
      <DetailRecoveryState kind="notFound" role="manager" navigation={navigation} />,
    );

    await ReactTestRenderer.act(async () => {
      findActionNodesWithText(renderer, en.recovery.actions.home)[0].props.onPress();
    });

    expect(navigation.navigate).toHaveBeenCalledWith('ManagerTabs', { screen: 'ManagerHome' });
    expect(navigation.navigate).not.toHaveBeenCalledWith('OwnerTabs', { screen: 'OwnerHome' });
  });

  test('en/ka/ru locale parity remains valid and recovery messages have translations', () => {
    expect(flattenKeys(ka).sort()).toEqual(flattenKeys(en).sort());
    expect(flattenKeys(ru).sort()).toEqual(flattenKeys(en).sort());

    expect(en.recovery.notFound.title).toBeTruthy();
    expect(ka.recovery.notFound.title).toBeTruthy();
    expect(ru.recovery.notFound.title).toBeTruthy();
    expect(en.recovery.unauthorized.title).toBeTruthy();
    expect(ka.recovery.unauthorized.title).toBeTruthy();
    expect(ru.recovery.unauthorized.title).toBeTruthy();
  });
});
