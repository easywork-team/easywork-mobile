import { NavigationProp, ParamListBase } from '@react-navigation/native';
import { AppRuntime } from '../runtime/runtime';

/** After sign-in: the workspace, with a pending invitation link opened on top of it. */
export function enterWorkspace(navigation: Pick<NavigationProp<ParamListBase>, 'reset'>, runtime: AppRuntime): void {
  const token = runtime.pendingInvitation.current();
  navigation.reset(token
    ? { index: 1, routes: [{ name: 'Workspace' }, { name: 'Invitation', params: { token } }] }
    : { index: 0, routes: [{ name: 'Workspace' }] });
}
