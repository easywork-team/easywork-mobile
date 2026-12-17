import React from 'react';
import { StyleSheet } from 'react-native';
import { AppButton } from './AccessibleControls';

/** Native account and API-backed screens keep usable targets at compact widths. */
export function AccountButton({ contentStyle, ...props }: React.ComponentProps<typeof AppButton>) {
  return <AppButton variant="text" {...props} contentStyle={[contentStyle, styles.content]} />;
}

const styles = StyleSheet.create({ content: { minHeight: 48, minWidth: 48 } });
