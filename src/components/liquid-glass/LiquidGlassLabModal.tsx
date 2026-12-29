import React, { useMemo, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import {
  isLiquidGlassNativeAvailable,
  isLiquidGlassV4Available,
  isLiquidGlassWaveAvailable,
  LiquidGlassBackdrop,
  LiquidGlassWaveOverlay,
  type WavePaletteName,
  type WaveType,
} from '../../../modules/liquid-glass';
import {
  GLASS_STYLE_LABELS,
  setGlassStyleMode,
  useGlassStyleMode,
  type GlassStyleMode,
} from '../../theme/glassPreset';
import { SF_FONT, type MailThemeTokens } from '../../theme/tokens';
import { GlassAccordion, GlassAccordionItem } from './GlassAccordion';
import { GlassActionButton } from './GlassActionButton';
import { GlassBadge } from './GlassBadge';
import { GlassButton } from './GlassButton';
import {
  GlassButtonGroup,
  GlassButtonGroupItem,
  GlassButtonGroupSeparator,
} from './GlassButtonGroup';
import { GlassCard } from './GlassCard';
import { GlassCarousel } from './GlassCarousel';
import { GlassCheckbox } from './GlassCheckbox';
import { GlassDateReel, type GlassDateReelValue } from './GlassDateReel';
import { GlassDialog } from './GlassDialog';
import { GlassDropdownMenu } from './GlassDropdownMenu';
import { GlassInput } from './GlassInput';
import { GlassMenu, type GlassMenuEntry } from './GlassMenu';
import { GlassPopover } from './GlassPopover';
import { GlassRangeSlider } from './GlassRangeSlider';
import { GlassSearch, type GlassSearchLayer } from './GlassSearch';
import { GlassSelect, type GlassSelectOption } from './GlassSelect';
import { GlassSlideToConfirm } from './GlassSlideToConfirm';
import { GlassCounter, GlassSwap } from './GlassSwap';
import { GlassSwitch } from './GlassSwitch';
import { GlassTabBar, type GlassTabBarItem } from './GlassTabBar';
import { GlassTabs } from './GlassTabs';
import { GlassToaster, toast } from './GlassToast';
import { GlassSurfaceProvider, type GlassSurface } from './glass-surface';

export interface LiquidGlassLabModalProps {
  visible: boolean;
  theme: MailThemeTokens;
  onClose: () => void;
  onReplayWelcome?: () => void;
}

type LabCategory = 'all' | 'fx' | 'controls' | 'nav' | 'overlays';

const PALETTES: readonly WavePaletteName[] = ['colorful', 'ocean', 'sunset', 'green', 'mono'];

const LAB_SEARCH_LAYERS: readonly GlassSearchLayer[] = [
  {
    value: 'mail',
    label: 'Mail',
    badgeText: 'M',
    items: [
      { value: 'm1', label: 'Loan Sanction Order', subtitle: 'Shriram Green Finance · Today' },
      { value: 'm2', label: 'Kashmir Trip Tickets', subtitle: 'IRCTC · Apr 30' },
    ],
  },
  {
    value: 'people',
    label: 'People',
    badgeText: 'P',
    items: [
      { value: 'p1', label: 'Priti Paul', subtitle: 'Sector V · Digital Specialist' },
      { value: 'p2', label: 'Howrah Branch Team', subtitle: 'Green Finance Ops' },
    ],
  },
  {
    value: 'files',
    label: 'Files',
    badgeText: 'F',
    items: [
      { value: 'f1', label: 'EMI_Calculator.xlsx', subtitle: 'Spreadsheet · 28 KB' },
      { value: 'f2', label: 'Insurance_Schedule.pdf', subtitle: 'PDF · 410 KB' },
    ],
  },
];

const LAB_SELECT_OPTIONS: readonly GlassSelectOption[] = [
  { value: 'primary', label: 'Primary Inbox', group: 'Smart Mailboxes' },
  { value: 'vip', label: 'VIP Priority', group: 'Smart Mailboxes' },
  { value: 'finance', label: 'Green Finance', group: 'Work Folders' },
  { value: 'travel', label: 'Kashmir & Ladakh', group: 'Personal' },
];

const GROUP_ID = 'mail_glass_lab';

const DemoSectionCard: React.FC<{
  index: string;
  title: string;
  subtitle: string;
  isDark: boolean;
  theme: MailThemeTokens;
  children: React.ReactNode;
}> = ({ index, title, subtitle, isDark, theme, children }) => (
  <View
    style={[
      styles.itemBox,
      {
        backgroundColor: isDark ? 'rgba(24,26,32,0.72)' : 'rgba(255,255,255,0.82)',
        borderColor: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.08)',
      },
    ]}
  >
    <View style={styles.itemHead}>
      <View style={styles.numPill}>
        <Text style={styles.numText}>{index}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.itemTitle, { color: theme.textPrimary, fontFamily: SF_FONT.semibold }]}>
          {title}
        </Text>
        <Text style={[styles.itemSub, { color: theme.textSecondary }]}>{subtitle}</Text>
      </View>
    </View>
    <View style={styles.itemBody}>{children}</View>
  </View>
);

