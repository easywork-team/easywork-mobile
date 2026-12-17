---
name: react-native-mobile-engineering
description: Engineer EasyWork React Native 0.85 mobile features using the existing React Navigation, Paper, TypeScript, i18next, prototype state, AsyncStorage, Jest, Hermes, and Android architecture. Load for source, test, navigation, state, async, or native changes; skip for Git-only work.
---

# EasyWork React Native Engineering

## When to load

Load when changing TypeScript/React Native source, tests, navigation, state, localization, deep links, Android files, or build behavior. Combine with `mobile-design-ux` for UI and `mobile-app-verification` for final runtime checks. It is unnecessary for Git-only operations.

## Architecture and components

- `App.tsx` owns providers and linking; `src/navigation` owns typed stacks/tabs; screens orchestrate flows; `src/ui` and `src/components` provide reusable presentation; `src/auth`, `src/data`, and `src/utils` contain prototype domain/state logic.
- Keep screens focused on orchestration. Extract repeated layout or behavior only after a real second use.
- Use function components and explicit props. Prefer `NativeStackScreenProps`/typed navigation over `any` for new work.
- Preserve role boundaries for employee, manager, and owner navigation.

## State, async, and lifecycle

- Keep local UI state local. This prototype uses module state for demo sessions and AsyncStorage only for language; do not introduce a state library without a proven need.
- Disable async actions while active, expose busy state, handle rejection, and restore loading in `finally`.
- Clean up timers/subscriptions on unmount. Guard stale async completion when work can outlive a screen.
- Do not implement Keycloak or replace the prototype authentication architecture in unrelated work.
- Treat secure credentials/tokens as sensitive; never log them or store them in plain AsyncStorage. Use a reviewed secure-storage solution when real authentication arrives.

## Navigation, links, and app state

- Update `RootStackParamList` before using a route and keep deep-link mappings aligned with manifest intent filters.
- Preserve pending invitation state through the documented prototype flow.
- Test missing/stale IDs and unauthorized role destinations through recovery behavior.
- Consider Android back behavior, keyboard resize, foreground/background transitions, and interrupted operations.

## Rendering and forms

- Use `FlatList` for large lists and bounded `ScrollView` for forms/small dashboards. Keep list keys stable.
- Avoid premature memoization; measure or identify expensive rerenders first.
- Use theme tokens and shared accessible controls. Ensure touch size, labels, roles, hints, and state.
- Validate user-observable input, show inline localized feedback, pick correct keyboard/autocapitalization, dismiss or avoid trapping the keyboard, and prevent duplicate submission.
- Provide actionable loading, retry, empty, error, and success states. Do not swallow API/network errors when a real service is added.

## Networking and localization

- There is currently no mobile API layer; do not claim otherwise. Add a small typed service boundary before introducing real fetch calls, with cancellation/timeouts, status-aware errors, and retry only for safe operations.
- Keep UI copy in `src/locales/en.json`, `ka.json`, and `ru.json`; preserve exact key parity and English fallback. Business/mock content may remain untranslated only where documented.

## Testing and completion

- Test behavior through visible text, accessibility state, navigation calls, validation results, and recovery outcomes. Mock only external boundaries; avoid snapshot-only primary coverage.
- Add unit tests for pure logic and component/integration tests for changed flows. Include compact layout, accessibility, async disabled state, navigation, deep-link, or error recovery tests as relevant.
- Run `npm run harness:validate`, lint, `npm run typecheck`, relevant tests, full Jest, `npm run android:release`, and interactive ADB verification. Review the final diff and report every result and limitation.
