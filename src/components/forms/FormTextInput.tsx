import React from 'react';
import { StyleSheet } from 'react-native';
import { HelperText, TextInput } from 'react-native-paper';

type Props = React.ComponentProps<typeof TextInput> & {
  errorText?: string;
  helperText?: string;
};

export const FormTextInput: React.FC<Props> = ({ errorText, helperText, style, ...props }) => (
  <>
    <TextInput
      {...props}
      mode="outlined"
      style={[styles.input, style]}
      error={Boolean(errorText)}
      accessibilityHint={errorText || props.accessibilityHint}
    />
    {(errorText || helperText) && (
      <HelperText type={errorText ? 'error' : 'info'} visible accessibilityLiveRegion="polite">
        {errorText || helperText}
      </HelperText>
    )}
  </>
);

const styles = StyleSheet.create({
  input: {
    backgroundColor: '#FFFFFF',
  },
});
