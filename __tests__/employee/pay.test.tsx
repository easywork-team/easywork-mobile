import ReactTestRenderer from 'react-test-renderer';
import { initI18n, changeLanguage } from '../../src/i18n';
import { EarningsScreen } from '../../src/screens/employee/EarningsScreen';
import { EmployeePenaltiesScreen } from '../../src/screens/employee/EmployeePenaltiesScreen';
import { EmployeeHomeScreen } from '../../src/screens/employee/EmployeeHomeScreen';
import { localDay } from '../../src/utils/dates';
import { monthRange, previousMonthRange } from '../../src/utils/money';
import { fakeApi } from '../support/fakeApi';
import { briefing, more, ownRecord, payPeriod, payrollList, rewardProgress, shift, staffAdjustment } from '../support/fixtures';
import { press, renderInWorkspace, textOf } from '../support/render';

beforeAll(async () => {
  await initI18n();
  await ReactTestRenderer.act(async () => { await changeLanguage('en'); });
});

const periods = () => ({ items: [payPeriod(), payPeriod({ id: more.previousPeriod, startDate: '2026-01-01', endDate: '2026-01-14', isCurrent: false, status: 'closed', daysLeft: 0 })] });

describe('Earnings', () => {
  test('shows the current period: net, accrued, projected, hours, rate and categorized line items', async () => {
    const api = fakeApi()
      .get('/pay-periods', periods)
      .get('/payroll-records', () => payrollList([ownRecord()]));
    const { renderer } = await renderInWorkspace(EarningsScreen, { api });
    const text = textOf(renderer);
    expect(api.sent('GET', '/payroll-records')[0].query).toEqual({});
    expect(text).toContain('₾175.00');
    expect(text).toContain('Projected by period end: ₾275.00');
    expect(text).toContain('₾200.00');
    expect(text).toContain('₾12.50');
    expect(text).toContain('Shifts, +₾200.00');
    expect(text).toContain('Advances, −₾50.00');
    expect(text).toContain('Open');
    await press(renderer, 'Bonuses');
    expect(textOf(renderer)).toContain('Weekend rush');
  });

  test('the previous period is read by id and shown as closed; an empty period says so', async () => {
    const api = fakeApi()
      .get('/pay-periods', periods)
      .get('/payroll-records', request => (request.query.periodId
        ? payrollList([], { period: periods().items[1], from: '2026-01-01', to: '2026-01-14' })
        : payrollList([ownRecord()])));
    const { renderer } = await renderInWorkspace(EarningsScreen, { api });
    await press(renderer, 'Previous period');
    expect(api.sent('GET', '/payroll-records').pop()!.query).toEqual({ periodId: more.previousPeriod });
    expect(textOf(renderer)).toContain('No pay recorded for this period.');
    expect(textOf(renderer)).toContain('Closed');
  });
});

describe('Points and penalties', () => {
  test('shows reward progress, automatic and manual points and this month\'s penalties', async () => {
    const api = fakeApi()
      .get('/reward-progress', () => rewardProgress())
      .get('/staff-adjustments', () => ({ items: [staffAdjustment()], totals: { penaltyCount: 1, penaltyAmount: 10, points: 0 } }));
    const { renderer } = await renderInWorkspace(EmployeePenaltiesScreen, { api });
    const text = textOf(renderer);
    expect(api.sent('GET', '/reward-progress')[0].query).toEqual({});
    expect(text).toContain('★ 7/120');
    expect(text).toContain('113 points until reward');
    expect(text).toContain('Auto: shift attendance · Waiter');
    expect(text).toContain('Helped with inventory');
    expect(text).toContain('Late for the shift');
    expect(text).toContain('−₾10.00');
    expect(api.sent('GET', '/staff-adjustments')[0].query).toEqual({ kind: 'penalty', ...monthRange(localDay()) });
    await press(renderer, 'Last month');
    expect(api.sent('GET', '/staff-adjustments').pop()!.query).toEqual({ kind: 'penalty', ...previousMonthRange(localDay()) });
  });
});

describe('EmployeeHome pay cards', () => {
  test('shows accrued pay, forecast and reward progress from the API', async () => {
    const api = fakeApi()
      .get('/shifts', () => ({ items: [shift()] }))
      .get('/notifications/unread-count', () => ({ count: 0 }))
      .get('/briefings', () => ({ items: [briefing()], pendingCount: 0 }))
      .get('/swap-requests', () => ({ items: [] }))
      .get('/time-off-requests', () => ({ items: [] }))
      .get('/payroll-records', () => payrollList([ownRecord()]))
      .get('/reward-progress', () => rewardProgress({ penaltiesThisMonth: { count: 2, amount: 20 } }));
    const { renderer, navigation } = await renderInWorkspace(EmployeeHomeScreen, { api });
    const text = textOf(renderer);
    expect(text).toContain('EARNINGS FOR PERIOD, ₾200.00');
    expect(text).toContain('16h 00m');
    expect(text).toContain('₾275.00');
    expect(text).toContain('★ 7/120');
    expect(text).toContain('2 pen.');
    await press(renderer, 'EARNINGS FOR PERIOD');
    expect(navigation.navigate).toHaveBeenCalledWith('EarningsTab');
  });
});
