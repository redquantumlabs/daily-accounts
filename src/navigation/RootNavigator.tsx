import React, { useEffect, useMemo, useState } from 'react';
import { NavigationContainer, DarkTheme, DefaultTheme } from '@react-navigation/native';
import { StatusBar } from 'react-native';

import { useThemeContext } from '../context/ThemeContext';
import { AlertProvider } from '../context/AlertContext';
import BottomTabs from './BottomTabs';
import AnimatedSplashScreen from '../components/AnimatedSplashScreen';

export default function RootNavigator() {
  const { isDarkTheme, accentColor } = useThemeContext();
  const [isSplashAnimationDone, setIsSplashAnimationDone] = useState(false);

  const navigationTheme = useMemo(() => {
    const base = isDarkTheme ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: { ...base.colors, primary: accentColor },
    };
  }, [isDarkTheme, accentColor]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setIsSplashAnimationDone(true);
    }, 2500);

    return () => clearTimeout(timer);
  }, []);

  if (!isSplashAnimationDone) {
    return <AnimatedSplashScreen accentColor={accentColor} />;
  }

  return (
    <NavigationContainer theme={navigationTheme}>
      <AlertProvider>
        <StatusBar backgroundColor={isDarkTheme ? '#121212' : '#ffffff'} barStyle={isDarkTheme ? 'light-content' : 'dark-content'} />
        <BottomTabs />
      </AlertProvider>
    </NavigationContainer>
  );
}
