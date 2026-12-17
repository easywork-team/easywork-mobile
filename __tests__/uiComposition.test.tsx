import React from 'react';
import { ScrollView } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import { PaperProvider, Text } from 'react-native-paper';
import i18n, { initI18n } from '../src/i18n';
import lightTheme from '../src/theme';
import {
  EmptyState,
  ErrorState,
  FormActions,
  FormFieldGroup,
  FormSection,
  InteractiveScreenCard,
  ListSectionLabel,
  LoadingState,
  Screen,
  ScreenCard,
  ScreenHeader,
  ScreenScrollView,
} from '../src/ui';
import { FormTextInput } from '../src/components/forms/FormTextInput';
import { MyScheduleScreen } from '../src/screens/employee/MyScheduleScreen';
import { ApprovalsScreen } from '../src/screens/manager/ApprovalsScreen';
import { CashRequestScreen } from '../src/screens/manager/CashRequestScreen';
import { ManagerEmployeesScreen } from '../src/screens/manager/ManagerEmployeesScreen';
import { PayrollScreen } from '../src/screens/owner/PayrollScreen';
import { employeeTabRoutes, managerTabRoutes, ownerTabRoutes } from '../src/navigation/roleTabs';
import { routeForDestination } from '../src/utils/notificationRouter';
import { renderInWorkspace, textOf } from './support/render';
import { fakeApi } from './support/fakeApi';
import { asRole, cashRequest, payPeriod, payrollList, payrollRecord, shift, staffMember } from './support/fixtures';

const activeRenderers: ReactTestRenderer.ReactTestRenderer[] = [];

const renderWithTheme = async (node: React.ReactElement) => {
  let renderer: ReactTestRenderer.ReactTestRenderer | undefined;

  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(<PaperProvider theme={lightTheme}>{node}</PaperProvider>);
  });

  activeRenderers.push(renderer!);
  return renderer!;
};

const treeText = (renderer: ReactTestRenderer.ReactTestRenderer) =>
  JSON.stringify(renderer.toJSON());

