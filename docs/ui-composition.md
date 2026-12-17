# Mobile UI Composition

This refactor formalizes the mobile UI library as an internal React module under `src/ui`. It is not a separate npm package. The module re-exports existing shared controls and adds composition primitives that preserve the current rendered UI.

## Structure

- `src/ui/layout`: screen shell and scroll composition.
- `src/ui/components`: card wrappers around the existing Paper/accessibility primitives.
- `src/ui/feedback`: empty, loading, and error state composition.
- `src/ui/forms`: form sections, field groups, and action containers.
- `src/ui/lists`: list sections and labels.
- `src/ui/navigation`: reusable role tab icon and tab option helpers.
- `src/ui/index.ts`: public mobile UI module barrel, including existing shared components.

## Principles

- Screens compose shared primitives; role screens provide data, copy, and permitted actions.
- Shared presentational components do not infer authorization from role names.
- Role authorization stays in route trees, session data, and domain utilities.
- Shared layouts own repeated shell behavior such as safe area, background, and scroll defaults.
- Shared headers and cards accept existing styles so migrated screens keep exact spacing, typography, radius, and color values.
- Role differences are passed as props or route configuration instead of copied visual implementations.
- Do not introduce a shared component when two screens only share incidental one-line style values.
- Do not normalize token values during structural refactors. If a current value has no token, keep the current value.
- Every UI composition change must pass visual comparison against the same role, device, theme, language, and navigation path.

## Building A Screen

Use `Screen` for the root safe-area surface and `ScreenScrollView` when the old screen used a vertical scroll view:

```tsx
<Screen style={styles.container}>
  <ScreenHeader
    title={t('manager.approvals.title')}
    titleStyle={styles.title}
    style={styles.header}
    right={<CountBadge count={approvals.length} />}
  />
  <ScreenScrollView contentContainerStyle={styles.scroll}>
    {approvals.map(renderApproval)}
  </ScreenScrollView>
</Screen>
```

`ScreenHeader` should receive the same `style`, `titleStyle`, and action elements the screen previously rendered inline. It should not be used to restyle titles or action spacing.

## Cards, Lists, And Forms

Use `ScreenCard` when the previous implementation was a Paper `Card` with a single `Card.Content`. Keep the existing `style`, `mode`, `elevation`, and `contentStyle` props.

Use `FormSection`, `FormFieldGroup`, and `FormActions` for repeated form structure. Validation stays in the domain form utilities. The `CashRequestScreen` keeps `validateCashRequestForm` and `FormTextInput`; only the repeated form card shell moved to `FormSection`.

Use `ListSectionLabel` and `ListSection` for repeated list labels/containers. Domain rows should stay domain-specific when their content differs.

## Feedback States

Use `EmptyState`, `LoadingState`, and `ErrorState` for repeated feedback composition. Preserve migrated screen styles by passing the existing `style`, `titleStyle`, `descriptionStyle`, icon size, and icon color.

## Navigation Composition

Role tabs are configured in `src/navigation/roleTabs.tsx`:

- `employeeTabRoutes`
- `managerTabRoutes`
- `ownerTabRoutes`
- `EmployeeTabs`
- `ManagerTabs`
- `OwnerTabs`

The route arrays are role-specific. Shared navigation helpers only render common tab icons and tab bar options. Do not combine all roles into one permissive navigator and hide buttons later; unauthorized routes must not be added to a role tab tree.

## When Not To Share

Keep a component local when sharing would:

- mix authorization with presentation;
- hide product-specific copy or action rules behind a large option object;
- change visual density, alignment, or state treatment;
- force unrelated domain rows into one component that is harder to read.

Visual invariance is the first acceptance criterion for any future migration.
