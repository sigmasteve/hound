import { CommonActions, type NavigationContainerRefWithCurrent } from '@react-navigation/native';
import type { RootStackParamList } from './types';

// Opens a screen from outside the app (a tapped push, a widget or a code
// link) with Today right under it, so Back from it is one tap home (Steve,
// Dec 2026: "Home should be one-click away"). Before, it opened on top of
// whatever was showing, a game three screens deep included. The Today
// already at the bottom of the stack is kept (its key), so it doesn't
// reload; it's set to its Today tab.
export function openOverToday(
  ref: NavigationContainerRefWithCurrent<RootStackParamList>,
  name: string,
  params?: object,
): void {
  const state = ref.getRootState();
  const main = state?.routes.find((r) => r.name === 'Main');
  if (!state || !main) {
    // No Today in this stack (the welcome wizard): just open it.
    (ref.navigate as (n: string, p?: unknown) => void)(name, params);
    return;
  }
  ref.dispatch(
    CommonActions.reset({
      index: 1,
      routes: [
        { ...main, params: { ...((main.params as object | undefined) ?? {}), tab: 'home' } },
        { name, params },
      ],
    } as Parameters<typeof CommonActions.reset>[0]),
  );
}
