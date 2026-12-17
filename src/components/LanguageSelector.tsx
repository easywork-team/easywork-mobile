import React from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { SegmentedButtons, Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { changeLanguage, SupportedLanguage } from '../i18n';
import { AccountButton } from './accessibility/AccountButton';

type Props = {
  showHint?: boolean;
};

export const LanguageSelector: React.FC<Props> = ({ showHint = false }) => {
  const { i18n, t } = useTranslation();
  const selectedLanguage = i18n.language === 'ka' || i18n.language === 'ru' ? i18n.language : 'en';
  const { width, fontScale } = useWindowDimensions();
  const compact = width < 380 || fontScale > 1.2;
  const choices: Array<{ value: SupportedLanguage; label: string }> = [
    { value: 'en', label: t('language.english') },
    { value: 'ka', label: t('language.georgian') },
    { value: 'ru', label: t('language.russian') },
  ];

  return (
    <View style={styles.container}>
      <Text variant="labelLarge" style={styles.label}>
        {t('language.label')}
      </Text>
      {compact ? choices.map(choice => <AccountButton key={choice.value}
        mode={selectedLanguage === choice.value ? 'contained' : 'outlined'}
        accessibilityState={{ selected: selectedLanguage === choice.value }}
        onPress={() => changeLanguage(choice.value)}>{choice.label}</AccountButton>) : <SegmentedButtons
        value={selectedLanguage}
        onValueChange={value => changeLanguage(value as SupportedLanguage)}
        buttons={choices.map(choice => ({ ...choice, style: styles.segment, labelStyle: styles.segmentLabel }))}
        density="regular"
      />}
      {showHint && (
        <Text variant="bodySmall" style={styles.hint}>
          {t('language.selectorHint')}
        </Text>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { gap: 8 },
  segment: { minHeight: 48 },
  segmentLabel: { paddingVertical: 4 },
  label: { color: '#5F5F5F', fontWeight: '700' },
  hint: { color: '#5F5F5F' },
});
