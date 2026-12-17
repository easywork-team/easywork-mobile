import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { PaperProvider } from 'react-native-paper';
import i18n, { initI18n } from '../src/i18n';
import {
  AccessibleActionCard,
  AccessibleActionRow,
  AccessibleChip,
  AccessibleIconButton,
  AccessiblePressable,
  AccessibleStatusControl,
  AppButton,
  StaticCard,
} from '../src/components/accessibility/AccessibleControls';
import { StatusBadge } from '../src/components/StatusBadge';
import { SectionCard } from '../src/components/SectionCard';
import { MyScheduleScreen } from '../src/screens/employee/MyScheduleScreen';
import { ApprovalsScreen } from '../src/screens/manager/ApprovalsScreen';
import { CashRequestScreen } from '../src/screens/manager/CashRequestScreen';
import { OwnerApprovalsScreen } from '../src/screens/owner/OwnerApprovalsScreen';
import { PayrollScreen } from '../src/screens/owner/PayrollScreen';
import en from '../src/locales/en.json';
import ka from '../src/locales/ka.json';
import ru from '../src/locales/ru.json';
import lightTheme from '../src/theme';
import { renderInWorkspace } from './support/render';
import { fakeApi } from './support/fakeApi';
import { asRole, cashRequest, payPeriod, payrollList, payrollRecord, shift, staffRequest, timesheetItem } from './support/fixtures';

const activeRenderers: ReactTestRenderer.ReactTestRenderer[] = [];

const renderWithTheme = async (node: React.ReactElement) => {
  let renderer: ReactTestRenderer.ReactTestRenderer | undefined;

  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(<PaperProvider theme={lightTheme}>{node}</PaperProvider>);
  });

  activeRenderers.push(renderer!);
  return renderer!;
};

const flattenKeys = (value: unknown, prefix = ''): string[] => {
  if (!value || typeof value !== 'object') {
    return [prefix];
  }

  return Object.entries(value as Record<string, unknown>).flatMap(([key, nested]) =>
    flattenKeys(nested, prefix ? `${prefix}.${key}` : key),
  );
};

const findAccessibleControl = (renderer: ReactTestRenderer.ReactTestRenderer, label: string) =>
  renderer.root.find(
    node => node.props.accessibilityLabel === label && !!node.props.accessibilityRole,
  );

