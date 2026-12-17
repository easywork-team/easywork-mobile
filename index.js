/**
 * @format
 */

import { AppRegistry } from 'react-native';
import App from './App';
import { name as appName } from './app.json';
import { setSocialIdentityProvider } from './src/auth/socialAuth';
import { bundledSocialConfig, createNativeSocialProvider } from './src/auth/nativeSocialProvider';
import { appRuntime } from './src/runtime/appRuntime';
import { installNativePush } from './src/runtime/nativePush';
import { installGeofencing } from './src/geofence/nativeGeofence';

// Google / Apple sign-in through the native SDKs; tests register their own provider.
setSocialIdentityProvider(createNativeSocialProvider(bundledSocialConfig()));

// Push and geofencing register background handlers, so they must exist before any component mounts
// (Android starts headless tasks for them, iOS relaunches the app in the background).
installNativePush();
installGeofencing(appRuntime);

AppRegistry.registerComponent(appName, () => App);
