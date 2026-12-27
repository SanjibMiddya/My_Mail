import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SfMailIcon } from './SfMailIcons';
import * as Haptics from 'expo-haptics';
import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import Animated, {
  FadeIn,
  FadeOut,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import type { MailThemeTokens } from '../theme/tokens';
import { AppleGlassCapsule } from './AppleMailGlass';

const PIN_KEY = 'mymail_security_pin_v1';

export async function saveAppLockPin(pin: string): Promise<void> {
  await SecureStore.setItemAsync(PIN_KEY, pin, {
    keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
  });
}

export async function getAppLockPin(): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(PIN_KEY);
  } catch {
    return null;
  }
}

export async function clearAppLockPin(): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(PIN_KEY);
  } catch {
    // Ignore
  }
}

interface Props {
  visible: boolean;
  theme: MailThemeTokens;
  groupId?: string;
  biometricEnabled: boolean;
  pinEnabled: boolean;
  onUnlock: () => void;
}

const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'];

const AppLockOverlayInner: React.FC<Props> = ({
  visible,
  theme,
  groupId = 'mail_boxes',
  biometricEnabled,
  pinEnabled,
  onUnlock,
}) => {
  const [pinEntry, setPinEntry] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const shakeX = useSharedValue(0);
  const shakeStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shakeX.value }],
  }));

  const promptBiometric = useCallback(async () => {
    try {
      const hasHw = await LocalAuthentication.hasHardwareAsync();
      const enrolled = await LocalAuthentication.isEnrolledAsync();
      if (!hasHw || !enrolled) {
        if (!pinEnabled) onUnlock();
        return;
      }
      const res = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Unlock My Mail',
        fallbackLabel: pinEnabled ? 'Use PIN' : 'Use Device Passcode',
        disableDeviceFallback: pinEnabled,
      });
      if (res.success) {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setPinEntry('');
        setErrorMsg(null);
        onUnlock();
      }
    } catch {
      // Allow PIN fallback
    }
  }, [onUnlock, pinEnabled]);

  useEffect(() => {
    if (visible && biometricEnabled) {
      void promptBiometric();
    }
  }, [visible, biometricEnabled, promptBiometric]);

  if (!visible) return null;

  const handleDigit = async (key: string) => {
    void Haptics.selectionAsync();
    setErrorMsg(null);

    if (key === 'del') {
      setPinEntry((prev) => prev.slice(0, -1));
      return;
    }
    if (!key || pinEntry.length >= 4) return;

    const next = pinEntry + key;
    setPinEntry(next);

    if (next.length === 4) {
      const stored = await getAppLockPin();
      if (!stored || next === stored) {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setPinEntry('');
        onUnlock();
      } else {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        setErrorMsg('Incorrect PIN');
        shakeX.value = withSequence(
          withTiming(-12, { duration: 48 }),
          withTiming(12, { duration: 48 }),
          withTiming(-9, { duration: 44 }),
          withTiming(9, { duration: 44 }),
          withSpring(0, { damping: 18, stiffness: 420 })
        );
        setTimeout(() => setPinEntry(''), 280);
      }
    }
  };

  return (
    <Animated.View
      entering={FadeIn.duration(200)}
      exiting={FadeOut.duration(180)}
      style={[styles.overlay, { backgroundColor: theme.canvas }]}
    >
      <View style={styles.headerBlock}>
        <View style={[styles.lockCircle, { backgroundColor: 'rgba(10,132,255,0.16)' }]}>
          <SfMailIcon name="lock-closed" size={32} color={theme.accentBlue} />
        </View>
        <Text style={[styles.title, { color: theme.textPrimary }]}>My Mail Locked</Text>
        <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
          {pinEnabled ? 'Enter your 4-digit PIN or use Biometrics' : 'Authenticate to continue'}
        </Text>
      </View>

      {pinEnabled && (
        <>
          <Animated.View style={[styles.dotsRow, shakeStyle]}>
            {[0, 1, 2, 3].map((idx) => (
              <View
                key={idx}
                style={[
                  styles.pinDot,
                  {
                    borderColor: theme.accentBlue,
                    backgroundColor:
                      idx < pinEntry.length ? theme.accentBlue : 'transparent',
                  },
                ]}
              />
            ))}
          </Animated.View>

          {errorMsg ? (
            <Text style={[styles.errText, { color: theme.destructiveRed }]}>{errorMsg}</Text>
          ) : (
            <View style={{ height: 20 }} />
          )}

          <View style={styles.keypad}>
            {DIGITS.map((k, idx) => (
              <Pressable
                key={`${k}_${idx}`}
                disabled={!k}
                onPress={() => void handleDigit(k)}
                style={({ pressed }) => [
                  styles.keyBtn,
                  !k && { opacity: 0 },
                  k !== '' && {
                    backgroundColor: pressed ? theme.cardPressed : theme.card,
                    borderColor: theme.glassBorder,
                  },
                ]}
              >
                {k === 'del' ? (
                  <SfMailIcon name="backspace-outline" size={24} color={theme.textPrimary} />
                ) : (
                  <Text style={[styles.keyText, { color: theme.textPrimary }]}>{k}</Text>
                )}
              </Pressable>
            ))}
          </View>
        </>
      )}

      {biometricEnabled && (
        <AppleGlassCapsule
          theme={theme}
          groupId={groupId}
          borderRadius={24}
          blurRadius={22}
          interactive
          onPress={() => void promptBiometric()}
          style={styles.bioBtn}
          contentStyle={styles.bioContent}
        >
          <SfMailIcon name="finger-print" size={22} color={theme.accentBlue} />
          <Text style={[styles.bioText, { color: theme.accentBlue }]}>
            Unlock with Biometrics
          </Text>
        </AppleGlassCapsule>
      )}
    </Animated.View>
  );
};

export const AppLockOverlay = React.memo(AppLockOverlayInner);

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 9999,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
    gap: 18,
  },
  headerBlock: { alignItems: 'center', gap: 8 },
  lockCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  title: { fontSize: 24, fontWeight: '700', letterSpacing: -0.3 },
  subtitle: { fontSize: 14, textAlign: 'center' },
  dotsRow: { flexDirection: 'row', gap: 18, marginTop: 6 },
  pinDot: { width: 15, height: 15, borderRadius: 7.5, borderWidth: 2 },
  errText: { fontSize: 13.5, fontWeight: '600', height: 20 },
  keypad: {
    width: 264,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 14,
  },
  keyBtn: {
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyText: { fontSize: 26, fontWeight: '500' },
  bioBtn: {
    height: 48,
    paddingHorizontal: 22,
    marginTop: 8,
  },
  bioContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  bioText: { fontSize: 15.5, fontWeight: '600' },
});

