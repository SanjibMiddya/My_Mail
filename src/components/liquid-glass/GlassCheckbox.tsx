import React, { useCallback, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import Svg, { Path } from 'react-native-svg';
import {
  isLiquidGlassControlAvailable,
  LiquidGlassControlView,
} from '../../../modules/liquid-glass';
import { useGlassStyleMode } from '../../theme/glassPreset';
import { glassTokens } from './controls/glass/tokens';

const HAS_NATIVE_CONTROL = isLiquidGlassControlAvailable();

export interface GlassCheckboxProps {
  checked?: boolean;
  onChange?: (checked: boolean) => void;
  label?: string;
  description?: string;
  isDark?: boolean;
  color?: string;
  shape?: 'rounded' | 'circle';
  size?: 'sm' | 'md' | 'lg';
  disabled?: boolean;
  swell?: number;
  groupId?: string;
  style?: StyleProp<ViewStyle>;
}

const BOX_SIZES = { sm: 20, md: 24, lg: 30 } as const;

export const GlassCheckbox: React.FC<GlassCheckboxProps> = ({
  checked = false,
  onChange,
  label,
  description,
  isDark = true,
  color,
  shape = 'rounded',
  size = 'md',
  disabled = false,
  groupId = 'mail_settings',
  style,
}) => {
  const mode = useGlassStyleMode();
  const tokens = isDark ? glassTokens.dark : glassTokens.light;
  const accent = color ?? tokens.accent;
  const box = BOX_SIZES[size];
  const hostSize = box + 24;
  const [pressed, setPressed] = useState(false);

  const toggle = useCallback(() => {
    if (disabled) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onChange?.(!checked);
  }, [checked, disabled, onChange]);

  const useNative = HAS_NATIVE_CONTROL && mode !== 'solid';

  return (
    <Pressable
      disabled={disabled}
      onPress={toggle}
      onPressIn={() => {
        if (!disabled) setPressed(true);
      }}
      onPressOut={() => setPressed(false)}
      accessibilityRole="checkbox"
      accessibilityState={{ checked, disabled }}
      style={[styles.row, { opacity: disabled ? 0.45 : 1 }, style]}
    >
      <View
        style={[
          styles.host,
          { width: hostSize, height: hostSize, margin: -10 },
        ]}
      >
        {useNative ? (
          <LiquidGlassControlView
            groupId={groupId}
            controlType="checkbox"
            isDark={isDark}
            accentColor={accent}
            shapeCircle={shape === 'circle'}
            trackWidth={box}
            trackHeight={box}
            value={checked ? 1 : 0}
            pressed={pressed}
            restFrost={0}
            style={StyleSheet.absoluteFill}
          />
        ) : (
          <View
            style={{
              width: box,
              height: box,
              borderRadius: shape === 'circle' ? box / 2 : box * 0.3,
              backgroundColor: checked ? accent : isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.08)',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {checked ? (
              <Svg width={box * 0.72} height={box * 0.72} viewBox="0 0 24 24" fill="none">
                <Path
                  d="M5 13l4.5 4.5L19 8"
                  stroke="#FFFFFF"
                  strokeWidth={3}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </Svg>
            ) : null}
          </View>
        )}
      </View>

      {label ? (
        <View style={styles.labelCol}>
          <Text style={[styles.label, { color: tokens.text }]}>{label}</Text>
          {description ? (
            <Text style={[styles.desc, { color: tokens.textMuted }]}>{description}</Text>
          ) : null}
        </View>
      ) : null}
    </Pressable>
  );
};

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  host: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  labelCol: {
    flexShrink: 1,
  },
  label: {
    fontSize: 15,
    fontWeight: '600',
  },
  desc: {
    fontSize: 12,
    marginTop: 1,
  },
});

export default GlassCheckbox;
