import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { colors } from '../../theme/tokens';

export type RoleTabRoute = {
  name: string;
  component: React.ComponentType<any>;
  icon: string;
  labelKey: string;
  initialParams?: Record<string, unknown>;
};

export const RoleTabIcon = ({
  icon,
  label,
  focused,
}: {
  icon: string;
  label: string;
  focused: boolean;
}) => (
  <View style={styles.tabIcon}>
    <MaterialCommunityIcons
      name={icon}
      size={24}
      color={focused ? colors.primary : colors.textMuted}
    />
    <Text
      numberOfLines={1}
      adjustsFontSizeToFit
      style={[styles.tabLabel, focused ? styles.tabLabelFocused : styles.tabLabelInactive]}>
      {label}
    </Text>
  </View>
);

export const createRoleTabScreenOptions = ({ includeShadow = false }: { includeShadow?: boolean } = {}) => ({
  headerShown: false,
  tabBarStyle: {
    height: 72,
    paddingBottom: 8,
    backgroundColor: colors.surface,
    borderTopColor: '#F0F0F0',
    elevation: 8,
    ...(includeShadow
      ? {
          shadowColor: colors.shadow,
          shadowOpacity: 0.08,
          shadowRadius: 8,
        }
      : null),
  },
  tabBarShowLabel: false,
});

export const createRoleTabBarIcon = (
  route: RoleTabRoute,
  t: (key: string) => string,
) => ({ focused }: { focused: boolean }) => (
  <RoleTabIcon icon={route.icon} label={t(route.labelKey)} focused={focused} />
);

const styles = StyleSheet.create({
  tabIcon: {
    alignItems: 'center',
    paddingTop: 4,
    width: 64,
  },
  tabLabel: {
    fontSize: 10,
    marginTop: 1,
  },
  tabLabelFocused: {
    color: colors.primary,
  },
  tabLabelInactive: {
    color: colors.textMuted,
  },
});
