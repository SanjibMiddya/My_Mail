import './src/services/backgroundSync';
import React from 'react';
import { StyleSheet } from 'react-native';
import { useFonts } from 'expo-font';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppleMailApp } from './src/screens/AppleMailApp';
import { SF_PRO_FONT_ASSETS } from './src/theme/sfProFonts';

export default function App() {
  useFonts(SF_PRO_FONT_ASSETS);

  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <AppleMailApp />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});
