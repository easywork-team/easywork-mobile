---
name: mobile-design-ux
description: Review and improve EasyWork React Native mobile visual hierarchy, responsive layouts, accessibility, interaction states, forms, and device screenshots. Use for user-facing screen or reusable UI changes; skip for documentation-only or non-UI utility work.
---

# EasyWork Mobile Design and UX

## When to load

Load for screens, navigation UI, forms, feedback states, responsive behavior, accessibility, or screenshot review. Combine with `react-native-mobile-engineering` for implemented UI changes and `mobile-app-verification` before completion. It is unnecessary for isolated Git or documentation work.

## Project fit

EasyWork uses React Native Paper components, `StyleSheet`, `src/theme/tokens.ts`, shared primitives under `src/ui`, Material Community icons, safe-area-context, and English/Georgian/Russian i18next dictionaries. Reuse those systems; do not add a design framework.

## Visual hierarchy and tokens

- Start with the screen purpose, one clear heading, supporting context, then the primary action.
- Use `colors`, `spacing`, `radii`, `typography`, and `controlSizes`; add a minimal token only when repeated semantics are missing.
- Keep cards, form sections, and action rows consistent. Static cards must not look tappable; interactive cards need pressed feedback.
- Prefer readable Paper typography variants. Allow text wrapping and font scaling; never size a layout around English-only strings.
- Keep body and supporting copy at accessible contrast. Do not use `textMuted` for essential instructions.

## Mobile layout

- Respect safe-area insets and portrait orientation. Use scrolling for content that can exceed the viewport.
- Use flex, `maxWidth`, `useWindowDimensions`, and breakpoints driven by actual clipping. Avoid fixed screen widths.
- Treat widths below 380dp as compact: stack dense fields/actions when side-by-side content cannot remain readable.
- Check a standard phone around 390–430dp and a larger phone/tablet-like width when supported.
- Use `KeyboardAvoidingView` for editable forms, `keyboardShouldPersistTaps="handled"`, correct keyboard types, and enough bottom padding for the last action.
- Choose `FlatList` for large or changing collections; use `ScrollView` for bounded form/dashboard content.

## Accessibility and interaction

- Interactive targets must be at least 44x44dp; prefer 48dp for primary controls.
- Supply roles, concise labels, hints when outcome is not obvious, and selected/disabled/busy state. Hide decorative icons from accessibility.
- Associate form errors with their inputs through live helper text and an accessibility hint. Preserve readable errors after keyboard dismissal.
- Prevent duplicate submission while async work is active. Show loading, success, empty, and recoverable error states.
- Confirm destructive or irreversible actions and make the destructive choice visually distinct.
- Keep back navigation predictable and preserve draft state unless discarding it is explicit.
- Motion must clarify change, remain short, and never be the only signal. Avoid decorative animation; respect platform reduced-motion settings when adding motion.

## Review

Inspect screenshots plus the UI hierarchy on Android. Verify content visibility, wrapping, touch targets, keyboard behavior, scrolling, focus order, loading/error/empty/success states, and contrast on compact and standard widths. Record device, screen sizes, flows, and limitations.
