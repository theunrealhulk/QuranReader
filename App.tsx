import React from 'react';
import { I18nManager } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { NavigationContainer, DefaultTheme } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useFonts, Cairo_400Regular, Cairo_500Medium, Cairo_600SemiBold, Cairo_700Bold } from '@expo-google-fonts/cairo';
import { RootNavigator } from './src/navigation/RootNavigator';
import { SettingsProvider } from './src/theme/settings';

// Opt out of system-driven RTL so navigation and native views keep the same
// LTR layout on every device language. Native takes effect on next app reload;
// per-screen `direction: 'ltr'` covers the current launch.
I18nManager.allowRTL(false);
I18nManager.forceRTL(false);

const navTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    background: '#F6FAF7',
  },
};

export default function App() {
  // Load fonts in background; render app immediately to avoid infinite loading on device.
  useFonts({
    Cairo_400Regular,
    Cairo_500Medium,
    Cairo_600SemiBold,
    Cairo_700Bold,
    AbdoMaster: require('./ttf/abdomaster-demibold__.ttf'),
    AdobeNaskh: require('./ttf/adobe_naskh_medium.ttf'),
    AdvertisingBold: require('./ttf/advertisingbold_regular.ttf'),
    AdwaAssalaf: require('./ttf/adwa-assalaf_bold.ttf'),
    AmiriQuran: require('./ttf/4_5805562707671255223.ttf'),
    Othmani: require('./ttf/Othmani.ttf'),
    KFGQPCUthmanic: require('./ttf/ARAB FONTS.ttf'),
  });

  return (
    <SafeAreaProvider>
      <SettingsProvider>
        <NavigationContainer theme={navTheme}>
          <StatusBar style="dark" />
          <RootNavigator />
        </NavigationContainer>
      </SettingsProvider>
    </SafeAreaProvider>
  );
}
