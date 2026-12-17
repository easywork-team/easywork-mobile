import ReactTestRenderer from 'react-test-renderer';
import { TimeOffDetailScreen } from '../src/screens/manager/TimeOffDetailScreen';
import { employeeTabRoutes, managerTabRoutes, ownerTabRoutes } from '../src/navigation/roleTabs';
import { initI18n, changeLanguage } from '../src/i18n';
import en from '../src/locales/en.json';
import { apiError, fakeApi } from './support/fakeApi';
import { asRole, ids, timeOff } from './support/fixtures';
import { renderInWorkspace, textOf } from './support/render';

const manager = { memberships: [asRole('manager')] };
const timeOffApi = () => fakeApi()
  .get('/time-off-requests', () => ({ items: [timeOff()] }))
  .get('/time-off-requests/:id', (_request, params) => (params.id === ids.timeOff
    ? { ...timeOff(), coverageWarnings: [] }
    : apiError(404, 'not_found')));

describe('Manager Time Off navigation', () => {
  beforeAll(async () => {
    await initI18n();
    await ReactTestRenderer.act(async () => { await changeLanguage('en'); });
  });

  test('Manager Time Off tab is the live queue screen without a record ID', async () => {
    const timeOffTab = managerTabRoutes.find(route => route.name === 'ScheduleTab');
    expect(timeOffTab?.component).toBe(TimeOffDetailScreen);
    expect(timeOffTab).not.toHaveProperty('initialParams');

    const { renderer, api } = await renderInWorkspace(TimeOffDetailScreen, { api: timeOffApi(), user: manager, params: undefined });
    expect(textOf(renderer)).toContain(en.manager.timeOff.title);
    expect(textOf(renderer)).toContain('Nino Beridze');
    expect(textOf(renderer)).not.toContain(en.recovery.notFound.title);
    expect(api.sent('GET', '/time-off-requests')[0].query).toEqual({ status: 'pending' });
    expect(api.sent('GET', `/time-off-requests/${ids.timeOff}`)).toHaveLength(1);
  });

  test('a request opened by id is read from the API', async () => {
    const { renderer } = await renderInWorkspace(TimeOffDetailScreen, { api: timeOffApi(), user: manager, params: { requestId: ids.timeOff } });
    expect(textOf(renderer)).toContain('Family trip');
    expect(textOf(renderer)).not.toContain(en.recovery.notFound.title);
  });

  test('a genuinely missing Time Off record shows recovery', async () => {
    const { renderer } = await renderInWorkspace(TimeOffDetailScreen, { api: timeOffApi(), user: manager, params: { requestId: ids.swap } });
    expect(textOf(renderer)).toContain(en.recovery.notFound.title);
    expect(textOf(renderer)).not.toContain(en.manager.timeOff.title);
  });

  test('an empty queue says everything was reviewed', async () => {
    const api = fakeApi().get('/time-off-requests', () => ({ items: [] }));
    const { renderer } = await renderInWorkspace(TimeOffDetailScreen, { api, user: manager });
    expect(textOf(renderer)).toContain(en.manager.timeOff.allReviewed);
  });

  test('Employee and Owner tab navigation remains unchanged', () => {
    expect(employeeTabRoutes.map(route => route.name)).toEqual(['EmployeeHome', 'MySchedule', 'EarningsTab', 'BriefingsTab', 'ProfileTab']);
    expect(ownerTabRoutes.map(route => route.name)).toEqual([
      'OwnerHome', 'OwnerApprovalsTab', 'OwnerEmployeesTab', 'PayrollTab', 'BriefingsOwnerTab', 'ProfileTab',
    ]);
  });
});
