import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { MailThemeTokens } from '../../theme/tokens';
import { GlassActionButton } from './GlassActionButton';
import { GlassBadge } from './GlassBadge';
import { GlassButton } from './GlassButton';
import { GlassCard } from './GlassCard';
import { GlassCheckbox } from './GlassCheckbox';
import { GlassRangeSlider } from './GlassRangeSlider';
import { GlassSwitch } from './GlassSwitch';
import type { GlassSurface } from './glass-surface';

export interface Phase2ControlsLabProps {
  theme: MailThemeTokens;
  groupId?: string;
}

export const Phase2ControlsLab: React.FC<Phase2ControlsLabProps> = ({
  theme,
  groupId = 'mail_settings',
}) => {
  const isDark = theme.mode === 'dark';
  const [surface, setSurface] = useState<GlassSurface>('hybrid');
  const [lensSwitch, setLensSwitch] = useState(true);
  const [refractVal, setRefractVal] = useState(64);
  const [checkA, setCheckA] = useState(true);
  const [checkB, setCheckB] = useState(false);
  const [savedLabel, setSavedLabel] = useState('Save Draft');

  return (
    <View style={styles.root}>
      <Text style={[styles.sectionTitle, { color: theme.textSecondary }]}>
        LIQUID GLASS CONTROLS LAB (PHASE 2)
      </Text>

      <View style={styles.cardAnchor}>
        <GlassCard
          surface={surface}
          groupId={groupId}
          isDark={isDark}
          borderRadius={24}
          contentStyle={styles.cardPad}
        >
          <View style={styles.cardHead}>
            <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
              iOS 27 Glass Controls
            </Text>
            <GlassBadge color="#3291FF" groupId={groupId} isDark={isDark}>
              NEW
            </GlassBadge>
          </View>
          <Text style={[styles.cardSub, { color: theme.textSecondary }]}>
            Hold & drag the buttons, toggle the lens switch, or scrub the velocity slider below.
          </Text>

          <View style={styles.rowWrap}>
            {(['hybrid', 'frosted', 'liquid'] as const).map((mode) => {
              const active = surface === mode;
              return (
                <GlassButton
                  key={mode}
                  size="sm"
                  material={active ? 'tinted' : 'clear'}
                  surface={surface}
                  tintColor={active ? '#3291FF' : undefined}
                  groupId={groupId}
                  isDark={isDark}
                  onPress={() => setSurface(mode)}
                >
                  {mode.charAt(0).toUpperCase() + mode.slice(1)}
                </GlassButton>
              );
            })}
          </View>

          <View style={[styles.rowWrap, { marginTop: 12 }]}>
            <GlassButton
              size="md"
              material="clear"
              surface={surface}
              groupId={groupId}
              isDark={isDark}
              onPress={() =>
                setSavedLabel((prev) => (prev === 'Save Draft' ? 'Saved' : 'Save Draft'))
              }
            >
              {savedLabel}
            </GlassButton>

            <GlassActionButton
              size="md"
              material="tinted"
              tintColor={isDark ? '#2563EB' : '#111827'}
              pendingLabel="Sending"
              successLabel="Sent"
              resetAfter={2200}
              sweep={{ from: 'center', palette: 'ocean' }}
              groupId={groupId}
              isDark={isDark}
              onAction={() => new Promise((r) => setTimeout(r, 950))}
            >
              Send Mail
            </GlassActionButton>
          </View>

          <View style={styles.block}>
            <GlassSwitch
              checked={lensSwitch}
              onChange={setLensSwitch}
              label="Crystal Lens Toggle"
              description="Hold & drag to see 1.55x optical glass magnification"
              labelSide="left"
              isDark={isDark}
              groupId={groupId}
            />
          </View>

          <View style={styles.block}>
            <GlassRangeSlider
              value={refractVal}
              onChange={setRefractVal}
              min={0}
              max={100}
              step={1}
              label="Optical Refraction"
              suffix="%"
              isDark={isDark}
              groupId={groupId}
            />
          </View>

          <View style={[styles.rowWrap, { marginTop: 14, gap: 18 }]}>
            <GlassCheckbox
              checked={checkA}
              onChange={setCheckA}
              label="Smart Sync"
              shape="rounded"
              isDark={isDark}
              groupId={groupId}
            />
            <GlassCheckbox
              checked={checkB}
              onChange={setCheckB}
              label="Priority Ring"
              shape="circle"
              color="#10B981"
              isDark={isDark}
              groupId={groupId}
            />
          </View>
        </GlassCard>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    marginTop: 18,
    marginBottom: 8,
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.45,
    marginLeft: 14,
    marginBottom: 8,
  },
  cardAnchor: {
    position: 'relative',
  },
  cardPad: {
    padding: 16,
  },
  cardHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  cardSub: {
    fontSize: 12.5,
    lineHeight: 17,
    marginBottom: 12,
  },
  rowWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 10,
  },
  block: {
    marginTop: 16,
  },
});

export default Phase2ControlsLab;
