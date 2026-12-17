import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { PaperProvider } from 'react-native-paper';
import lightTheme from '../../src/theme';
import { createRuntime, AppRuntime } from '../../src/runtime/runtime';
import { RuntimeProvider } from '../../src/runtime/RuntimeContext';
import { Workspace, WorkspaceContext } from '../../src/runtime/WorkspaceContext';
import { memoryStore } from '../../src/auth/secureStore';
import { parseCurrentUser } from '../../src/api/users';
import { FakeApi, fakeApi } from './fakeApi';
import { currentUser, tokens } from './fixtures';

export const BASE_URL = 'http://api.test';

/** A runtime wired to the fake backend with in-memory secret stores. */
export function testRuntime(api: FakeApi = fakeApi(), stores = { refresh: memoryStore(), invitation: memoryStore() }) {
  const runtime = createRuntime(BASE_URL, stores, { fetch: api.fetch });
  return { runtime, api, stores };
}

/** Signs in through the real password flow against the fake backend. */
export async function signIn(runtime: AppRuntime, api: FakeApi) {
  api.post('/auth/sessions', () => tokens(1));
  await runtime.session.signIn(() => runtime.auth.passwordSession('nino@example.ge', 'secret-password'));
}

/** Lets pending promises and React updates settle. */
export async function flush(times = 5) {
  for (let i = 0; i < times; i++) {
    await ReactTestRenderer.act(async () => { await new Promise<void>(resolve => setTimeout(resolve, 0)); });
  }
}

export const nodeText = (node: ReactTestRenderer.ReactTestInstance | string): string =>
  typeof node === 'string' ? node : node.children.map(nodeText).join('');

type JsonNode = ReturnType<ReactTestRenderer.ReactTestRenderer['toJSON']>;
const collect = (node: JsonNode | string): string => {
  if (!node) return '';
  if (typeof node === 'string') return node;
  if (Array.isArray(node)) return node.map(collect).join(' | ');
  const label = node.props?.accessibilityLabel;
  const children = node.children ?? [];
  // Text runs inside one <Text> read as one string ("09:00 - 17:00").
  const inner = node.type === 'Text' && children.every(child => typeof child === 'string') ? children.join('') : children.map(collect).join(' | ');
  return [typeof label === 'string' ? label : '', inner].filter(Boolean).join(' | ');
};

/** All rendered text and accessibility labels, joined. */
export const textOf = (renderer: ReactTestRenderer.ReactTestRenderer) => collect(renderer.toJSON());

const mounted: ReactTestRenderer.ReactTestRenderer[] = [];
afterEach(() => {
  mounted.splice(0).forEach(renderer => ReactTestRenderer.act(() => { renderer.unmount(); }));
});

/** The innermost pressable element whose text contains `label`. */
export function pressable(renderer: ReactTestRenderer.ReactTestRenderer, label: string) {
  const matches = renderer.root.findAll(node => typeof node.props.onPress === 'function' && nodeText(node).includes(label));
  if (!matches.length) throw new Error(`No pressable with text "${label}"`);
  return matches[matches.length - 1];
}

export async function press(renderer: ReactTestRenderer.ReactTestRenderer, label: string) {
  const target = pressable(renderer, label);
  await ReactTestRenderer.act(async () => { target.props.onPress(); });
  await flush();
}

export const navigationMock = () => ({
  navigate: jest.fn(), goBack: jest.fn(), popToTop: jest.fn(), replace: jest.fn(), reset: jest.fn(), setOptions: jest.fn(),
});

export async function render(node: React.ReactElement, runtime: AppRuntime | null) {
  let renderer: ReactTestRenderer.ReactTestRenderer | undefined;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(
      <PaperProvider theme={lightTheme}><RuntimeProvider runtime={runtime}>{node}</RuntimeProvider></PaperProvider>,
    );
  });
  mounted.push(renderer!);
  await flush();
  return renderer!;
}

/**
 * Renders a workspace screen for a signed-in user with a selected organization.
 * Only the `fetch` boundary is fake; session, tenant scope and API modules are real.
 */
export async function renderInWorkspace(
  Screen: React.ComponentType<any>,
  options: { api?: FakeApi; user?: Record<string, unknown>; params?: Record<string, unknown>; membershipIndex?: number } = {},
) {
  const { runtime, api } = testRuntime(options.api);
  await signIn(runtime, api);
  const user = parseCurrentUser(currentUser(options.user));
  runtime.tenant.select(user.memberships[options.membershipIndex ?? 0]);
  const navigation = navigationMock();
  const workspace: Workspace = {
    user, tenant: runtime.tenant.current()!, api: runtime.tenant,
    reloadUser: jest.fn(async () => user), switchOrganization: jest.fn(), signOut: jest.fn(),
  };
  const renderer = await render(
    <WorkspaceContext.Provider value={workspace}>
      <Screen navigation={navigation} route={{ key: 'test', name: 'Test', params: options.params ?? {} }} />
    </WorkspaceContext.Provider>,
    runtime,
  );
  return { renderer, runtime, api, navigation, workspace };
}

/** Types into the Paper text input whose label (or accessibility label) is `label`. */
export async function typeInto(renderer: ReactTestRenderer.ReactTestRenderer, label: string, value: string) {
  const inputs = renderer.root.findAll(node => typeof node.props.onChangeText === 'function' &&
    (node.props.label === label || node.props.accessibilityLabel === label));
  if (!inputs.length) throw new Error(`No input labelled "${label}"`);
  await ReactTestRenderer.act(async () => { inputs[0].props.onChangeText(value); });
}

/** Whether the innermost pressable with `label` is disabled. */
export const isDisabled = (renderer: ReactTestRenderer.ReactTestRenderer, label: string) => {
  const matches = renderer.root.findAll(node => node.props.accessibilityState !== undefined && nodeText(node).includes(label));
  return matches.some(node => node.props.accessibilityState?.disabled === true);
};

/** Icon fonts render private-use code points next to button labels. */
const ICON_GLYPHS = /[\uE000-\uF8FF]|[\u{F0000}-\u{FFFFD}]/gu;

/** Presses the pressable whose whole text or accessibility label is exactly `label`. */
export async function pressExact(renderer: ReactTestRenderer.ReactTestRenderer, label: string) {
  const matches = renderer.root.findAll(node => typeof node.props.onPress === 'function' &&
    (nodeText(node).replace(ICON_GLYPHS, '').trim() === label || node.props.accessibilityLabel === label));
  if (!matches.length) throw new Error(`No pressable exactly "${label}"`);
  await ReactTestRenderer.act(async () => { matches[matches.length - 1].props.onPress(); });
  await flush();
}