export const LiquidGlassLabModal: React.FC<LiquidGlassLabModalProps> = ({
  visible,
  theme,
  onClose,
  onReplayWelcome,
}) => {
  const insets = useSafeAreaInsets();
  const isDark = theme.mode === 'dark';
  const glassStyleMode = useGlassStyleMode();

  // Diagnostics & Global Lab Controls
  const [category, setCategory] = useState<LabCategory>('all');
  const [surface, setSurface] = useState<GlassSurface>('hybrid');
  const [showGridBg, setShowGridBg] = useState(true);
  const [tapCount, setTapCount] = useState(0);
  const [lastEvent, setLastEvent] = useState('Ready — tap any control below');

  // Wave / Aurora / Gather state (isolated to mail_glass_lab)
  const [wavePalette, setWavePalette] = useState<WavePaletteName>('colorful');
  const [waveTrigger, setWaveTrigger] = useState<{ id: number; type: WaveType }>({
    id: 0,
    type: 'vertical',
  });
  const [gatherTriggerId, setGatherTriggerId] = useState(0);
  const [auroraEnabled, setAuroraEnabled] = useState(false);

  // Controls state
  const [actionResetKey, setActionResetKey] = useState(0);
  const [sw1, setSw1] = useState(true);
  const [sw2, setSw2] = useState(false);
  const [sliderVal, setSliderVal] = useState(64);
  const [cb1, setCb1] = useState(true);
  const [cb2, setCb2] = useState(false);
  const [counterVal, setCounterVal] = useState(42);
  const [swapWord, setSwapWord] = useState<'Liquid' | 'Optical' | 'Refractive'>('Liquid');

  // Inputs & Nav state
  const [inputVal, setInputVal] = useState('sanjib@mymail.app');
  const [inputInvalid, setInputInvalid] = useState(false);
  const [tabVal, setTabVal] = useState<'day' | 'week' | 'month'>('week');
  const [vTabVal, setVTabVal] = useState<'inbox' | 'sent' | 'vip'>('inbox');
  const [barTab, setBarTab] = useState<'inbox' | 'vip' | 'search' | 'drafts'>('inbox');
  const [groupActive, setGroupActive] = useState<'reply' | 'archive' | 'flag'>('reply');
  const [accVariant, setAccVariant] = useState<'tiles' | 'pills'>('tiles');
  const [reelMode, setReelMode] = useState<'datetime' | 'date' | 'time'>('datetime');
  const [reelVal, setReelVal] = useState<GlassDateReelValue>({
    month: 11,
    day: 29,
    year: 2026,
    hour: 9,
    minute: 30,
    ampm: 'AM',
  });

  // Overlays state
  const [slideConfirms, setSlideConfirms] = useState(0);
  const [stdDialogOpen, setStdDialogOpen] = useState(false);
  const [alertDialogOpen, setAlertDialogOpen] = useState(false);
  const [selectVal, setSelectVal] = useState<string | null>('primary');
  const [menuPinned, setMenuPinned] = useState(true);
  const [menuMuted, setMenuMuted] = useState(false);

  const logEvent = (msg: string) => {
    setTapCount((n) => n + 1);
    setLastEvent(msg);
  };

  const tabBarItems = useMemo<readonly GlassTabBarItem<'inbox' | 'vip' | 'search' | 'drafts'>[]>(
    () => [
      {
        value: 'inbox',
        label: 'Inbox',
        icon: (_, color) => (
          <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
            <Rect x="3" y="5" width="18" height="14" rx="3" stroke={color} strokeWidth={2} />
            <Path d="M3 8l9 6 9-6" stroke={color} strokeWidth={2} strokeLinecap="round" />
          </Svg>
        ),
      },
      {
        value: 'vip',
        label: 'VIP',
        icon: (_, color) => (
          <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
            <Path
              d="M12 3l2.7 5.5 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.8 1-6.1-4.4-4.3 6.1-.9L12 3Z"
              stroke={color}
              strokeWidth={2}
              strokeLinejoin="round"
            />
          </Svg>
        ),
      },
      {
        value: 'search',
        label: 'Search',
        icon: (_, color) => (
          <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
            <Circle cx={11} cy={11} r={6.5} stroke={color} strokeWidth={2} />
            <Path d="M19.5 19.5l-3.4-3.4" stroke={color} strokeWidth={2} strokeLinecap="round" />
          </Svg>
        ),
      },
      {
        value: 'drafts',
        label: 'Drafts',
        icon: (_, color) => (
          <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
            <Path
              d="M4 20h4.5L19 9.5 14.5 5 4 15.5V20Z"
              stroke={color}
              strokeWidth={2}
              strokeLinejoin="round"
            />
          </Svg>
        ),
      },
    ],
    []
  );

  const menuEntries = useMemo<readonly GlassMenuEntry[]>(
    () => [
      { type: 'label', key: 'lbl', label: 'THREAD ACTIONS' },
      {
        type: 'checkbox',
        key: 'pin',
        label: 'Pin Thread',
        checked: menuPinned,
        onToggle: (v) => {
          setMenuPinned(v);
          logEvent(`GlassMenu: Pin = ${v ? 'ON' : 'OFF'}`);
        },
      },
      {
        type: 'checkbox',
        key: 'mute',
        label: 'Mute Alerts',
        checked: menuMuted,
        onToggle: (v) => {
          setMenuMuted(v);
          logEvent(`GlassMenu: Mute = ${v ? 'ON' : 'OFF'}`);
        },
      },
      { type: 'separator', key: 's1' },
      {
        type: 'submenu',
        key: 'sub',
        label: 'Move to Folder',
        items: [
          { key: 'arch', label: 'Archive', onSelect: () => logEvent('GlassMenu Sub: Archive') },
          { key: 'vip', label: 'VIP', onSelect: () => logEvent('GlassMenu Sub: VIP') },
        ],
      },
      { type: 'separator', key: 's2' },
      {
        type: 'item',
        key: 'del',
        label: 'Delete Thread',
        shortcut: '⌫',
        destructive: true,
        onSelect: () => logEvent('GlassMenu: Delete pressed'),
      },
    ],
    [menuMuted, menuPinned]
  );

  const carouselSlides = useMemo(
    () => [
      {
        key: 'c1',
        render: () => (
          <GlassCard
            surface={surface}
            groupId={GROUP_ID}
            isDark={isDark}
            borderRadius={20}
            style={{ flex: 1 }}
            contentStyle={{ padding: 14, flex: 1, justifyContent: 'space-between' }}
          >
            <Text style={{ fontSize: 10.5, fontWeight: '800', color: '#3291FF' }}>SLIDE 1</Text>
            <Text style={{ fontSize: 15, fontWeight: '700', color: theme.textPrimary }}>
              AGSL Optical Refraction
            </Text>
            <Text style={{ fontSize: 12, color: theme.textSecondary }}>
              Swipe cards or press Play droplet below.
            </Text>
          </GlassCard>
        ),
      },
      {
        key: 'c2',
        render: () => (
          <GlassCard
            surface="frosted"
            groupId={GROUP_ID}
            isDark={isDark}
            borderRadius={20}
            style={{ flex: 1 }}
            contentStyle={{ padding: 14, flex: 1, justifyContent: 'space-between' }}
          >
            <Text style={{ fontSize: 10.5, fontWeight: '800', color: '#10B981' }}>SLIDE 2</Text>
            <Text style={{ fontSize: 15, fontWeight: '700', color: theme.textPrimary }}>
              120Hz Spring Physics
            </Text>
            <Text style={{ fontSize: 12, color: theme.textSecondary }}>
              Real-time velocity stretch & bounce.
            </Text>
          </GlassCard>
        ),
      },
      {
        key: 'c3',
        render: () => (
          <GlassCard
            surface="liquid"
            groupId={GROUP_ID}
            isDark={isDark}
            borderRadius={20}
            style={{ flex: 1 }}
            contentStyle={{ padding: 14, flex: 1, justifyContent: 'space-between' }}
          >
            <Text style={{ fontSize: 10.5, fontWeight: '800', color: '#F59E0B' }}>SLIDE 3</Text>
            <Text style={{ fontSize: 15, fontWeight: '700', color: theme.textPrimary }}>
              Adaptive Glass Mode
            </Text>
            <Text style={{ fontSize: 12, color: theme.textSecondary }}>
              Follows Solid / Blur / Liquid live.
            </Text>
          </GlassCard>
        ),
      },
    ],
    [isDark, surface, theme.textPrimary, theme.textSecondary]
  );

  const showFx = category === 'all' || category === 'fx';
  const showControls = category === 'all' || category === 'controls';
  const showNav = category === 'all' || category === 'nav';
  const showOverlays = category === 'all' || category === 'overlays';

  const nativeGlassOn = isLiquidGlassNativeAvailable();
  const nativeV4On = isLiquidGlassV4Available();
  const nativeWaveOn = isLiquidGlassWaveAvailable();

  return (
    <Modal
      visible={visible}
      animationType="slide"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <GestureHandlerRootView style={{ flex: 1 }}>
        <GlassSurfaceProvider surface={surface}>
          <View style={[styles.root, { backgroundColor: isDark ? '#07080D' : '#EEF2F8' }]}>
            <LiquidGlassBackdrop
              groupId={GROUP_ID}
              style={[styles.root, { backgroundColor: isDark ? '#07080D' : '#EEF2F8' }]}
            >
              {/* Toggleable Colorful Optical Backdrop so Clear Glass Refraction is 100% visible! */}
              {showGridBg ? (
                <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                  <View
                    style={[
                      styles.orb,
                      { top: 70, left: -40, backgroundColor: isDark ? 'rgba(50,145,255,0.28)' : 'rgba(50,145,255,0.22)' },
                    ]}
                  />
                  <View
                    style={[
                      styles.orb,
                      { top: 290, right: -50, backgroundColor: isDark ? 'rgba(175,82,222,0.28)' : 'rgba(175,82,222,0.20)' },
                    ]}
                  />
                  <View
                    style={[
                      styles.orb,
                      { bottom: 180, left: -30, backgroundColor: isDark ? 'rgba(16,185,129,0.24)' : 'rgba(16,185,129,0.18)' },
                    ]}
                  />
                  <View
                    style={[
                      styles.orb,
                      { bottom: -40, right: 20, backgroundColor: isDark ? 'rgba(245,158,11,0.24)' : 'rgba(245,158,11,0.18)' },
                    ]}
                  />
                </View>
              ) : null}

              {/* Sticky Top Bar */}
              <View
                style={[
                  styles.topBar,
                  {
                    paddingTop: insets.top + 8,
                    borderBottomColor: isDark ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.08)',
                    backgroundColor: isDark ? 'rgba(10,12,18,0.88)' : 'rgba(255,255,255,0.90)',
                  },
                ]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={[styles.topTitle, { color: theme.textPrimary, fontFamily: SF_FONT.displayBold }]}>
                    Liquid Glass Lab
                  </Text>
                  <Text style={[styles.topSub, { color: theme.textSecondary }]}>
                    All 28 Components, Elements & Native AGSL Shaders
                  </Text>
                </View>
                <Pressable
                  onPress={() => {
                    void Haptics.selectionAsync();
                    onClose();
                  }}
                  style={styles.doneBtn}
                >
                  <Text style={styles.doneText}>Done</Text>
                </Pressable>
              </View>

              <ScrollView
                showsVerticalScrollIndicator={false}
                contentContainerStyle={{
                  paddingHorizontal: 14,
                  paddingTop: 12,
                  paddingBottom: Math.max(insets.bottom, 16) + 44,
                  gap: 12,
                }}
              >
                {/* ================= DIAGNOSTICS & LIVE TUNER CARD ================= */}
                <View
                  style={[
                    styles.diagCard,
                    {
                      backgroundColor: isDark ? 'rgba(20,22,28,0.86)' : 'rgba(255,255,255,0.92)',
                      borderColor: isDark ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.08)',
                    },
                  ]}
                >
                  <Text style={[styles.diagHeading, { color: theme.textSecondary }]}>
                    LIVE ENGINE & TOUCH DIAGNOSTICS
                  </Text>

                  <View style={styles.badgeGrid}>
                    <View style={[styles.statBadge, { backgroundColor: 'rgba(50,145,255,0.16)' }]}>
                      <Text style={[styles.statText, { color: '#3291FF' }]}>
                        API {String(Platform.Version)}
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.statBadge,
                        { backgroundColor: nativeGlassOn ? 'rgba(16,185,129,0.18)' : 'rgba(239,68,68,0.18)' },
                      ]}
                    >
                      <Text style={[styles.statText, { color: nativeGlassOn ? '#10B981' : '#EF4444' }]}>
                        AGSL: {nativeGlassOn ? (nativeV4On ? 'v6 ON' : 'ON') : 'FALLBACK'}
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.statBadge,
                        { backgroundColor: nativeWaveOn ? 'rgba(16,185,129,0.18)' : 'rgba(239,68,68,0.18)' },
                      ]}
                    >
                      <Text style={[styles.statText, { color: nativeWaveOn ? '#10B981' : '#EF4444' }]}>
                        Wave: {nativeWaveOn ? 'ON' : 'OFF'}
                      </Text>
                    </View>
                    <Pressable
                      onPress={() => {
                        void Haptics.selectionAsync();
                        setShowGridBg((v) => !v);
                      }}
                      style={[styles.statBadge, { backgroundColor: 'rgba(175,82,222,0.18)' }]}
                    >
                      <Text style={[styles.statText, { color: '#C084FC' }]}>
                        Color BG: {showGridBg ? 'ON' : 'OFF'}
                      </Text>
                    </Pressable>
                  </View>

                  {/* Live Event / Tap Readout */}
                  <View
                    style={[
                      styles.logBar,
                      { backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)' },
                    ]}
                  >
                    <Text style={[styles.logText, { color: theme.textPrimary }]} numberOfLines={2}>
                      Taps: {tapCount} · {lastEvent}
                    </Text>
                  </View>

                  {/* Live Glass Style Mode Switcher */}
                  <Text style={[styles.subLabel, { color: theme.textSecondary }]}>
                    Global Mode ({GLASS_STYLE_LABELS[glassStyleMode]})
                  </Text>
                  <View style={styles.pillRow}>
                    {(['solid', 'blur', 'liquid'] as const).map((m: GlassStyleMode) => {
                      const active = glassStyleMode === m;
                      return (
                        <Pressable
                          key={m}
                          onPress={() => {
                            void Haptics.selectionAsync();
                            void setGlassStyleMode(m);
                            logEvent(`Glass Mode -> ${GLASS_STYLE_LABELS[m]}`);
                          }}
                          style={[
                            styles.miniPill,
                            {
                              backgroundColor: active
                                ? '#3291FF'
                                : isDark
                                  ? 'rgba(255,255,255,0.08)'
                                  : 'rgba(0,0,0,0.06)',
                            },
                          ]}
                        >
                          <Text style={{ fontSize: 12, fontWeight: '700', color: active ? '#FFFFFF' : theme.textPrimary }}>
                            {GLASS_STYLE_LABELS[m]}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  {/* Live Surface Provider Switcher */}
                  <Text style={[styles.subLabel, { color: theme.textSecondary, marginTop: 8 }]}>
                    Surface Material ({surface})
                  </Text>
                  <View style={styles.pillRow}>
                    {(['hybrid', 'liquid', 'frosted'] as const).map((sf) => {
                      const active = surface === sf;
                      return (
                        <Pressable
                          key={sf}
                          onPress={() => {
                            void Haptics.selectionAsync();
                            setSurface(sf);
                            logEvent(`Surface -> ${sf}`);
                          }}
                          style={[
                            styles.miniPill,
                            {
                              backgroundColor: active
                                ? '#8B5CF6'
                                : isDark
                                  ? 'rgba(255,255,255,0.08)'
                                  : 'rgba(0,0,0,0.06)',
                            },
                          ]}
                        >
                          <Text style={{ fontSize: 12, fontWeight: '700', color: active ? '#FFFFFF' : theme.textPrimary }}>
                            {sf}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>

                {/* Category Filter Pills */}
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 7 }}>
                  {(
                    [
                      { id: 'all', label: 'All (28)' },
                      { id: 'fx', label: 'Waves & Welcome (5)' },
                      { id: 'controls', label: 'Controls (8)' },
                      { id: 'nav', label: 'Inputs & Nav (8)' },
                      { id: 'overlays', label: 'Overlays (7)' },
                    ] as const
                  ).map((cat) => {
                    const active = category === cat.id;
                    return (
                      <Pressable
                        key={cat.id}
                        onPress={() => {
                          void Haptics.selectionAsync();
                          setCategory(cat.id);
                        }}
                        style={[
                          styles.catChip,
                          {
                            backgroundColor: active
                              ? theme.textPrimary
                              : isDark
                                ? 'rgba(255,255,255,0.09)'
                                : 'rgba(0,0,0,0.06)',
                          },
                        ]}
                      >
                        <Text
                          style={{
                            fontSize: 12.5,
                            fontWeight: '700',
                            color: active ? (isDark ? '#000000' : '#FFFFFF') : theme.textPrimary,
                          }}
                        >
                          {cat.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>

                {/* ================= SECTION 1: WAVES, AURORA, GATHER & WELCOME ================= */}
                {showFx ? (
                  <>
                    <DemoSectionCard
                      index="01"
                      title="Welcome Page (Slide to Explore + Radial Reveal)"
                      subtitle="Launches the post-login Liquid Glass Welcome screen"
                      isDark={isDark}
                      theme={theme}
                    >
                      <GlassButton
                        material="tinted"
                        tintColor="#3291FF"
                        groupId={GROUP_ID}
                        isDark={isDark}
                        onPress={() => {
                          logEvent('Launching Welcome Page');
                          onClose();
                          setTimeout(() => onReplayWelcome?.(), 180);
                        }}
                      >
                        Launch Welcome Page Now
                      </GlassButton>
                    </DemoSectionCard>

                    <DemoSectionCard
                      index="02"
                      title="Distortion Wave Sweep (Vertical / Horizontal / Ring)"
                      subtitle="Native Android 13+ AGSL wave + chromatic aberration + particles"
                      isDark={isDark}
                      theme={theme}
                    >
                      <View style={styles.pillRow}>
                        {PALETTES.map((p) => {
                          const act = wavePalette === p;
                          return (
                            <Pressable
                              key={p}
                              onPress={() => {
                                setWavePalette(p);
                                logEvent(`Wave palette -> ${p}`);
                              }}
                              style={[
                                styles.miniPill,
                                {
                                  backgroundColor: act
                                    ? '#10B981'
                                    : isDark
                                      ? 'rgba(255,255,255,0.08)'
                                      : 'rgba(0,0,0,0.06)',
                                },
                              ]}
                            >
                              <Text style={{ fontSize: 11.5, fontWeight: '700', color: act ? '#FFFFFF' : theme.textPrimary }}>
                                {p}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                      <View style={[styles.wrapRow, { marginTop: 10 }]}>
                        {(['vertical', 'horizontal', 'center'] as const).map((wt) => (
                          <GlassButton
                            key={wt}
                            size="sm"
                            groupId={GROUP_ID}
                            isDark={isDark}
                            onPress={() => {
                              setWaveTrigger((prev) => ({ id: prev.id + 1, type: wt }));
                              logEvent(`Fired ${wt} wave (${wavePalette})`);
                            }}
                          >
                            {wt === 'center' ? 'Center Ring' : wt === 'vertical' ? 'Vertical' : 'Horizontal'}
                          </GlassButton>
                        ))}
                      </View>
                    </DemoSectionCard>

                    <DemoSectionCard
                      index="03"
                      title="Ambient Aurora Rim"
                      subtitle="Continuous 7-lump OKLab rainbow glow around screen bezel"
                      isDark={isDark}
                      theme={theme}
                    >
                      <GlassSwitch
                        checked={auroraEnabled}
                        onChange={(v) => {
                          setAuroraEnabled(v);
                          logEvent(`Aurora Rim -> ${v ? 'ON' : 'OFF'}`);
                        }}
                        label={auroraEnabled ? 'Aurora Rim Active' : 'Enable Aurora Rim'}
                        color="#8B5CF6"
                        groupId={GROUP_ID}
                        isDark={isDark}
                      />
                    </DemoSectionCard>

                    <DemoSectionCard
                      index="04"
                      title="Page Gather & Outward Ripple"
                      subtitle="Inward gravity distortion releasing into outward refractive crest"
                      isDark={isDark}
                      theme={theme}
                    >
                      <GlassButton
                        size="sm"
                        material="tinted"
                        tintColor="#6366F1"
                        groupId={GROUP_ID}
                        isDark={isDark}
                        onPress={() => {
                          setGatherTriggerId((n) => n + 1);
                          logEvent('Fired Page Gather + Outward Ripple');
                        }}
                      >
                        Trigger Gather + Ripple
                      </GlassButton>
                    </DemoSectionCard>
                  </>
                ) : null}

                {/* ================= SECTION 2: CONTROLS & SURFACES ================= */}
                {showControls ? (
                  <>
                    <DemoSectionCard
                      index="05"
                      title="GlassButton (Clear, Tinted, Hold & Pull)"
                      subtitle="Press & drag slightly to feel rubber-band gel stretch"
                      isDark={isDark}
                      theme={theme}
                    >
                      <View style={styles.wrapRow}>
                        <GlassButton
                          size="md"
                          groupId={GROUP_ID}
                          isDark={isDark}
                          onPress={() => logEvent('GlassButton: Clear pressed')}
                        >
                          Clear Glass
                        </GlassButton>
                        <GlassButton
                          size="md"
                          material="tinted"
                          tintColor="#007AFF"
                          groupId={GROUP_ID}
                          isDark={isDark}
                          onPress={() => logEvent('GlassButton: Tinted Blue pressed')}
                        >
                          Save
                        </GlassButton>
                        <GlassButton
                          size="md"
                          material="tinted"
                          tintColor="#EF4444"
                          groupId={GROUP_ID}
                          isDark={isDark}
                          onPress={() => logEvent('GlassButton: Destructive pressed')}
                        >
                          Delete
                        </GlassButton>
                      </View>
                    </DemoSectionCard>

                    <DemoSectionCard
                      index="06"
                      title="GlassActionButton (Merging Droplet + Wave)"
                      subtitle="Arrow droplet melts in -> spinner -> checkmark -> wave"
                      isDark={isDark}
                      theme={theme}
                    >
                      <View style={styles.wrapRow}>
                        <GlassActionButton
                          resetKey={actionResetKey}
                          material="tinted"
                          tintColor="#0A6CFF"
                          pendingLabel="Sending…"
                          successLabel="Sent"
                          sweep={{ palette: 'ocean', from: 'center' }}
                          groupId={GROUP_ID}
                          isDark={isDark}
                          onAction={() =>
                            new Promise((res) => {
                              logEvent('GlassActionButton: Running async…');
                              setTimeout(() => {
                                setWaveTrigger((p) => ({ id: p.id + 1, type: 'center' }));
                                logEvent('GlassActionButton: Success + Wave!');
                                res(undefined);
                              }, 900);
                            })
                          }
                        >
                          Send Mail
                        </GlassActionButton>
                        <GlassButton
                          size="sm"
                          groupId={GROUP_ID}
                          isDark={isDark}
                          onPress={() => {
                            setActionResetKey((k) => k + 1);
                            logEvent('GlassActionButton: Reset droplet');
                          }}
                        >
                          Reset
                        </GlassButton>
                      </View>
                    </DemoSectionCard>

                    <DemoSectionCard
                      index="07"
                      title="GlassSwitch (Magnifying Lens Knob)"
                      subtitle="Tap or drag knob — swells into clear glass lens mid-flight"
                      isDark={isDark}
                      theme={theme}
                    >
                      <View style={{ gap: 10 }}>
                        <GlassSwitch
                          checked={sw1}
                          onChange={(v) => {
                            setSw1(v);
                            logEvent(`GlassSwitch Blue -> ${v ? 'ON' : 'OFF'}`);
                          }}
                          label="Push Notifications"
                          description="Instant alerts & banners"
                          color="#3291FF"
                          groupId={GROUP_ID}
                          isDark={isDark}
                        />
                        <GlassSwitch
                          checked={sw2}
                          onChange={(v) => {
                            setSw2(v);
                            logEvent(`GlassSwitch Green -> ${v ? 'ON' : 'OFF'}`);
                          }}
                          label="Smart VIP Filter"
                          color="#34C759"
                          groupId={GROUP_ID}
                          isDark={isDark}
                        />
                      </View>
                    </DemoSectionCard>

                    <DemoSectionCard
                      index="08"
                      title="GlassRangeSlider (Stretching Lens Thumb)"
                      subtitle="Drag thumb to bend the track & roll the digit counter"
                      isDark={isDark}
                      theme={theme}
                    >
                      <GlassRangeSlider
                        label="Optical Refraction"
                        value={sliderVal}
                        onChange={(v) => {
                          setSliderVal(v);
                          setLastEvent(`GlassRangeSlider -> ${v}%`);
                        }}
                        color="#3291FF"
                        groupId={GROUP_ID}
                        isDark={isDark}
                      />
                    </DemoSectionCard>

                    <DemoSectionCard
                      index="09"
                      title="GlassCheckbox (Rounded & Circle Glass Cap)"
                      subtitle="Always under a refractive glass cap with self-drawing check"
                      isDark={isDark}
                      theme={theme}
                    >
                      <View style={{ gap: 10 }}>
                        <GlassCheckbox
                          checked={cb1}
                          onChange={(v) => {
                            setCb1(v);
                            logEvent(`GlassCheckbox Rounded -> ${v}`);
                          }}
                          label="Remember this device"
                          shape="rounded"
                          groupId={GROUP_ID}
                          isDark={isDark}
                        />
                        <GlassCheckbox
                          checked={cb2}
                          onChange={(v) => {
                            setCb2(v);
                            logEvent(`GlassCheckbox Circle -> ${v}`);
                          }}
                          label="Circle selection style"
                          shape="circle"
                          color="#34C759"
                          groupId={GROUP_ID}
                          isDark={isDark}
                        />
                      </View>
                    </DemoSectionCard>

                    <DemoSectionCard
                      index="10"
                      title="GlassCard (Frosted / Hybrid / Liquid / Clear)"
                      subtitle="Placed over colorful stripes so rim refraction shows clearly"
                      isDark={isDark}
                      theme={theme}
                    >
                      <View style={styles.stripeStage}>
                        <View style={styles.stripesBg}>
                          {['#0A84FF', '#FF375F', '#FFD60A', '#30D158', '#BF5AF2'].map((c) => (
                            <View key={c} style={{ flex: 1, backgroundColor: c }} />
                          ))}
                        </View>
                        <View style={styles.cardGrid}>
                          {(['frosted', 'hybrid', 'liquid', 'clear'] as const).map((sf) => (
                            <GlassCard
                              key={sf}
                              surface={sf}
                              groupId={GROUP_ID}
                              isDark={isDark}
                              borderRadius={18}
                              style={{ width: '48%' }}
                              contentStyle={{ padding: 12 }}
                            >
                              <Text style={{ fontSize: 13, fontWeight: '700', color: '#FFFFFF' }}>
                                {sf.toUpperCase()}
                              </Text>
                              <Text style={{ fontSize: 11, color: 'rgba(255,255,255,0.82)', marginTop: 2 }}>
                                Rim bend test
                              </Text>
                            </GlassCard>
                          ))}
                        </View>
                      </View>
                    </DemoSectionCard>

                    <DemoSectionCard
                      index="11"
                      title="GlassBadge (Flowing Marquee Text)"
                      subtitle="Short words flowing endlessly under curved glass rim"
                      isDark={isDark}
                      theme={theme}
                    >
                      <View style={styles.wrapRow}>
                        <GlassBadge color="#F97316" groupId={GROUP_ID} isDark={isDark}>NEW</GlassBadge>
                        <GlassBadge color="#3291FF" groupId={GROUP_ID} isDark={isDark}>VIP</GlassBadge>
                        <GlassBadge color="#AF52DE" groupId={GROUP_ID} isDark={isDark}>AI</GlassBadge>
                        <GlassBadge color="#10B981" groupId={GROUP_ID} isDark={isDark}>LIVE</GlassBadge>
                      </View>
                    </DemoSectionCard>

                    <DemoSectionCard
                      index="12"
                      title="GlassCounter & GlassSwap"
                      subtitle="Rolling drum numbers + blurred spring text swap"
                      isDark={isDark}
                      theme={theme}
                    >
                      <View style={[styles.wrapRow, { justifyContent: 'space-between' }]}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                          <GlassButton
                            size="sm"
                            groupId={GROUP_ID}
                            isDark={isDark}
                            onPress={() => {
                              setCounterVal((n) => Math.max(0, n - 7));
                              logEvent('GlassCounter -7');
                            }}
                          >
                            -7
                          </GlassButton>
                          <GlassCounter
                            value={counterVal}
                            suffix=" mails"
                            textStyle={{ fontSize: 22, fontWeight: '800', color: theme.textPrimary }}
                          />
                          <GlassButton
                            size="sm"
                            groupId={GROUP_ID}
                            isDark={isDark}
                            onPress={() => {
                              setCounterVal((n) => n + 7);
                              logEvent('GlassCounter +7');
                            }}
                          >
                            +7
                          </GlassButton>
                        </View>
                        <Pressable
                          onPress={() => {
                            const order = ['Liquid', 'Optical', 'Refractive'] as const;
                            const next = order[(order.indexOf(swapWord) + 1) % order.length] ?? 'Liquid';
                            setSwapWord(next);
                            logEvent(`GlassSwap -> ${next}`);
                          }}
                          style={styles.miniPillBlue}
                        >
                          <GlassSwap textStyle={{ fontSize: 13, fontWeight: '700', color: '#FFFFFF' }}>
                            {swapWord}
                          </GlassSwap>
                        </Pressable>
                      </View>
                    </DemoSectionCard>
                  </>
                ) : null}

                {/* ================= SECTION 3: INPUTS, SEARCH & NAVIGATION ================= */}
                {showNav ? (
                  <>
                    <DemoSectionCard
                      index="13"
                      title="GlassInput + GlassInputError"
                      subtitle="Pinching clear droplet (×) + Lue Studio invalid shake & rising pill"
                      isDark={isDark}
                      theme={theme}
                    >
                      <GlassInput
                        value={inputVal}
                        onValueChange={(v) => {
                          setInputVal(v);
                          if (inputInvalid && v.includes('@')) setInputInvalid(false);
                        }}
                        placeholder="Type email address…"
                        invalid={inputInvalid}
                        errorMessage="Enter a valid email address"
                        groupId={GROUP_ID}
                        isDark={isDark}
                      />
                      <View style={{ marginTop: 8 }}>
                        <GlassButton
                          size="sm"
                          groupId={GROUP_ID}
                          isDark={isDark}
                          onPress={() => {
                            setInputInvalid(false);
                            setTimeout(() => setInputInvalid(true), 20);
                            logEvent('GlassInput: Triggered invalid shake');
                          }}
                        >
                          Test Invalid Shake
                        </GlassButton>
                      </View>
                    </DemoSectionCard>

                    <DemoSectionCard
                      index="14"
                      title="GlassSearch (Multi-Layer Budding Droplets)"
                      subtitle="Wait or tap layer droplets (M/P/F); type 'Loan' or 'Priti' to search"
                      isDark={isDark}
                      theme={theme}
                    >
                      <GlassSearch
                        layers={LAB_SEARCH_LAYERS}
                        groupId={GROUP_ID}
                        isDark={isDark}
                        onAction={(item, layer) =>
                          logEvent(`GlassSearch picked: ${item.label} (${layer.label})`)
                        }
                      />
                    </DemoSectionCard>

                    <DemoSectionCard
                      index="15"
                      title="GlassTabs (Horizontal & Vertical)"
                      subtitle="Sliding refractive glass lens across options"
                      isDark={isDark}
                      theme={theme}
                    >
                      <View style={{ gap: 10 }}>
                        <GlassTabs
                          value={tabVal}
                          onValueChange={(v) => {
                            setTabVal(v);
                            logEvent(`GlassTabs Horizontal -> ${v}`);
                          }}
                          options={[
                            { value: 'day', label: 'Day' },
                            { value: 'week', label: 'Week' },
                            { value: 'month', label: 'Month' },
                          ]}
                          groupId={GROUP_ID}
                          isDark={isDark}
                        />
                        <GlassTabs
                          orientation="vertical"
                          value={vTabVal}
                          onValueChange={(v) => {
                            setVTabVal(v);
                            logEvent(`GlassTabs Vertical -> ${v}`);
                          }}
                          options={[
                            { value: 'inbox', label: 'Inbox' },
                            { value: 'sent', label: 'Sent' },
                            { value: 'vip', label: 'VIP' },
                          ]}
                          size="sm"
                          groupId={GROUP_ID}
                          isDark={isDark}
                        />
                      </View>
                    </DemoSectionCard>

                    <DemoSectionCard
                      index="16"
                      title="GlassTabBar (Hold & Drag Lens Scrub)"
                      subtitle="Press & drag past either end to stretch bar like rubber"
                      isDark={isDark}
                      theme={theme}
                    >
                      <GlassTabBar
                        items={tabBarItems}
                        value={barTab}
                        onValueChange={(v) => {
                          setBarTab(v);
                          logEvent(`GlassTabBar -> ${v}`);
                        }}
                        groupId={GROUP_ID}
                        isDark={isDark}
                      />
                    </DemoSectionCard>

                    <DemoSectionCard
                      index="17"
                      title="GlassButtonGroup (Shared Lens + Reveal)"
                      subtitle="Multiple actions sharing one liquid glass body"
                      isDark={isDark}
                      theme={theme}
                    >
                      <View style={styles.wrapRow}>
                        <GlassButtonGroup groupId={GROUP_ID} isDark={isDark}>
                          <GlassButtonGroupItem
                            active={groupActive === 'reply'}
                            onPress={() => {
                              setGroupActive('reply');
                              logEvent('ButtonGroup -> Reply');
                            }}
                          >
                            Reply
                          </GlassButtonGroupItem>
                          <GlassButtonGroupSeparator />
                          <GlassButtonGroupItem
                            active={groupActive === 'archive'}
                            onPress={() => {
                              setGroupActive('archive');
                              logEvent('ButtonGroup -> Archive');
                            }}
                          >
                            Archive
                          </GlassButtonGroupItem>
                          <GlassButtonGroupSeparator />
                          <GlassButtonGroupItem
                            active={groupActive === 'flag'}
                            reveal="Flag"
                            onPress={() => {
                              setGroupActive('flag');
                              logEvent('ButtonGroup -> Flag (reveal)');
                            }}
                          >
                            ⚑
                          </GlassButtonGroupItem>
                        </GlassButtonGroup>
                      </View>
                    </DemoSectionCard>

                    <DemoSectionCard
                      index="18"
                      title="GlassAccordion (Tiles & Pills)"
                      subtitle="Spring-expanding glass sections"
                      isDark={isDark}
                      theme={theme}
                    >
                      <View style={[styles.pillRow, { marginBottom: 10 }]}>
                        {(['tiles', 'pills'] as const).map((v) => (
                          <Pressable
                            key={v}
                            onPress={() => {
                              setAccVariant(v);
                              logEvent(`GlassAccordion variant -> ${v}`);
                            }}
                            style={[
                              styles.miniPill,
                              {
                                backgroundColor:
                                  accVariant === v
                                    ? '#3291FF'
                                    : isDark
                                      ? 'rgba(255,255,255,0.08)'
                                      : 'rgba(0,0,0,0.06)',
                              },
                            ]}
                          >
                            <Text style={{ fontSize: 12, fontWeight: '700', color: accVariant === v ? '#FFFFFF' : theme.textPrimary }}>
                              {v}
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                      <GlassAccordion
                        variant={accVariant}
                        defaultValue={['a1']}
                        groupId={GROUP_ID}
                        isDark={isDark}
                      >
                        <GlassAccordionItem value="a1" title="Native AGSL v6" subtitle="Real GPU shader">
                          <Text style={{ fontSize: 12.5, color: theme.textSecondary }}>
                            Renders refractive lensing, rim light & dispersion at 120Hz.
                          </Text>
                        </GlassAccordionItem>
                        <GlassAccordionItem value="a2" title="Zero Touch Blocking" subtitle="PointerEvents fix">
                          <Text style={{ fontSize: 12.5, color: theme.textSecondary }}>
                            Every wave overlay & glass surface passes touches cleanly.
                          </Text>
                        </GlassAccordionItem>
                      </GlassAccordion>
                    </DemoSectionCard>

                    <DemoSectionCard
                      index="19"
                      title="GlassCarousel (Play Droplet & Progress Dots)"
                      subtitle="Swipe slides or press Play to auto-advance"
                      isDark={isDark}
                      theme={theme}
                    >
                      <GlassCarousel slides={carouselSlides} groupId={GROUP_ID} isDark={isDark} />
                    </DemoSectionCard>

                    <DemoSectionCard
                      index="20"
                      title="GlassDateReel (3D Drum Wheel Picker)"
                      subtitle="Scroll wheels in DateTime, Date or Time mode"
                      isDark={isDark}
                      theme={theme}
                    >
                      <View style={[styles.pillRow, { marginBottom: 10 }]}>
                        {(['datetime', 'date', 'time'] as const).map((m) => (
                          <Pressable
                            key={m}
                            onPress={() => {
                              setReelMode(m);
                              logEvent(`GlassDateReel mode -> ${m}`);
                            }}
                            style={[
                              styles.miniPill,
                              {
                                backgroundColor:
                                  reelMode === m
                                    ? '#3291FF'
                                    : isDark
                                      ? 'rgba(255,255,255,0.08)'
                                      : 'rgba(0,0,0,0.06)',
                              },
                            ]}
                          >
                            <Text style={{ fontSize: 12, fontWeight: '700', color: reelMode === m ? '#FFFFFF' : theme.textPrimary }}>
                              {m}
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                      <GlassDateReel
                        mode={reelMode}
                        value={reelVal}
                        onChange={(next) => {
                          setReelVal(next);
                          setLastEvent(
                            `DateReel -> ${next.day}/${next.month + 1}/${next.year} ${next.hour}:${String(next.minute).padStart(2, '0')} ${next.ampm}`
                          );
                        }}
                        groupId={GROUP_ID}
                        isDark={isDark}
                      />
                    </DemoSectionCard>
                  </>
                ) : null}

                {/* ================= SECTION 4: OVERLAYS, MENUS, TOASTS & SLIDE ================= */}
                {showOverlays ? (
                  <>
                    <DemoSectionCard
                      index="21"
                      title="GlassSlideToConfirm"
                      subtitle={`Confirmed ${slideConfirms} time(s) — drag all the way right`}
                      isDark={isDark}
                      theme={theme}
                    >
                      <GlassSlideToConfirm
                        pendingLabel="Confirming…"
                        successLabel="Confirmed"
                        resetAfter={1800}
                        groupId={GROUP_ID}
                        isDark={isDark}
                        onConfirm={() =>
                          new Promise((r) =>
                            setTimeout(() => {
                              setSlideConfirms((n) => n + 1);
                              logEvent('GlassSlideToConfirm: Confirmed!');
                              r(undefined);
                            }, 650)
                          )
                        }
                      >
                        Slide to Confirm Action
                      </GlassSlideToConfirm>
                    </DemoSectionCard>

                    <DemoSectionCard
                      index="22"
                      title="GlassDialog (Standard & Alert)"
                      subtitle="Apple HIG capsule buttons & spring rise"
                      isDark={isDark}
                      theme={theme}
                    >
                      <View style={styles.wrapRow}>
                        <GlassButton
                          size="sm"
                          material="tinted"
                          tintColor="#2563EB"
                          groupId={GROUP_ID}
                          isDark={isDark}
                          onPress={() => {
                            setStdDialogOpen(true);
                            logEvent('Opened Standard GlassDialog');
                          }}
                        >
                          Open Dialog
                        </GlassButton>
                        <GlassButton
                          size="sm"
                          material="tinted"
                          tintColor="#EF4444"
                          groupId={GROUP_ID}
                          isDark={isDark}
                          onPress={() => {
                            setAlertDialogOpen(true);
                            logEvent('Opened Alert GlassDialog');
                          }}
                        >
                          Open Alert
                        </GlassButton>
                      </View>
                    </DemoSectionCard>

                    <DemoSectionCard
                      index="23"
                      title="GlassPopover, GlassMenu & GlassDropdownMenu"
                      subtitle="Unfolding popover, submenu + checkboxes, and gooey dropdown"
                      isDark={isDark}
                      theme={theme}
                    >
                      <View style={styles.wrapRow}>
                        <GlassPopover
                          title="Snooze Email"
                          description="Pick a reminder time."
                          groupId={GROUP_ID}
                          isDark={isDark}
                          trigger={({ onPress }) => (
                            <GlassButton size="sm" groupId={GROUP_ID} isDark={isDark} onPress={onPress}>
                              Popover
                            </GlassButton>
                          )}
                        >
                          {({ close }) => (
                            <View style={{ gap: 6 }}>
                              {['In 1 Hour', 'Tomorrow · 9 AM'].map((opt) => (
                                <Pressable
                                  key={opt}
                                  onPress={() => {
                                    logEvent(`GlassPopover -> ${opt}`);
                                    close();
                                  }}
                                  style={styles.popChoice}
                                >
                                  <Text style={{ fontSize: 13, fontWeight: '600', color: theme.textPrimary }}>
                                    {opt}
                                  </Text>
                                </Pressable>
                              ))}
                            </View>
                          )}
                        </GlassPopover>

                        <GlassMenu
                          entries={menuEntries}
                          groupId={GROUP_ID}
                          isDark={isDark}
                          trigger={({ onPress }) => (
                            <GlassButton size="sm" groupId={GROUP_ID} isDark={isDark} onPress={onPress}>
                              GlassMenu
                            </GlassButton>
                          )}
                        />

                        <GlassDropdownMenu
                          label="Dropdown"
                          groupId={GROUP_ID}
                          isDark={isDark}
                          items={[
                            { key: 'd1', label: 'Mark Read', onSelect: () => logEvent('Dropdown -> Mark Read') },
                            { key: 'd2', label: 'Add Star', onSelect: () => logEvent('Dropdown -> Add Star') },
                            {
                              key: 'd3',
                              label: 'Trash',
                              destructive: true,
                              separatorBefore: true,
                              onSelect: () => logEvent('Dropdown -> Trash'),
                            },
                          ]}
                        />
                      </View>
                    </DemoSectionCard>

                    <DemoSectionCard
                      index="24"
                      title="GlassSelect (Grouped + Search)"
                      subtitle="Searchable dropdown select with section headings"
                      isDark={isDark}
                      theme={theme}
                    >
                      <GlassSelect
                        options={LAB_SELECT_OPTIONS}
                        value={selectVal}
                        onValueChange={(v) => {
                          setSelectVal(v);
                          logEvent(`GlassSelect -> ${v}`);
                        }}
                        searchPlaceholder="Search mailboxes…"
                        groupId={GROUP_ID}
                        isDark={isDark}
                      />
                    </DemoSectionCard>

                    <DemoSectionCard
                      index="25"
                      title="GlassToaster (Stacked, Swipeable, Undo & Promise)"
                      subtitle="Tap multiple buttons to stack toasts, then tap stack to expand or swipe to dismiss"
                      isDark={isDark}
                      theme={theme}
                    >
                      <View style={styles.wrapRow}>
                        <GlassButton
                          size="sm"
                          material="tinted"
                          tintColor="#10B981"
                          groupId={GROUP_ID}
                          isDark={isDark}
                          onPress={() => {
                            toast.success('Saved Successfully', { description: 'All changes synced' });
                            setGatherTriggerId((n) => n + 1);
                            logEvent('Toast: Success');
                          }}
                        >
                          Success
                        </GlassButton>
                        <GlassButton
                          size="sm"
                          groupId={GROUP_ID}
                          isDark={isDark}
                          onPress={() => {
                            toast('Message Archived', {
                              description: 'Tap Undo to restore',
                              action: {
                                label: 'Undo',
                                onAction: () => logEvent('Toast Undo clicked!'),
                              },
                            });
                            setGatherTriggerId((n) => n + 1);
                            logEvent('Toast: Undo Action');
                          }}
                        >
                          Undo
                        </GlassButton>
                        <GlassButton
                          size="sm"
                          material="tinted"
                          tintColor="#EF4444"
                          groupId={GROUP_ID}
                          isDark={isDark}
                          onPress={() => {
                            toast.error('Connection Lost', { description: 'Retry when online' });
                            logEvent('Toast: Error');
                          }}
                        >
                          Error
                        </GlassButton>
                        <GlassButton
                          size="sm"
                          groupId={GROUP_ID}
                          isDark={isDark}
                          onPress={() => {
                            void toast.promise(new Promise((r) => setTimeout(r, 1100)), {
                              loading: 'Syncing IMAP…',
                              success: 'Inbox Synced',
                              error: 'Sync Failed',
                            });
                            logEvent('Toast: Promise');
                          }}
                        >
                          Promise
                        </GlassButton>
                      </View>
                    </DemoSectionCard>
                  </>
                ) : null}
              </ScrollView>
            </LiquidGlassBackdrop>

            {/* Local Lab Wave / Aurora / Gather Overlay (100% Touch-Transparent!) */}
            <LiquidGlassWaveOverlay
              groupId={GROUP_ID}
              isDark={isDark}
              palette={wavePalette}
              waveType={waveTrigger.type}
              triggerId={waveTrigger.id}
              gatherTriggerId={gatherTriggerId}
              auroraEnabled={auroraEnabled}
              cornerRadius={38}
              style={StyleSheet.absoluteFill}
            />

            {/* Local Lab Toaster (visible inside Modal window) */}
            <GlassToaster
              groupId={GROUP_ID}
              isDark={isDark}
              topOffset={insets.top + 62}
            />

            <GlassDialog
              visible={stdDialogOpen}
              onClose={() => setStdDialogOpen(false)}
              title="Liquid Glass Dialog"
              description="Frosted glass modal sheet with Apple HIG capsule buttons."
              groupId={GROUP_ID}
              isDark={isDark}
              actions={[
                { label: 'Cancel', variant: 'default', onPress: () => logEvent('Dialog: Cancel') },
                { label: 'Confirm', variant: 'primary', onPress: () => logEvent('Dialog: Confirm') },
              ]}
            />

            <GlassDialog
              visible={alertDialogOpen}
              onClose={() => setAlertDialogOpen(false)}
              alert
              title="Delete Permanently?"
              description="This alert dialog requires an explicit button choice."
              groupId={GROUP_ID}
              isDark={isDark}
              actions={[
                { label: 'Cancel', variant: 'default', onPress: () => logEvent('Alert: Cancel') },
                { label: 'Delete', variant: 'destructive', onPress: () => logEvent('Alert: Delete') },
              ]}
            />
          </View>
        </GlassSurfaceProvider>
      </GestureHandlerRootView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  orb: {
    position: 'absolute',
    width: 240,
    height: 240,
    borderRadius: 120,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  topTitle: {
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: -0.35,
  },
  topSub: {
    fontSize: 12,
    marginTop: 1,
  },
  doneBtn: {
    backgroundColor: '#3291FF',
    paddingHorizontal: 15,
    paddingVertical: 7,
    borderRadius: 999,
  },
  doneText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '700',
  },
  diagCard: {
    borderRadius: 20,
    padding: 14,
    borderWidth: StyleSheet.hairlineWidth * 1.4,
  },
  diagHeading: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.45,
    marginBottom: 8,
  },
  badgeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  statBadge: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  statText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  logBar: {
    marginTop: 10,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  logText: {
    fontSize: 12,
    fontWeight: '600',
  },
  subLabel: {
    fontSize: 11.5,
    fontWeight: '600',
    marginTop: 10,
    marginBottom: 6,
  },
  pillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  miniPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  miniPillBlue: {
    backgroundColor: '#3291FF',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
  },
  catChip: {
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 999,
  },
  itemBox: {
    borderRadius: 22,
    padding: 14,
    borderWidth: StyleSheet.hairlineWidth * 1.4,
  },
  itemHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12,
  },
  numPill: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(50,145,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  numText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#3291FF',
  },
  itemTitle: {
    fontSize: 14.5,
    fontWeight: '700',
  },
  itemSub: {
    fontSize: 11.5,
    marginTop: 1,
  },
  itemBody: {
    width: '100%',
  },
  wrapRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  stripeStage: {
    borderRadius: 20,
    overflow: 'hidden',
    position: 'relative',
    padding: 10,
  },
  stripesBg: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    flexDirection: 'row',
  },
  cardGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 8,
  },
  popChoice: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: 'rgba(50,145,255,0.12)',
  },
});

export default LiquidGlassLabModal;