describe('accessible custom controls', () => {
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

  test('shared button-like primitive exposes button role', async () => {
    const renderer = await renderWithTheme(
      <AccessiblePressable accessibilityLabel="Save changes" onPress={jest.fn()} />,
    );

    const control = findAccessibleControl(renderer, 'Save changes');
    expect(control.props.accessibilityRole).toBe('button');
  });

  test('icon-only button receives an accessible label', async () => {
    const renderer = await renderWithTheme(
      <AccessibleIconButton icon="bell" accessibilityLabel="Notifications" onPress={jest.fn()} />,
    );

    const control = findAccessibleControl(renderer, 'Notifications');
    expect(control.props.accessibilityRole).toBe('button');
  });

  test('disabled control exposes disabled state and does not invoke its action', async () => {
    const onPress = jest.fn();
    const renderer = await renderWithTheme(
      <AccessiblePressable accessibilityLabel="Submit" disabled onPress={onPress} />,
    );

    const control = findAccessibleControl(renderer, 'Submit');
    expect(control.props.accessibilityState.disabled).toBe(true);
    expect(control.props.onPress).toBeUndefined();
  });

  test('loading control exposes busy state and prevents duplicate action', async () => {
    const onPress = jest.fn();
    const renderer = await renderWithTheme(
      <AccessiblePressable accessibilityLabel="Submit request" loading onPress={onPress} />,
    );

    const control = findAccessibleControl(renderer, 'Submit request');
    expect(control.props.accessibilityState.busy).toBe(true);
    expect(control.props.onPress).toBeUndefined();
  });

  test('selectable chip exposes selected state', async () => {
    const renderer = await renderWithTheme(
      <AccessibleChip selected onPress={jest.fn()}>
        Current week
      </AccessibleChip>,
    );

    const chip = findAccessibleControl(renderer, 'Current week');
    expect(chip.props.accessibilityRole).toBe('button');
    expect(chip.props.accessibilityState.selected).toBe(true);
  });

  test('static status badge is not exposed as a button', async () => {
    const renderer = await renderWithTheme(<StatusBadge label="Pending" variant="warning" />);

    expect(renderer.root.findAllByProps({ accessibilityRole: 'button' })).toHaveLength(0);
  });

  test('interactive status control exposes correct semantics', async () => {
    const renderer = await renderWithTheme(
      <AccessibleStatusControl
        label="Active"
        accessibilityLabel="Active status"
        accessibilityHint="Changes status"
        selected
        onPress={jest.fn()}
      />,
    );

    const control = findAccessibleControl(renderer, 'Active status');
    expect(control.props.accessibilityRole).toBe('button');
    expect(control.props.accessibilityState.selected).toBe(true);
  });

  test('tappable row and card expose meaningful labels and action role', async () => {
    const renderer = await renderWithTheme(
      <>
        <AccessibleActionRow accessibilityLabel="Open shift for Nino" onPress={jest.fn()} />
        <AccessibleActionCard accessibilityLabel="Open payroll for Nino" onPress={jest.fn()} />
      </>,
    );

    expect(findAccessibleControl(renderer, 'Open shift for Nino').props.accessibilityRole).toBe('button');
    expect(findAccessibleControl(renderer, 'Open payroll for Nino').props.accessibilityRole).toBe('button');
  });

  test('shared card exposes consistent static and interactive variants', async () => {
    const renderer = await renderWithTheme(
      <>
        <StaticCard>
          <></>
        </StaticCard>
        <AccessibleActionCard accessibilityLabel="Open shared card" onPress={jest.fn()}>
          <></>
        </AccessibleActionCard>
      </>,
    );

    expect(findAccessibleControl(renderer, 'Open shared card').props.accessibilityRole).toBe('button');
    expect(renderer.root.findAllByProps({ accessibilityLabel: 'Static shared card' })).toHaveLength(0);
  });

  test('static card does not expose interactive semantics', async () => {
    const renderer = await renderWithTheme(
      <SectionCard title="Summary">
        <></>
      </SectionCard>,
    );

    expect(renderer.root.findAllByProps({ accessibilityRole: 'button' })).toHaveLength(0);
  });

  test('shared button variants preserve disabled and loading accessibility states', async () => {
    const renderer = await renderWithTheme(
      <>
        <AppButton onPress={jest.fn()}>Primary</AppButton>
        <AppButton variant="secondary" onPress={jest.fn()}>Secondary</AppButton>
        <AppButton variant="destructive" onPress={jest.fn()}>Reject</AppButton>
        <AppButton disabled onPress={jest.fn()}>Disabled</AppButton>
        <AppButton loading onPress={jest.fn()}>Loading</AppButton>
      </>,
    );

    expect(renderer.root.findAll(node => node.props.accessibilityState?.disabled === true).length).toBeGreaterThan(0);
    expect(renderer.root.findAll(node => node.props.accessibilityState?.busy === true).length).toBeGreaterThan(0);
  });

  test('shared chip selected state remains visually represented and accessible', async () => {
    const renderer = await renderWithTheme(
      <AccessibleChip selected onPress={jest.fn()} accessibilityLabel="Selected filter">
        Selected filter
      </AccessibleChip>,
    );

    const chip = findAccessibleControl(renderer, 'Selected filter');
    expect(chip.props.accessibilityState.selected).toBe(true);
    expect(chip.props.style).toEqual(expect.arrayContaining([expect.objectContaining({ borderWidth: 1 })]));
  });

  test('shared status badge uses controlled non-interactive styling', async () => {
    const renderer = await renderWithTheme(<StatusBadge label="Approved" variant="success" />);

    expect(renderer.root.findAllByProps({ accessibilityRole: 'button' })).toHaveLength(0);
    expect(renderer.root.findAll(node =>
      Array.isArray(node.props.style) &&
      node.props.style.some((style: unknown) => !!(style && typeof style === 'object' && 'backgroundColor' in style)),
    ).length).toBeGreaterThan(0);
  });

  test('Employee affected control has correct metadata', async () => {
    const { renderer } = await renderInWorkspace(MyScheduleScreen, { api: fakeApi().get('/shifts', () => ({ items: [shift()] })) });

    const currentWeek = findAccessibleControl(renderer, 'This week');
    expect(currentWeek.props.accessibilityState.selected).toBe(true);
    expect(renderer.root.findAllByProps({ accessibilityHint: 'Opens shift details' }).length).toBeGreaterThan(0);
  });

  test('Manager affected control has correct metadata', async () => {
    const api = fakeApi()
      .get('/timesheets', () => ({ items: [timesheetItem()], counts: { pending: 1, approved: 0, rejected: 0 } }))
      .get('/swap-requests', () => ({ items: [] }));
    const { renderer } = await renderInWorkspace(ApprovalsScreen, { api, user: { memberships: [asRole('manager')] } });

    expect(renderer.root.findAllByProps({ accessibilityHint: 'Opens timesheet details' }).length).toBeGreaterThan(0);
  });

  test('Owner affected control has correct metadata', async () => {
    const api = fakeApi()
      .get('/pay-periods', () => ({ items: [payPeriod()] }))
      .get('/payroll-records', () => payrollList([payrollRecord()]));
    const { renderer } = await renderInWorkspace(PayrollScreen, { api, user: { memberships: [asRole('owner')] } });

    expect(renderer.root.findAllByProps({ accessibilityHint: 'Opens payroll details' }).length).toBeGreaterThan(0);
  });

  test('CR-012 representative disabled submit behavior remains intact', async () => {
    const api = fakeApi().get('/cash-requests', () => ({ items: [] }));
    const { renderer } = await renderInWorkspace(CashRequestScreen, { api, user: { memberships: [asRole('manager')] } });

    expect(renderer.root.findAll(node => node.props.accessibilityState?.disabled === true).length).toBeGreaterThan(0);
  });

  test('Owner representative screen uses shared approval chips and buttons', async () => {
    const api = fakeApi()
      .get('/timesheets', () => ({ items: [timesheetItem()], counts: { pending: 1, approved: 0, rejected: 0 } }))
      .get('/swap-requests', () => ({ items: [] }))
      .get('/staff-requests', () => ({ items: [staffRequest()] }))
      .get('/cash-requests', () => ({ items: [cashRequest()] }));
    const { renderer } = await renderInWorkspace(OwnerApprovalsScreen, { api, user: { memberships: [asRole('owner')] } });

    expect(renderer.root.findAll(node => node.props.accessibilityState?.selected === true).length).toBeGreaterThan(0);
    expect(renderer.root.findAllByProps({ accessibilityRole: 'button' }).length).toBeGreaterThan(0);
  });

  test('en/ka/ru locale parity includes accessibility text', () => {
    expect(flattenKeys(ka).sort()).toEqual(flattenKeys(en).sort());
    expect(flattenKeys(ru).sort()).toEqual(flattenKeys(en).sort());
    expect(en.accessibility.labels.notifications).toBeTruthy();
    expect(ka.accessibility.labels.notifications).toBeTruthy();
    expect(ru.accessibility.labels.notifications).toBeTruthy();
  });
});
