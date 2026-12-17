import React from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import { PaperProvider } from 'react-native-paper';
import i18n, { initI18n } from '../src/i18n';
import lightTheme from '../src/theme';
import { AuthScreenLayout } from '../src/ui';
import { LoginScreen } from '../src/screens/auth/LoginScreen';
import { getTimeOffLayout, TimeOffScreen } from '../src/screens/employee/TimeOffScreen';
import { renderInWorkspace } from './support/render';

const renderWithTheme = async (node: React.ReactElement) => {
  let renderer: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(<PaperProvider theme={lightTheme}>{node}</PaperProvider>);
  });
  return renderer!;
};

const activeRenderers: ReactTestRenderer.ReactTestRenderer[] = [];

describe('agent harness mobile improvements', () => {
  beforeEach(async () => {
    await initI18n();
    await ReactTestRenderer.act(async () => {
      await i18n.changeLanguage('en');
    });
  });

  afterEach(() => {
    activeRenderers.splice(0).forEach(renderer => {
      ReactTestRenderer.act(() => renderer.unmount());
    });
  });

  test('auth screens use a scrollable, width-constrained layout', async () => {
    const renderer = await renderWithTheme(
      <LoginScreen navigation={{ navigate: jest.fn() } as any} />,
    );
    activeRenderers.push(renderer);

    expect(renderer.root.findAllByType(AuthScreenLayout)).toHaveLength(1);
    const scroll = renderer.root.findByType(ScrollView);
    expect(scroll.props.keyboardShouldPersistTaps).toBe('handled');
    expect(scroll.props.contentContainerStyle).toEqual(
      expect.arrayContaining([expect.objectContaining({ flexGrow: 1 })]),
    );
  });

  test('time-off layout stacks controls on compact phones', () => {
    expect(getTimeOffLayout(320)).toEqual({ compact: true, dateFieldsStacked: true });
    expect(getTimeOffLayout(412)).toEqual({ compact: false, dateFieldsStacked: false });
  });

  test('time-off type controls expose selected state and 48dp targets', async () => {
    const { renderer } = await renderInWorkspace(TimeOffScreen);

    const vacation = renderer.root.find(
      node => node.props.accessibilityLabel === 'Vacation' && node.props.accessibilityRole === 'button',
    );
    expect(vacation.props.accessibilityState.selected).toBe(true);
    expect(StyleSheet.flatten(vacation.props.style)).toEqual(
      expect.objectContaining({ minHeight: 48 }),
    );
  });
});