describe('mobile UI composition primitives', () => {
  beforeEach(async () => {
    await initI18n();
    await ReactTestRenderer.act(async () => {
      await i18n.changeLanguage('en');
    });
  });

  afterEach(() => {
    activeRenderers.splice(0).forEach(renderer => {
      ReactTestRenderer.act(() => {
        renderer.unmount();
      });
    });
  });

  test('shared screen layout renders children', async () => {
    const renderer = await renderWithTheme(
      <Screen>
        <Text>Screen child</Text>
      </Screen>,
    );

    expect(treeText(renderer)).toContain('Screen child');
  });

  test('shared screen layout preserves configured scroll behavior', async () => {
    const defaultRenderer = await renderWithTheme(
      <ScreenScrollView>
        <Text>Default scroll</Text>
      </ScreenScrollView>,
    );
    const configuredRenderer = await renderWithTheme(
      <ScreenScrollView showsVerticalScrollIndicator>
        <Text>Visible scroll indicator</Text>
      </ScreenScrollView>,
    );

    expect(defaultRenderer.root.findByType(ScrollView).props.showsVerticalScrollIndicator).toBe(false);
    expect(configuredRenderer.root.findByType(ScrollView).props.showsVerticalScrollIndicator).toBe(true);
  });

  test('shared header supports title, subtitle, and right action variants', async () => {
    const renderer = await renderWithTheme(
      <ScreenHeader
        title="Approvals"
        subtitle="Pending queue"
        right={<Text>3</Text>}
      />,
    );

    expect(treeText(renderer)).toContain('Approvals');
    expect(treeText(renderer)).toContain('Pending queue');
    expect(treeText(renderer)).toContain('3');
    expect(renderer.root.findAllByProps({ accessibilityRole: 'header' }).length).toBeGreaterThan(0);
  });

  test('shared card supports existing static behavior', async () => {
    const renderer = await renderWithTheme(
      <ScreenCard title="Payroll">
        <Text>Net payable</Text>
      </ScreenCard>,
    );

    expect(treeText(renderer)).toContain('Payroll');
    expect(treeText(renderer)).toContain('Net payable');
    expect(renderer.root.findAllByProps({ accessibilityRole: 'button' })).toHaveLength(0);
  });

  test('shared card supports existing interactive behavior', async () => {
    const onPress = jest.fn();
    const renderer = await renderWithTheme(
      <InteractiveScreenCard accessibilityLabel="Open payroll" onPress={onPress}>
        <Text>Payroll row</Text>
      </InteractiveScreenCard>,
    );

    const card = renderer.root.find(
      node => node.props.accessibilityLabel === 'Open payroll' && node.props.accessibilityRole === 'button',
    );
    expect(card.props.accessibilityRole).toBe('button');
    ReactTestRenderer.act(() => card.props.onPress());
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test('shared list empty state composes correctly', async () => {
    const renderer = await renderWithTheme(
      <>
        <ListSectionLabel>History</ListSectionLabel>
        <EmptyState title="No requests" description="Submitted requests appear here." />
      </>,
    );

    expect(treeText(renderer)).toContain('History');
    expect(treeText(renderer)).toContain('No requests');
    expect(treeText(renderer)).toContain('Submitted requests appear here.');
  });

  test('shared loading state composes correctly', async () => {
    const renderer = await renderWithTheme(<LoadingState label="Loading approvals" />);

    expect(treeText(renderer)).toContain('Loading approvals');
    expect(renderer.root.findAll(node => node.props.accessibilityState?.busy === true).length).toBeGreaterThan(0);
  });

  test('shared error state composes correctly', async () => {
    const renderer = await renderWithTheme(
      <ErrorState title="Could not load" description="Try again." />,
    );

    expect(treeText(renderer)).toContain('Could not load');
    expect(treeText(renderer)).toContain('Try again.');
  });

  test('shared form composition preserves helper and error behavior', async () => {
    const renderer = await renderWithTheme(
      <FormSection title="New request">
        <FormFieldGroup>
          <FormTextInput label="Amount" value="" onChangeText={jest.fn()} helperText="Use GEL" />
          <FormTextInput label="Reason" value="" onChangeText={jest.fn()} errorText="Reason is required" />
        </FormFieldGroup>
        <FormActions>
          <Text>Submit</Text>
        </FormActions>
      </FormSection>,
    );

    expect(treeText(renderer)).toContain('New request');
    expect(treeText(renderer)).toContain('Use GEL');
    expect(treeText(renderer)).toContain('Reason is required');
    expect(renderer.root.findAllByProps({ accessibilityHint: 'Reason is required' }).length).toBeGreaterThan(0);
  });
});

describe('mobile UI role composition', () => {
  beforeEach(async () => {
    await initI18n();
    await ReactTestRenderer.act(async () => {
      await i18n.changeLanguage('en');
    });
  });

  afterEach(() => {
    activeRenderers.splice(0).forEach(renderer => {
      ReactTestRenderer.act(() => {
        renderer.unmount();
      });
    });
  });

  test('representative Employee screen uses shared composition', async () => {
    const { renderer } = await renderInWorkspace(MyScheduleScreen, { api: fakeApi().get('/shifts', () => ({ items: [shift()] })) });

    expect(renderer.root.findAllByType(Screen)).toHaveLength(1);
    expect(renderer.root.findAllByType(ScreenHeader)).toHaveLength(1);
    expect(renderer.root.findAllByType(ScreenScrollView)).toHaveLength(1);
  });

  test('representative Manager screens use shared composition', async () => {
    const api = fakeApi()
      .get('/timesheets', () => ({ items: [], counts: { pending: 0, approved: 0, rejected: 0 } }))
      .get('/swap-requests', () => ({ items: [] }))
      .get('/cash-requests', () => ({ items: [cashRequest()] }));
    const user = { memberships: [asRole('manager')] };
    const approvals = await renderInWorkspace(ApprovalsScreen, { api, user });
    const cashRequestScreen = await renderInWorkspace(CashRequestScreen, { api, user });

    expect(approvals.renderer.root.findAllByType(ScreenHeader)).toHaveLength(1);
    expect(approvals.renderer.root.findAllByType(ScreenScrollView)).toHaveLength(1);
    expect(cashRequestScreen.renderer.root.findAllByType(FormSection)).toHaveLength(1);
    expect(cashRequestScreen.renderer.root.findAllByType(ListSectionLabel)).toHaveLength(1);
  });

  test('representative Owner screen uses shared composition', async () => {
    const api = fakeApi()
      .get('/pay-periods', () => ({ items: [payPeriod()] }))
      .get('/payroll-records', () => payrollList([payrollRecord()]));
    const { renderer } = await renderInWorkspace(PayrollScreen, { api, user: { memberships: [asRole('owner')] } });

    expect(renderer.root.findAllByType(ScreenHeader)).toHaveLength(1);
    expect(renderer.root.findAllByType(ScreenCard).length).toBeGreaterThanOrEqual(2);
    expect(renderer.root.findAllByType(ScreenScrollView)).toHaveLength(1);
  });

  test('shared staff screen preserves manager and owner role behavior', async () => {
    const api = () => fakeApi()
      .get('/staff', () => ({ items: [staffMember()] }))
      .get('/shifts', () => ({ items: [] }))
      .get('/staff-adjustments', () => ({ items: [], totals: { penaltyCount: 0, penaltyAmount: 0, points: 0 } }));
    const manager = await renderInWorkspace(ManagerEmployeesScreen, { api: api(), user: { memberships: [asRole('manager')] } });
    const owner = await renderInWorkspace(ManagerEmployeesScreen, { api: api(), user: { memberships: [asRole('owner')] } });

    expect(textOf(manager.renderer)).not.toContain('Managers');
    expect(textOf(owner.renderer)).toContain('Managers');
    expect(manager.renderer.root.findAllByType(ScreenHeader)).toHaveLength(1);
    expect(owner.renderer.root.findAllByType(ScreenHeader)).toHaveLength(1);
  });

  test('Employee route availability remains role-specific', () => {
    expect(employeeTabRoutes.map(route => route.name)).toEqual([
      'EmployeeHome',
      'MySchedule',
      'EarningsTab',
      'BriefingsTab',
      'ProfileTab',
    ]);
  });

  test('Manager route availability remains role-specific', () => {
    expect(managerTabRoutes.map(route => route.name)).toEqual([
      'ManagerHome',
      'ApprovalsTab',
      'EmployeesTab',
      'ScheduleTab',
      'ProfileTab',
    ]);
    expect(managerTabRoutes.find(route => route.name === 'ScheduleTab')).not.toHaveProperty('initialParams');
  });

  test('Owner route availability remains role-specific', () => {
    expect(ownerTabRoutes.map(route => route.name)).toEqual([
      'OwnerHome',
      'OwnerApprovalsTab',
      'OwnerEmployeesTab',
      'PayrollTab',
      'BriefingsOwnerTab',
      'ProfileTab',
    ]);
  });

  test('shared navigation composition does not expose unauthorized tab routes', () => {
    const employeeNames = employeeTabRoutes.map(route => route.name);
    const managerNames = managerTabRoutes.map(route => route.name);
    const ownerNames = ownerTabRoutes.map(route => route.name);

    expect(employeeNames).not.toContain('PayrollTab');
    expect(employeeNames).not.toContain('EmployeesTab');
    expect(managerNames).not.toContain('PayrollTab');
    expect(managerNames).not.toContain('OwnerHome');
    expect(ownerNames).not.toContain('EmployeeHome');
    expect(ownerNames).not.toContain('ManagerHome');
  });

  test('existing role-based notification behavior remains intact', () => {
    expect(routeForDestination('employee', { kind: 'staff', id: 'emp1' })).toBeNull();
    expect(routeForDestination('manager', { kind: 'time_off_request', id: 'r1' })).toEqual({ name: 'TimeOffDetail', params: { requestId: 'r1' } });
    expect(routeForDestination('employee', { kind: 'schedule' })).toEqual({ name: 'EmployeeTabs', params: { screen: 'MySchedule' } });
    expect(routeForDestination('employee', { kind: 'shift', id: 's1' })).toEqual({ name: 'ShiftDetail', params: { shiftId: 's1' } });
    expect(routeForDestination('employee', null)).toBeNull();
  });

  test('existing localization behavior remains intact', async () => {
    await ReactTestRenderer.act(async () => {
      await i18n.changeLanguage('ka');
    });

    expect(i18n.t('navigation.home')).toBeTruthy();
    expect(i18n.t(employeeTabRoutes[0].labelKey)).not.toBe(employeeTabRoutes[0].labelKey);
  });

  test('existing accessibility behavior remains intact', async () => {
    const { renderer } = await renderInWorkspace(MyScheduleScreen, { api: fakeApi().get('/shifts', () => ({ items: [shift()] })) });

    expect(renderer.root.findAllByProps({ accessibilityHint: 'Opens shift details' }).length).toBeGreaterThan(0);
    expect(renderer.root.findAll(node => node.props.accessibilityState?.selected === true).length).toBeGreaterThan(0);
  });
});
