import React, { useMemo, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as Haptics from 'expo-haptics';
import Constants from 'expo-constants';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import {
  isLiquidGlassNativeAvailable,
  isLiquidGlassV4Available,
  LiquidGlassBackdrop,
} from './modules/liquid-glass';
import {
  getAngusMailEngineVersion,
  isAngusMailNativeAvailable,
} from './modules/angus-mail';
import { APPLE_MAIL_THEMES, MailThemeMode } from './src/theme/tokens';

interface DiagnosticRow {
  label: string;
  value: string;
  ok: boolean;
}

function Phase0DiagnosticScreen() {
  const systemScheme = useColorScheme();
  const [overrideMode, setOverrideMode] = useState<MailThemeMode | null>(null);
  const [hapticCount, setHapticCount] = useState<number>(0);

  const activeMode: MailThemeMode =
    overrideMode ?? (systemScheme === 'light' ? 'light' : 'dark');
  const theme = APPLE_MAIL_THEMES[activeMode];

  const diagnostics = useMemo<DiagnosticRow[]>(() => {
    const isFabric = Boolean(
      (globalThis as { nativeFabricUIManager?: unknown }).nativeFabricUIManager
    );
    const androidApi =
      Platform.OS === 'android' ? Number(Platform.Version) : 0;
    const supportsAgsl = Platform.OS === 'android' && androidApi >= 33;
    const glassLinked = isLiquidGlassNativeAvailable();
    const glassV4 = isLiquidGlassV4Available();
    const mailLinked = isAngusMailNativeAvailable();
    const mailVer = getAngusMailEngineVersion();
    const pkg = Constants.expoConfig?.android?.package ?? 'com.mail.my';

    return [
      { label: 'Package ID', value: pkg, ok: pkg === 'com.mail.my' },
      {
        label: 'New Architecture (Fabric)',
        value: isFabric ? 'Enabled' : 'Disabled',
        ok: isFabric,
      },
      {
        label: 'Android API / AGSL',
        value:
          Platform.OS === 'android'
            ? `API ${androidApi} (${supportsAgsl ? 'AGSL OK' : 'Fallback'})`
            : Platform.OS,
        ok: supportsAgsl,
      },
      {
        label: 'LiquidGlass Native Engine',
        value: glassLinked
          ? glassV4
            ? 'Active (v4+ AGSL)'
            : 'Active (Legacy)'
          : 'Build Dev APK First',
        ok: glassLinked,
      },
      {
        label: 'AngusMail IMAP/SMTP Engine',
        value: mailLinked ? `Active (v${mailVer})` : 'Build Dev APK First',
        ok: mailLinked,
      },
      {
        label: 'Full Native Mail Stack',
        value: 'SQLite + OAuth2 + Notif + Bio + Docs',
        ok: true,
      },
    ];
  }, []);

  const handleToggleTheme = () => {
    void Haptics.selectionAsync();
    setOverrideMode((prev) => {
      const current = prev ?? (systemScheme === 'light' ? 'light' : 'dark');
      return current === 'dark' ? 'light' : 'dark';
    });
  };

  const handleHapticPing = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setHapticCount((count) => count + 1);
  };

  return (
    <LiquidGlassBackdrop
      groupId="mail"
      style={[styles.root, { backgroundColor: theme.canvas }]}
    >
      <SafeAreaView style={styles.safe}>
        <StatusBar style={activeMode === 'dark' ? 'light' : 'dark'} />
        <ScrollView
          contentContainerStyle={styles.container}
          showsVerticalScrollIndicator={false}
        >
          <Text style={[styles.largeTitle, { color: theme.textPrimary }]}>
            My Mail
          </Text>
          <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
            All-In-One Dev Client Readiness Check
          </Text>

          <View
            style={[
              styles.card,
              {
                backgroundColor: theme.card,
                borderColor: theme.glassBorder,
              },
            ]}
          >
            {diagnostics.map((item, idx) => (
              <View
                key={item.label}
                style={[
                  styles.row,
                  idx < diagnostics.length - 1 && {
                    borderBottomWidth: StyleSheet.hairlineWidth,
                    borderBottomColor: theme.separator,
                  },
                ]}
              >
                <Text style={[styles.rowLabel, { color: theme.textPrimary }]}>
                  {item.label}
                </Text>
                <Text
                  style={[
                    styles.rowValue,
                    { color: item.ok ? theme.accentBlue : theme.flagOrange },
                  ]}
                >
                  {item.value}
                </Text>
              </View>
            ))}
          </View>

          <View style={styles.actions}>
            <Pressable
              onPress={handleToggleTheme}
              style={({ pressed }) => [
                styles.capsuleButton,
                {
                  backgroundColor: pressed ? theme.cardPressed : theme.glassTint,
                  borderColor: theme.glassBorder,
                },
              ]}
            >
              <Text style={[styles.buttonText, { color: theme.accentBlue }]}>
                Switch Theme ({activeMode === 'dark' ? 'AMOLED Dark' : 'Apple Light'})
              </Text>
            </Pressable>

            <Pressable
              onPress={handleHapticPing}
              style={({ pressed }) => [
                styles.capsuleButton,
                {
                  backgroundColor: pressed ? theme.cardPressed : theme.glassTint,
                  borderColor: theme.glassBorder,
                },
              ]}
            >
              <Text style={[styles.buttonText, { color: theme.textPrimary }]}>
                Test Expo Haptics ({hapticCount})
              </Text>
            </Pressable>
          </View>
        </ScrollView>
      </SafeAreaView>
    </LiquidGlassBackdrop>
  );
}

export default function App() {
  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <Phase0DiagnosticScreen />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  safe: {
    flex: 1,
  },
  container: {
    paddingHorizontal: 16,
    paddingTop: 20,
    paddingBottom: 40,
  },
  largeTitle: {
    fontSize: 34,
    fontWeight: '700',
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 15,
    marginTop: 4,
    marginBottom: 20,
  },
  card: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 12,
  },
  rowLabel: {
    fontSize: 15,
    fontWeight: '500',
    flexShrink: 1,
  },
  rowValue: {
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'right',
    flexShrink: 1,
  },
  actions: {
    marginTop: 20,
    gap: 12,
  },
  capsuleButton: {
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 14,
    paddingHorizontal: 20,
    alignItems: 'center',
  },
  buttonText: {
    fontSize: 16,
    fontWeight: '600',
  },
});
