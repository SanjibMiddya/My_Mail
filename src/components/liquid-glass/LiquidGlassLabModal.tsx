import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import {
  isLiquidGlassNativeAvailable,
  isLiquidGlassControlAvailable,
  isLiquidGlassMetaballAvailable,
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
import { GlassPortalHost, GlassPortalProvider } from './GlassPortal';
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

type BackdropScene = 'grid' | 'aurora' | 'stripes';

interface DemoSpec {
  id: string;
  num: string;
  verb: string;
  name: string;
  tagline: string;
  defaultScene?: BackdropScene;
}

const DEMOS: readonly DemoSpec[] = [
  { id: 'button', num: '01', verb: 'Press', name: 'GlassButton', tagline: 'Swells under touch, stretches on pull & bends the lines behind it.', defaultScene: 'grid' },
  { id: 'action', num: '02', verb: 'Merge', name: 'GlassActionButton', tagline: 'Arrow droplet melts in -> spinner -> self-drawing check + wave.', defaultScene: 'grid' },
  { id: 'tabs', num: '03', verb: 'Travel', name: 'GlassTabs', tagline: 'Selection glides as a crystal refractive lens with rolling GlassCounter.', defaultScene: 'grid' },
  { id: 'tabbar', num: '04', verb: 'Navigate', name: 'GlassTabBar', tagline: 'Hold & drag across tabs or past either end to stretch like gel.', defaultScene: 'grid' },
  { id: 'badge', num: '05', verb: 'Flow', name: 'GlassBadge', tagline: 'Short words flow endlessly beneath a curved magnifying rim.', defaultScene: 'stripes' },
  { id: 'slide', num: '06', verb: 'Drag', name: 'GlassSlideToConfirm', tagline: 'Drag the refractive lens thumb all the way to confirm.', defaultScene: 'grid' },
  { id: 'card', num: '07', verb: 'Hold', name: 'GlassCard', tagline: 'Frosted, Hybrid, Liquid & Clear cards over vivid color bands.', defaultScene: 'stripes' },
  { id: 'slider', num: '08', verb: 'Slide', name: 'RangeSlider', tagline: 'Thumb opens into a wide 1:1 clear lens that bends the track.', defaultScene: 'aurora' },
  { id: 'switch', num: '09', verb: 'Flip', name: 'Switch', tagline: 'Knob swells into crystal glass mid-flight, then settles.', defaultScene: 'grid' },
  { id: 'checkbox', num: '10', verb: 'Tick', name: 'Checkbox', tagline: 'Self-drawing checkmark under a reactive glass cap.', defaultScene: 'grid' },
  { id: 'select', num: '11', verb: 'Stretch', name: 'GlassSelect', tagline: 'Grouped & searchable glass list with same-window live refraction.', defaultScene: 'grid' },
  { id: 'group', num: '12', verb: 'Share', name: 'GlassButtonGroup', tagline: 'Related actions sharing one continuous body of liquid glass.', defaultScene: 'grid' },
  { id: 'dropdown', num: '13', verb: 'Open', name: 'GlassDropdownMenu', tagline: 'Actions pour out on a gooey glass neck with live refraction.', defaultScene: 'grid' },
  { id: 'popover', num: '14', verb: 'Unfold', name: 'GlassPopover', tagline: 'Small frosted glass surface unfolding right from its button.', defaultScene: 'grid' },
  { id: 'menu', num: '15', verb: 'Grow', name: 'GlassMenu', tagline: 'Full action menu with checkboxes, submenus & shortcuts.', defaultScene: 'grid' },
  { id: 'search', num: '16', verb: 'Find', name: 'GlassSearch', tagline: 'Multi-layer search whose filter droplets bud off when idle.', defaultScene: 'grid' },
  { id: 'input', num: '17', verb: 'Type', name: 'GlassInput', tagline: 'Clear droplet pinches off when typed; shakes & lifts pill on error.', defaultScene: 'grid' },
  { id: 'dialog', num: '18', verb: 'Rise', name: 'GlassDialog', tagline: 'Apple HIG frosted glass modal & alert with live backdrop bend.', defaultScene: 'aurora' },
  { id: 'accordion', num: '19', verb: 'Expand', name: 'GlassAccordion', tagline: 'Tiles & pills that spring open smoothly over live glass.', defaultScene: 'grid' },
  { id: 'toast', num: '20', verb: 'Arrive', name: 'GlassToaster', tagline: 'Stacked, swipeable toasts with Page Gather + Outward Ripple.', defaultScene: 'grid' },
  { id: 'reel', num: '21', verb: 'Spin', name: 'GlassDateReel', tagline: '3D drum wheel date & time picker with zero scroll conflict.', defaultScene: 'grid' },
  { id: 'carousel', num: '22', verb: 'Browse', name: 'GlassCarousel', tagline: 'Snapping glass slides with budding Play droplet & progress dots.', defaultScene: 'aurora' },
  { id: 'sweep', num: '23', verb: 'Turn', name: 'Waves & Aurora', tagline: 'Distortion Waves, Ambient Aurora Rim & Page Gather Ripple.', defaultScene: 'aurora' },
  { id: 'welcome', num: '24', verb: 'Enter', name: 'Welcome Page', tagline: 'Full-screen post-login Welcome experience with Radial Reveal.', defaultScene: 'grid' },
];

const GROUP_ID = 'mail_glass_studio';

const STUDIO_SEARCH_LAYERS: readonly GlassSearchLayer[] = [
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
      { value: 'p2', label: 'Howrah Branch Ops', subtitle: 'Green Finance Team' },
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

const STUDIO_SELECT_OPTIONS: readonly GlassSelectOption[] = [
  { value: 'primary', label: 'Primary Inbox', group: 'Smart Mailboxes' },
  { value: 'vip', label: 'VIP Priority', group: 'Smart Mailboxes' },
  { value: 'finance', label: 'Green Finance', group: 'Work Folders' },
  { value: 'travel', label: 'Kashmir & Ladakh', group: 'Personal' },
];

// ---------------------------------------------------------------------------
// Exact `liquidglass.onemorethink.dev` Fading 13×9 Hairline Optical Grid
// ---------------------------------------------------------------------------
const OpticalBackdropScene: React.FC<{
  scene: BackdropScene;
  isDark: boolean;
}> = React.memo(({ scene, isDark }) => {
  const { width: winW, height: winH } = useWindowDimensions();
  const bg = isDark ? '#0A0A0A' : '#FFFFFF';
  const lineRgb = isDark ? '255,255,255' : '0,0,0';

  if (scene === 'aurora') {
    return (
      <View style={[StyleSheet.absoluteFill, { backgroundColor: isDark ? '#0B1026' : '#EBF3FF' }]}>
        <View style={[styles.orb, { top: winH * 0.14, left: -50, width: 260, height: 260, borderRadius: 130, backgroundColor: '#22D3EE', opacity: isDark ? 0.55 : 0.42 }]} />
        <View style={[styles.orb, { top: winH * 0.22, right: -40, width: 240, height: 240, borderRadius: 120, backgroundColor: '#A855F7', opacity: isDark ? 0.55 : 0.40 }]} />
        <View style={[styles.orb, { top: winH * 0.46, left: winW * 0.16, width: 250, height: 250, borderRadius: 125, backgroundColor: '#EC4899', opacity: isDark ? 0.52 : 0.36 }]} />
        <View style={[styles.orb, { bottom: winH * 0.12, right: -20, width: 270, height: 270, borderRadius: 135, backgroundColor: '#2563EB', opacity: isDark ? 0.58 : 0.40 }]} />
        <View style={[styles.orb, { bottom: winH * 0.22, left: -30, width: 200, height: 200, borderRadius: 100, backgroundColor: '#F59E0B', opacity: isDark ? 0.45 : 0.36 }]} />
        <View
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: isDark ? 'rgba(6,8,16,0.34)' : 'rgba(255,255,255,0.22)' },
          ]}
        />
      </View>
    );
  }

  if (scene === 'stripes') {
    return (
      <View style={[StyleSheet.absoluteFill, { backgroundColor: bg }]}>
        <View style={{ flex: 1, flexDirection: 'row', opacity: isDark ? 0.85 : 0.92 }}>
          <View style={{ flex: 1, backgroundColor: '#0A84FF' }} />
          <View style={{ flex: 1, backgroundColor: '#5E5CE6' }} />
          <View style={{ flex: 1, backgroundColor: '#BF5AF2' }} />
          <View style={{ flex: 1, backgroundColor: '#FF375F' }} />
          <View style={{ flex: 1, backgroundColor: '#FF9F0A' }} />
          <View style={{ flex: 1, backgroundColor: '#30D158' }} />
        </View>
        <View style={[styles.orb, { top: winH * 0.28, left: winW * 0.12, width: 130, height: 130, borderRadius: 65, backgroundColor: '#FFD60A' }]} />
        <View style={[styles.orb, { top: winH * 0.48, right: winW * 0.10, width: 150, height: 150, borderRadius: 75, backgroundColor: '#FFFFFF', opacity: 0.92 }]} />
      </View>
    );
  }

  // Default: Exact website fine 40px fading hairline grid centered on the stage!
  const cell = 36;
  const cols = Math.ceil(winW / cell) + 1;
  const rows = Math.ceil((winH * 0.68) / cell);
  const gridTop = winH * 0.17;

  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: bg }]}>
      <Svg width={winW} height={winH} style={StyleSheet.absoluteFill}>
        {Array.from({ length: cols }, (_, c) => {
          const x = c * cell + (winW - (cols - 1) * cell) * 0.5;
          const dx = Math.abs((x - winW * 0.5) / (winW * 0.48));
          const op = Math.max(0, Math.min(1, (1 - dx) / 0.45)) * (isDark ? 0.14 : 0.11);
          if (op < 0.01) return null;
          return (
            <Path
              key={`v${c}`}
              d={`M${x} ${gridTop} V${gridTop + rows * cell}`}
              stroke={`rgba(${lineRgb},${op.toFixed(3)})`}
              strokeWidth={1}
            />
          );
        })}
        {Array.from({ length: rows + 1 }, (_, r) => {
          const y = gridTop + r * cell;
          const dy = Math.abs((y - (gridTop + rows * cell * 0.5)) / (rows * cell * 0.52));
          const op = Math.max(0, Math.min(1, (1 - dy) / 0.45)) * (isDark ? 0.14 : 0.11);
          if (op < 0.01) return null;
          return (
            <Path
              key={`h${r}`}
              d={`M16 ${y} H${winW - 16}`}
              stroke={`rgba(${lineRgb},${op.toFixed(3)})`}
              strokeWidth={1}
            />
          );
        })}
      </Svg>
    </View>
  );
});

export const LiquidGlassLabModal: React.FC<LiquidGlassLabModalProps> = ({
  visible,
  theme,
  onClose,
  onReplayWelcome,
}) => {
  const insets = useSafeAreaInsets();
  const glassStyleMode = useGlassStyleMode();
  const navScrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  const [localDark, setLocalDark] = useState(theme.mode === 'dark');
  const [activeIdx, setActiveIdx] = useState(0);
  const [surface, setSurface] = useState<GlassSurface>('hybrid');
  const [scene, setScene] = useState<BackdropScene>('grid');

  // Wave / Aurora / Gather (isolated to mail_glass_studio)
  const [wavePalette, setWavePalette] = useState<WavePaletteName>('colorful');
  const [waveTrigger, setWaveTrigger] = useState<{ id: number; type: WaveType }>({
    id: 0,
    type: 'vertical',
  });
  const [gatherTriggerId, setGatherTriggerId] = useState(0);
  const [auroraEnabled, setAuroraEnabled] = useState(false);

  // Per-demo interactive states (only the active demo renders!)
  const [actionResetKey, setActionResetKey] = useState(0);
  const [rangeTab, setRangeTab] = useState<'day' | 'week' | 'month' | 'year'>('week');
  const [barTab, setBarTab] = useState<'inbox' | 'vip' | 'search' | 'drafts'>('inbox');
  const [sliderVal, setSliderVal] = useState(48);
  const [sw1, setSw1] = useState(true);
  const [sw2, setSw2] = useState(false);
  const [cb1, setCb1] = useState(true);
  const [cb2, setCb2] = useState(false);
  const [selectVal, setSelectVal] = useState<string | null>('primary');
  const [groupAct, setGroupAct] = useState<'archive' | 'report' | 'snooze'>('archive');
  const [menuPinned, setMenuPinned] = useState(true);
  const [menuMuted, setMenuMuted] = useState(false);
  const [inputVal, setInputVal] = useState('sanjib@mymail.app');
  const [inputInvalid, setInputInvalid] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [alertOpen, setAlertOpen] = useState(false);
  const [accVariant, setAccVariant] = useState<'tiles' | 'pills'>('tiles');
  const [reelMode, setReelMode] = useState<'datetime' | 'date' | 'time'>('datetime');
  const [reelVal, setReelVal] = useState<GlassDateReelValue>({
    month: 11,
    day: 30,
    year: 2026,
    hour: 9,
    minute: 30,
    ampm: 'AM',
  });

  const activeDemo = DEMOS[activeIdx] ?? DEMOS[0]!;
  const isDark = localDark;
  const primaryText = isDark ? '#FFFFFF' : '#0A0A0A';
  const mutedText = isDark ? 'rgba(255,255,255,0.56)' : 'rgba(17,24,39,0.56)';
  const railColor = isDark ? 'rgba(255,255,255,0.11)' : 'rgba(0,0,0,0.09)';
  const reticleBg = isDark ? '#0A0A0A' : '#FFFFFF';
  const reticleBorder = isDark ? 'rgba(255,255,255,0.24)' : 'rgba(0,0,0,0.18)';

  const jumpTo = useCallback((idx: number) => {
    const wrapped = ((idx % DEMOS.length) + DEMOS.length) % DEMOS.length;
    void Haptics.selectionAsync();
    setActiveIdx(wrapped);
    const nextSpec = DEMOS[wrapped];
    if (nextSpec?.defaultScene) {
      setScene(nextSpec.defaultScene);
    }
    navScrollRef.current?.scrollTo({ x: Math.max(0, wrapped * 102 - 80), animated: true });
  }, []);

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
      { type: 'label', key: 'l1', label: 'MESSAGE OPTIONS' },
      {
        type: 'checkbox',
        key: 'pin',
        label: 'Pin Thread',
        checked: menuPinned,
        onToggle: (v) => setMenuPinned(v),
      },
      {
        type: 'checkbox',
        key: 'mute',
        label: 'Mute Thread',
        checked: menuMuted,
        onToggle: (v) => setMenuMuted(v),
      },
      { type: 'separator', key: 's1' },
      {
        type: 'submenu',
        key: 'move',
        label: 'Move to Folder',
        items: [
          { key: 'arch', label: 'Archive', onSelect: () => toast.success('Moved to Archive') },
          { key: 'vip', label: 'VIP Priority', onSelect: () => toast.success('Moved to VIP') },
        ],
      },
      { type: 'separator', key: 's2' },
      {
        type: 'item',
        key: 'del',
        label: 'Delete',
        shortcut: '⌫',
        destructive: true,
        onSelect: () => toast.error('Deleted'),
      },
    ],
    [menuMuted, menuPinned]
  );

  const carouselSlides = useMemo(
    () => [
      {
        key: 's1',
        render: () => (
          <GlassCard
            surface={surface}
            groupId={GROUP_ID}
            isDark={isDark}
            borderRadius={24}
            style={{ flex: 1 }}
            contentStyle={{ padding: 16, flex: 1, justifyContent: 'space-between' }}
          >
            <Text style={{ fontSize: 11, fontWeight: '800', color: '#3291FF' }}>01 · OPTICS</Text>
            <Text style={{ fontSize: 16, fontWeight: '700', color: primaryText }}>
              Live AGSL Bending
            </Text>
            <Text style={{ fontSize: 12.5, color: mutedText }}>
              Watch the colorful backdrop curve inside the glass rim.
            </Text>
          </GlassCard>
        ),
      },
      {
        key: 's2',
        render: () => (
          <GlassCard
            surface="clear"
            groupId={GROUP_ID}
            isDark={isDark}
            borderRadius={24}
            style={{ flex: 1 }}
            contentStyle={{ padding: 16, flex: 1, justifyContent: 'space-between' }}
          >
            <Text style={{ fontSize: 11, fontWeight: '800', color: '#10B981' }}>02 · CLEAR</Text>
            <Text style={{ fontSize: 16, fontWeight: '700', color: primaryText }}>
              1:1 Crystal Lens
            </Text>
            <Text style={{ fontSize: 12.5, color: mutedText }}>
              Zero frost with vivid chromatic dispersion at edges.
            </Text>
          </GlassCard>
        ),
      },
      {
        key: 's3',
        render: () => (
          <GlassCard
            surface="frosted"
            groupId={GROUP_ID}
            isDark={isDark}
            borderRadius={24}
            style={{ flex: 1 }}
            contentStyle={{ padding: 16, flex: 1, justifyContent: 'space-between' }}
          >
            <Text style={{ fontSize: 11, fontWeight: '800', color: '#F59E0B' }}>03 · FROSTED</Text>
            <Text style={{ fontSize: 16, fontWeight: '700', color: primaryText }}>
              Apple HIG Pane
            </Text>
            <Text style={{ fontSize: 12.5, color: mutedText }}>
              Readable over any busy background or mail list.
            </Text>
          </GlassCard>
        ),
      },
    ],
    [isDark, mutedText, primaryText, surface]
  );

  const tabDistances = { day: 8.4, week: 52.1, month: 214, year: 2480 } as const;

  const renderActiveStage = () => {
    switch (activeDemo.id) {
      case 'button':
        return (
          <View style={styles.stageCenter}>
            <GlassButton
              size="xl"
              groupId={GROUP_ID}
              isDark={isDark}
              onPress={() => toast.info('Clear Glass Pressed')}
            >
              Hold & Pull
            </GlassButton>
            <View style={[styles.rowWrap, { marginTop: 18 }]}>
              <GlassButton
                size="md"
                material="tinted"
                tintColor="#007AFF"
                groupId={GROUP_ID}
                isDark={isDark}
                onPress={() => toast.success('Saved')}
              >
                Continue
              </GlassButton>
              <GlassButton
                size="md"
                material="tinted"
                tintColor="#EF4444"
                groupId={GROUP_ID}
                isDark={isDark}
                onPress={() => toast.error('Deleted')}
              >
                Delete
              </GlassButton>
              <GlassButton
                size="md"
                material="tinted"
                tintColor="#10B981"
                groupId={GROUP_ID}
                isDark={isDark}
                onPress={() => toast.success('Published')}
              >
                Publish
              </GlassButton>
            </View>
          </View>
        );

      case 'action':
        return (
          <View style={styles.stageCenter}>
            <GlassActionButton
              resetKey={actionResetKey}
              size="lg"
              material="tinted"
              tintColor="#0A6CFF"
              pendingLabel="Deploying…"
              successLabel="Deployed"
              sweep={{ from: 'center', palette: 'ocean' }}
              groupId={GROUP_ID}
              isDark={isDark}
              onAction={() =>
                new Promise((res) =>
                  setTimeout(() => {
                    setWaveTrigger((p) => ({ id: p.id + 1, type: 'center' }));
                    res(undefined);
                  }, 1050)
                )
              }
            >
              Deploy to production
            </GlassActionButton>
            <Pressable
              onPress={() => {
                void Haptics.selectionAsync();
                setActionResetKey((k) => k + 1);
              }}
              style={{ marginTop: 20, paddingVertical: 6, paddingHorizontal: 12 }}
            >
              <Text style={{ fontSize: 13.5, fontWeight: '600', color: mutedText }}>
                ↺ Start over
              </Text>
            </Pressable>
          </View>
        );

      case 'tabs':
        return (
          <View style={styles.stageCenter}>
            <View style={{ alignItems: 'center', marginBottom: 22 }}>
              <GlassCounter
                value={tabDistances[rangeTab]}
                decimals={rangeTab === 'day' || rangeTab === 'week' ? 1 : 0}
                suffix=" km"
                textStyle={{
                  fontSize: 44,
                  fontWeight: '700',
                  letterSpacing: -1.2,
                  color: primaryText,
                }}
              />
              <Text style={{ fontSize: 13.5, color: mutedText, marginTop: 4 }}>
                Distance this {rangeTab}
              </Text>
            </View>
            <GlassTabs
              value={rangeTab}
              onValueChange={setRangeTab}
              size="lg"
              groupId={GROUP_ID}
              isDark={isDark}
              options={[
                { value: 'day', label: 'Day' },
                { value: 'week', label: 'Week' },
                { value: 'month', label: 'Month' },
                { value: 'year', label: 'Year' },
              ]}
            />
          </View>
        );

      case 'tabbar':
        return (
          <View style={[styles.stageCenter, { width: '100%', paddingHorizontal: 8 }]}>
            <Text style={{ fontSize: 12.5, color: mutedText, marginBottom: 18 }}>
              Active section: <Text style={{ color: '#3291FF', fontWeight: '700' }}>{barTab.toUpperCase()}</Text>
            </Text>
            <GlassTabBar
              items={tabBarItems}
              value={barTab}
              onValueChange={setBarTab}
              groupId={GROUP_ID}
              isDark={isDark}
            />
          </View>
        );

      case 'badge':
        return (
          <View style={styles.stageCenter}>
            <View style={styles.rowWrap}>
              <GlassBadge color="#F97316" groupId={GROUP_ID} isDark={isDark}>NEW</GlassBadge>
              <GlassBadge color="#3291FF" groupId={GROUP_ID} isDark={isDark}>BETA</GlassBadge>
              <GlassBadge color="#AF52DE" groupId={GROUP_ID} isDark={isDark}>PRO</GlassBadge>
              <GlassBadge color="#10B981" groupId={GROUP_ID} isDark={isDark}>LIVE</GlassBadge>
              <GlassBadge color="#EF4444" groupId={GROUP_ID} isDark={isDark}>SALE</GlassBadge>
            </View>
          </View>
        );

      case 'slide':
        return (
          <View style={[styles.stageCenter, { width: '100%', maxWidth: 320 }]}>
            <GlassSlideToConfirm
              pendingLabel="Sending…"
              successLabel="Sent"
              resetAfter={2200}
              groupId={GROUP_ID}
              isDark={isDark}
              onConfirm={() =>
                new Promise((r) =>
                  setTimeout(() => {
                    toast.success('Transfer Confirmed');
                    r(undefined);
                  }, 850)
                )
              }
            >
              Slide to send ₹2,400
            </GlassSlideToConfirm>
          </View>
        );

      case 'card':
        return (
          <View style={[styles.stageCenter, { width: '100%' }]}>
            <View style={styles.cardGrid}>
              {(['frosted', 'hybrid', 'liquid', 'clear'] as const).map((sf) => (
                <GlassCard
                  key={sf}
                  surface={sf}
                  groupId={GROUP_ID}
                  isDark={isDark}
                  borderRadius={26}
                  style={{ width: '48%', height: 126 }}
                  contentStyle={{ padding: 14, flex: 1, justifyContent: 'space-between' }}
                >
                  <Text style={{ fontSize: 11.5, fontWeight: '800', color: '#FFFFFF', letterSpacing: 0.4 }}>
                    {sf.toUpperCase()}
                  </Text>
                  <View>
                    <Text style={{ fontSize: 26, fontWeight: '300', color: '#FFFFFF', letterSpacing: -1 }}>
                      24°
                    </Text>
                    <Text style={{ fontSize: 11.5, fontWeight: '600', color: 'rgba(255,255,255,0.85)' }}>
                      Kolkata · Clear
                    </Text>
                  </View>
                </GlassCard>
              ))}
            </View>
          </View>
        );

      case 'slider':
        return (
          <View style={[styles.stageCenter, { width: '100%', maxWidth: 320, gap: 22 }]}>
            <GlassRangeSlider
              label="Brightness"
              value={sliderVal}
              onChange={setSliderVal}
              color="#3291FF"
              size="lg"
              groupId={GROUP_ID}
              isDark={isDark}
            />
            <GlassRangeSlider
              label="Refraction"
              value={Math.min(100, sliderVal + 18)}
              onChange={(v) => setSliderVal(Math.max(0, v - 18))}
              color="#34C759"
              size="md"
              groupId={GROUP_ID}
              isDark={isDark}
            />
          </View>
        );

      case 'switch':
        return (
          <View style={[styles.stageCenter, { width: '100%', maxWidth: 300, gap: 18 }]}>
            <GlassSwitch
              checked={sw1}
              onChange={setSw1}
              label="Notifications"
              description="Banners and haptics"
              size="lg"
              color="#3291FF"
              groupId={GROUP_ID}
              isDark={isDark}
            />
            <GlassSwitch
              checked={sw2}
              onChange={setSw2}
              label="VIP Smart Filter"
              description="Instant priority inbox"
              size="md"
              color="#34C759"
              groupId={GROUP_ID}
              isDark={isDark}
            />
          </View>
        );

      case 'checkbox':
        return (
          <View style={[styles.stageCenter, { gap: 18 }]}>
            <GlassCheckbox
              checked={cb1}
              onChange={setCb1}
              label="Remember this device"
              size="lg"
              shape="rounded"
              groupId={GROUP_ID}
              isDark={isDark}
            />
            <GlassCheckbox
              checked={cb2}
              onChange={setCb2}
              label="Circle selection cap"
              size="lg"
              shape="circle"
              color="#34C759"
              groupId={GROUP_ID}
              isDark={isDark}
            />
          </View>
        );

      case 'select':
        return (
          <View style={[styles.stageCenter, { width: '100%', maxWidth: 300 }]}>
            <GlassSelect
              label="Mailbox Destination"
              options={STUDIO_SELECT_OPTIONS}
              value={selectVal}
              onValueChange={(v) => {
                setSelectVal(v);
                toast.info(`Selected ${v}`);
              }}
              searchPlaceholder="Search mailboxes…"
              groupId={GROUP_ID}
              isDark={isDark}
            />
          </View>
        );

      case 'group':
        return (
          <View style={styles.stageCenter}>
            <GlassButtonGroup size="lg" groupId={GROUP_ID} isDark={isDark}>
              <GlassButtonGroupItem
                active={groupAct === 'archive'}
                onPress={() => {
                  setGroupAct('archive');
                  toast.info('Archive');
                }}
              >
                Archive
              </GlassButtonGroupItem>
              <GlassButtonGroupSeparator />
              <GlassButtonGroupItem
                active={groupAct === 'report'}
                onPress={() => {
                  setGroupAct('report');
                  toast.warning('Reported');
                }}
              >
                Report
              </GlassButtonGroupItem>
              <GlassButtonGroupSeparator />
              <GlassButtonGroupItem
                active={groupAct === 'snooze'}
                reveal="Snooze"
                onPress={() => {
                  setGroupAct('snooze');
                  toast.info('Snoozed');
                }}
              >
                ⏰
              </GlassButtonGroupItem>
            </GlassButtonGroup>
          </View>
        );

      case 'dropdown':
        return (
          <View style={styles.stageCenter}>
            <GlassDropdownMenu
              label="Actions"
              groupId={GROUP_ID}
              isDark={isDark}
              items={[
                { key: 'r', label: 'Rename', onSelect: () => toast.info('Rename') },
                { key: 'd', label: 'Duplicate', onSelect: () => toast.info('Duplicate') },
                { key: 's', label: 'Share', onSelect: () => toast.success('Shared') },
                { key: 'x', label: 'Delete', destructive: true, separatorBefore: true, onSelect: () => toast.error('Deleted') },
              ]}
            />
          </View>
        );

      case 'popover':
        return (
          <View style={styles.stageCenter}>
            <GlassPopover
              title="Remind me"
              description="We will send one notification, then leave you alone."
              groupId={GROUP_ID}
              isDark={isDark}
              trigger={({ onPress }) => (
                <GlassButton size="lg" groupId={GROUP_ID} isDark={isDark} onPress={onPress}>
                  Remind me
                </GlassButton>
              )}
            >
              {({ close }) => (
                <View style={{ gap: 6 }}>
                  {['In an hour', 'Tonight at 8', 'Tomorrow morning'].map((lbl) => (
                    <Pressable
                      key={lbl}
                      onPress={() => {
                        toast.success('Reminder Set', { description: lbl });
                        close();
                      }}
                      style={[
                        styles.popChoice,
                        { backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.05)' },
                      ]}
                    >
                      <Text style={{ fontSize: 13.5, fontWeight: '600', color: primaryText }}>
                        {lbl}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              )}
            </GlassPopover>
          </View>
        );

      case 'menu':
        return (
          <View style={styles.stageCenter}>
            <GlassMenu
              entries={menuEntries}
              groupId={GROUP_ID}
              isDark={isDark}
              trigger={({ onPress }) => (
                <GlassButton size="lg" groupId={GROUP_ID} isDark={isDark} onPress={onPress}>
                  Open Menu •••
                </GlassButton>
              )}
            />
          </View>
        );

      case 'search':
        return (
          <View style={[styles.stageCenter, { width: '100%', maxWidth: 340 }]}>
            <GlassSearch
              layers={STUDIO_SEARCH_LAYERS}
              groupId={GROUP_ID}
              isDark={isDark}
              onAction={(item, layer) =>
                toast.success(item.label, { description: `Opened from ${layer.label}` })
              }
            />
          </View>
        );

      case 'input':
        return (
          <View style={[styles.stageCenter, { width: '100%', maxWidth: 320, gap: 14 }]}>
            <GlassInput
              size="lg"
              value={inputVal}
              onValueChange={(v) => {
                setInputVal(v);
                if (inputInvalid && v.includes('@')) setInputInvalid(false);
              }}
              placeholder="you@example.com"
              invalid={inputInvalid}
              errorMessage="Enter a valid email address."
              groupId={GROUP_ID}
              isDark={isDark}
            />
            <GlassButton
              size="md"
              material="tinted"
              tintColor="#007AFF"
              groupId={GROUP_ID}
              isDark={isDark}
              onPress={() => {
                if (!inputVal.includes('@')) {
                  setInputInvalid(false);
                  setTimeout(() => setInputInvalid(true), 20);
                } else {
                  setInputInvalid(false);
                  setTimeout(() => setInputInvalid(true), 20);
                }
              }}
            >
              Test Shake Validation
            </GlassButton>
          </View>
        );

      case 'dialog':
        return (
          <View style={styles.stageCenter}>
            <View style={styles.rowWrap}>
              <GlassButton
                size="lg"
                material="tinted"
                tintColor="#007AFF"
                groupId={GROUP_ID}
                isDark={isDark}
                onPress={() => setDialogOpen(true)}
              >
                Rename Dialog
              </GlassButton>
              <GlassButton
                size="lg"
                material="tinted"
                tintColor="#EF4444"
                groupId={GROUP_ID}
                isDark={isDark}
                onPress={() => setAlertOpen(true)}
              >
                Alert Dialog
              </GlassButton>
            </View>
          </View>
        );

      case 'accordion':
        return (
          <View style={[styles.stageCenter, { width: '100%', maxWidth: 340, gap: 12 }]}>
            <GlassTabs
              size="sm"
              value={accVariant}
              onValueChange={setAccVariant}
              groupId={GROUP_ID}
              isDark={isDark}
              options={[
                { value: 'tiles', label: 'Tiles' },
                { value: 'pills', label: 'Pills' },
              ]}
            />
            <GlassAccordion
              variant={accVariant}
              defaultValue={['a1']}
              groupId={GROUP_ID}
              isDark={isDark}
            >
              <GlassAccordionItem value="a1" title="Real AGSL Refraction" subtitle="Option C optics">
                <Text style={{ fontSize: 13, lineHeight: 19, color: mutedText }}>
                  Rendered as a sibling above the backdrop so every edge bends the grid live.
                </Text>
              </GlassAccordionItem>
              <GlassAccordionItem value="a2" title="Zero Nested Modal Bug" subtitle="Same-window portal">
                <Text style={{ fontSize: 13, lineHeight: 19, color: mutedText }}>
                  Popovers, menus, selects & dialogs stay in one window at 120Hz.
                </Text>
              </GlassAccordionItem>
            </GlassAccordion>
          </View>
        );

      case 'toast':
        return (
          <View style={styles.stageCenter}>
            <View style={styles.rowWrap}>
              <GlassButton
                size="md"
                material="tinted"
                tintColor="#10B981"
                groupId={GROUP_ID}
                isDark={isDark}
                onPress={() => {
                  toast.success('Changes saved', { description: 'Synced across devices' });
                  setGatherTriggerId((n) => n + 1);
                }}
              >
                Success
              </GlassButton>
              <GlassButton
                size="md"
                groupId={GROUP_ID}
                isDark={isDark}
                onPress={() => {
                  toast('Message archived', {
                    description: 'Tap Undo to restore',
                    action: { label: 'Undo', onAction: () => toast.info('Restored') },
                  });
                  setGatherTriggerId((n) => n + 1);
                }}
              >
                Undo Toast
              </GlassButton>
              <GlassButton
                size="md"
                groupId={GROUP_ID}
                isDark={isDark}
                onPress={() => {
                  void toast.promise(new Promise((r) => setTimeout(r, 1100)), {
                    loading: 'Uploading…',
                    success: 'Uploaded',
                    error: 'Failed',
                  });
                }}
              >
                Promise
              </GlassButton>
            </View>
          </View>
        );

      case 'reel':
        return (
          <View style={[styles.stageCenter, { width: '100%', maxWidth: 330, gap: 14 }]}>
            <GlassTabs
              size="sm"
              value={reelMode}
              onValueChange={setReelMode}
              groupId={GROUP_ID}
              isDark={isDark}
              options={[
                { value: 'datetime', label: 'Date & Time' },
                { value: 'date', label: 'Date' },
                { value: 'time', label: 'Time' },
              ]}
            />
            <GlassDateReel
              mode={reelMode}
              value={reelVal}
              onChange={setReelVal}
              groupId={GROUP_ID}
              isDark={isDark}
            />
          </View>
        );

      case 'carousel':
        return (
          <View style={[styles.stageCenter, { width: '100%' }]}>
            <GlassCarousel slides={carouselSlides} groupId={GROUP_ID} isDark={isDark} />
          </View>
        );

      case 'sweep':
        return (
          <View style={[styles.stageCenter, { gap: 14 }]}>
            <View style={styles.rowWrap}>
              {(['colorful', 'ocean', 'sunset', 'green', 'mono'] as const).map((pal) => (
                <Pressable
                  key={pal}
                  onPress={() => {
                    void Haptics.selectionAsync();
                    setWavePalette(pal);
                  }}
                  style={[
                    styles.miniChip,
                    {
                      backgroundColor:
                        wavePalette === pal
                          ? '#3291FF'
                          : isDark
                            ? 'rgba(255,255,255,0.10)'
                            : 'rgba(0,0,0,0.06)',
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: '700',
                      color: wavePalette === pal ? '#FFFFFF' : primaryText,
                    }}
                  >
                    {pal}
                  </Text>
                </Pressable>
              ))}
            </View>
            <View style={styles.rowWrap}>
              <GlassButton
                size="md"
                groupId={GROUP_ID}
                isDark={isDark}
                onPress={() => setWaveTrigger((p) => ({ id: p.id + 1, type: 'vertical' }))}
              >
                Vertical Wave
              </GlassButton>
              <GlassButton
                size="md"
                groupId={GROUP_ID}
                isDark={isDark}
                onPress={() => setWaveTrigger((p) => ({ id: p.id + 1, type: 'center' }))}
              >
                Ring Wave
              </GlassButton>
              <GlassButton
                size="md"
                groupId={GROUP_ID}
                isDark={isDark}
                onPress={() => setGatherTriggerId((n) => n + 1)}
              >
                Gather Ripple
              </GlassButton>
            </View>
            <GlassSwitch
              checked={auroraEnabled}
              onChange={setAuroraEnabled}
              label="Ambient Aurora Bezel Rim"
              color="#8B5CF6"
              groupId={GROUP_ID}
              isDark={isDark}
            />
          </View>
        );

      case 'welcome':
      default:
        return (
          <View style={styles.stageCenter}>
            <GlassButton
              size="xl"
              material="tinted"
              tintColor="#3291FF"
              groupId={GROUP_ID}
              isDark={isDark}
              onPress={() => {
                onClose();
                setTimeout(() => onReplayWelcome?.(), 180);
              }}
            >
              Launch Welcome Page
            </GlassButton>
          </View>
        );
    }
  };

  const nativeStatus = isLiquidGlassNativeAvailable()
    ? isLiquidGlassControlAvailable() && isLiquidGlassMetaballAvailable()
      ? 'AGSL v7'
      : isLiquidGlassV4Available()
        ? 'AGSL v6'
        : 'AGSL'
    : 'FALLBACK';

  return (
    <Modal
      visible={visible}
      animationType="slide"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
    >
      <GestureHandlerRootView style={{ flex: 1 }}>
        <GlassSurfaceProvider surface={surface}>
          <GlassPortalProvider>
            <View style={[styles.root, { backgroundColor: isDark ? '#0A0A0A' : '#FFFFFF' }]}>
              {/* =================================================================
                  LAYER 1 (BACKGROUND ONLY): LiquidGlassBackdrop
                  ZERO interactive glass controls are descendants of this view!
                  Every Glass* component sits ABOVE it as a sibling -> 100% REAL AGSL!
                 ================================================================= */}
              <LiquidGlassBackdrop
                groupId={GROUP_ID}
                style={StyleSheet.absoluteFill}
              >
                <OpticalBackdropScene scene={scene} isDark={isDark} />
              </LiquidGlassBackdrop>

              {/* Architectural Frame Rails */}
              <View pointerEvents="none" style={[styles.railVert, { left: 12, backgroundColor: railColor }]} />
              <View pointerEvents="none" style={[styles.railVert, { right: 12, backgroundColor: railColor }]} />

              {/* =================================================================
                  LAYER 2 (FOREGROUND SIBLING ABOVE BACKDROP): 120Hz Studio UI
                 ================================================================= */}
              <View style={styles.foreground}>
                {/* Minimalist Architectural Top Bar */}
                <View
                  style={[
                    styles.topBar,
                    {
                      paddingTop: insets.top + 8,
                      borderBottomColor: railColor,
                    },
                  ]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.brandTitle, { color: primaryText, fontFamily: SF_FONT.displayBold }]}>
                      Liquid Glass Studio
                    </Text>
                    <Text style={[styles.brandMeta, { color: mutedText }]}>
                      API {String(Platform.Version)} · {nativeStatus} · Wave {isLiquidGlassWaveAvailable() ? 'ON' : 'OFF'}
                    </Text>
                  </View>

                  {/* Theme Flip (with vertical AGSL Wave!) */}
                  <Pressable
                    onPress={() => {
                      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      setWaveTrigger((p) => ({ id: p.id + 1, type: 'vertical' }));
                      setLocalDark((d) => !d);
                    }}
                    style={[
                      styles.iconBtn,
                      {
                        borderColor: railColor,
                        backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)',
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 15 }}>{isDark ? '☀' : '☾'}</Text>
                  </Pressable>

                  <Pressable
                    onPress={() => {
                      void Haptics.selectionAsync();
                      onClose();
                    }}
                    style={styles.donePill}
                  >
                    <Text style={styles.doneText}>Done</Text>
                  </Pressable>

                  <View pointerEvents="none" style={[styles.reticle, { left: 9, bottom: -3.5, backgroundColor: reticleBg, borderColor: reticleBorder }]} />
                  <View pointerEvents="none" style={[styles.reticle, { right: 9, bottom: -3.5, backgroundColor: reticleBg, borderColor: reticleBorder }]} />
                </View>

                {/* Horizontal Component Index Selector */}
                <View style={[styles.stripWrap, { borderBottomColor: railColor }]}>
                  <ScrollView
                    ref={navScrollRef}
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ paddingHorizontal: 18, gap: 6, alignItems: 'center' }}
                  >
                    {DEMOS.map((d, idx) => {
                      const active = idx === activeIdx;
                      return (
                        <Pressable
                          key={d.id}
                          onPress={() => jumpTo(idx)}
                          style={[
                            styles.navChip,
                            {
                              backgroundColor: active
                                ? primaryText
                                : isDark
                                  ? 'rgba(255,255,255,0.08)'
                                  : 'rgba(0,0,0,0.055)',
                            },
                          ]}
                        >
                          <Text
                            style={{
                              fontSize: 11.5,
                              fontWeight: '700',
                              color: active ? (isDark ? '#000000' : '#FFFFFF') : mutedText,
                            }}
                          >
                            {d.num}
                          </Text>
                          <Text
                            style={{
                              fontSize: 12.5,
                              fontWeight: '600',
                              color: active ? (isDark ? '#000000' : '#FFFFFF') : primaryText,
                            }}
                          >
                            {d.verb}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                </View>

                {/* Active Component Header */}
                <View style={styles.demoHeader}>
                  <Text style={[styles.demoNum, { color: '#3291FF' }]}>
                    {activeDemo.num} / {String(DEMOS.length).padStart(2, '0')} · {activeDemo.verb.toUpperCase()}
                  </Text>
                  <Text style={[styles.demoName, { color: primaryText, fontFamily: SF_FONT.displayBold }]}>
                    {activeDemo.name}
                  </Text>
                  <Text style={[styles.demoTagline, { color: mutedText }]}>
                    {activeDemo.tagline}
                  </Text>
                </View>

                {/* Dedicated Single-Component Interactive Stage (Zero ScrollView Conflict!) */}
                <Animated.View
                  key={activeDemo.id}
                  entering={FadeIn.duration(180)}
                  style={styles.stageArea}
                >
                  {renderActiveStage()}
                </Animated.View>

                {/* Compact Bottom Live Controls & Prev/Next Bar */}
                <View
                  style={[
                    styles.bottomBar,
                    {
                      paddingBottom: Math.max(insets.bottom, 12) + 8,
                      borderTopColor: railColor,
                      backgroundColor: isDark ? 'rgba(10,10,10,0.82)' : 'rgba(255,255,255,0.86)',
                    },
                  ]}
                >
                  <View pointerEvents="none" style={[styles.reticle, { left: 9, top: -3.5, backgroundColor: reticleBg, borderColor: reticleBorder }]} />
                  <View pointerEvents="none" style={[styles.reticle, { right: 9, top: -3.5, backgroundColor: reticleBg, borderColor: reticleBorder }]} />

                  {/* Row 1: Surface + Backdrop Scene + Global Style Mode */}
                  <View style={styles.tunerRow}>
                    <Pressable
                      onPress={() => {
                        const order: GlassSurface[] = ['hybrid', 'liquid', 'frosted'];
                        const next = order[(order.indexOf(surface) + 1) % order.length] ?? 'hybrid';
                        void Haptics.selectionAsync();
                        setSurface(next);
                      }}
                      style={[styles.tunerBtn, { borderColor: railColor }]}
                    >
                      <Text style={[styles.tunerKey, { color: mutedText }]}>GLASS</Text>
                      <Text style={[styles.tunerVal, { color: primaryText }]}>{surface}</Text>
                    </Pressable>

                    <Pressable
                      onPress={() => {
                        const order: BackdropScene[] = ['grid', 'aurora', 'stripes'];
                        const next = order[(order.indexOf(scene) + 1) % order.length] ?? 'grid';
                        void Haptics.selectionAsync();
                        setScene(next);
                      }}
                      style={[styles.tunerBtn, { borderColor: railColor }]}
                    >
                      <Text style={[styles.tunerKey, { color: mutedText }]}>SCENE</Text>
                      <Text style={[styles.tunerVal, { color: primaryText }]}>{scene}</Text>
                    </Pressable>

                    <Pressable
                      onPress={() => {
                        const order: GlassStyleMode[] = ['liquid', 'blur', 'solid'];
                        const next = order[(order.indexOf(glassStyleMode) + 1) % order.length] ?? 'liquid';
                        void Haptics.selectionAsync();
                        void setGlassStyleMode(next);
                      }}
                      style={[styles.tunerBtn, { borderColor: railColor }]}
                    >
                      <Text style={[styles.tunerKey, { color: mutedText }]}>MODE</Text>
                      <Text style={[styles.tunerVal, { color: '#3291FF' }]}>
                        {GLASS_STYLE_LABELS[glassStyleMode]}
                      </Text>
                    </Pressable>
                  </View>

                  {/* Row 2: Prev / Next Component Stepper */}
                  <View style={styles.stepperRow}>
                    <Pressable
                      onPress={() => jumpTo(activeIdx - 1)}
                      style={[styles.stepBtn, { borderColor: railColor }]}
                    >
                      <Text style={{ fontSize: 13.5, fontWeight: '700', color: primaryText }}>
                        ‹ Prev
                      </Text>
                    </Pressable>

                    <GlassSwap textStyle={{ fontSize: 13, fontWeight: '600', color: mutedText }}>
                      {activeDemo.name}
                    </GlassSwap>

                    <Pressable
                      onPress={() => jumpTo(activeIdx + 1)}
                      style={[styles.stepBtn, { borderColor: railColor }]}
                    >
                      <Text style={{ fontSize: 13.5, fontWeight: '700', color: primaryText }}>
                        Next ›
                      </Text>
                    </Pressable>
                  </View>
                </View>
              </View>

              {/* =================================================================
                  LAYER 3 (SAME-WINDOW OVERLAYS): Portal Host + Toaster + Wave
                  Zero nested <Modal> windows -> 100% live AGSL refraction!
                 ================================================================= */}
              <GlassPortalHost />

              <GlassToaster
                groupId={GROUP_ID}
                isDark={isDark}
                topOffset={insets.top + 60}
              />

              <LiquidGlassWaveOverlay
                groupId={GROUP_ID}
                isDark={isDark}
                palette={wavePalette}
                waveType={waveTrigger.type}
                triggerId={waveTrigger.id}
                gatherTriggerId={gatherTriggerId}
                auroraEnabled={auroraEnabled}
                cornerRadius={26}
                style={StyleSheet.absoluteFill}
              />

              <GlassDialog
                visible={dialogOpen}
                onClose={() => setDialogOpen(false)}
                title="Rename Board"
                description="Everyone on the team will see the new name. Look at the live refracted backdrop behind this glass."
                groupId={GROUP_ID}
                isDark={isDark}
                actions={[
                  { label: 'Cancel', variant: 'default' },
                  { label: 'Save', variant: 'primary', onPress: () => toast.success('Board Renamed') },
                ]}
              />

              <GlassDialog
                visible={alertOpen}
                onClose={() => setAlertOpen(false)}
                alert
                title="Empty the trash?"
                description="Three conversations will be deleted permanently. You cannot undo this."
                groupId={GROUP_ID}
                isDark={isDark}
                actions={[
                  { label: 'Cancel', variant: 'default' },
                  { label: 'Empty Trash', variant: 'destructive', onPress: () => toast.error('Trash Emptied') },
                ]}
              />
            </View>
          </GlassPortalProvider>
        </GlassSurfaceProvider>
      </GestureHandlerRootView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    position: 'relative',
  },
  foreground: {
    flex: 1,
    zIndex: 10,
  },
  orb: {
    position: 'absolute',
  },
  railVert: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: StyleSheet.hairlineWidth,
    zIndex: 5,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 22,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 10,
    position: 'relative',
  },
  brandTitle: {
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: -0.35,
  },
  brandMeta: {
    fontSize: 11.5,
    marginTop: 1,
    fontWeight: '600',
  },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  donePill: {
    backgroundColor: '#3291FF',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
  },
  doneText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  reticle: {
    position: 'absolute',
    width: 7,
    height: 7,
    borderWidth: StyleSheet.hairlineWidth * 1.4,
    zIndex: 15,
  },
  stripWrap: {
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  navChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
  },
  demoHeader: {
    alignItems: 'center',
    paddingHorizontal: 28,
    paddingTop: 18,
  },
  demoNum: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  demoName: {
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: -0.7,
    marginTop: 3,
  },
  demoTagline: {
    fontSize: 13.5,
    lineHeight: 19,
    textAlign: 'center',
    marginTop: 5,
    maxWidth: 310,
  },
  stageArea: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 22,
  },
  stageCenter: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  cardGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 10,
    width: '100%',
  },
  miniChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  popChoice: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
  },
  bottomBar: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 10,
    paddingHorizontal: 22,
    gap: 10,
    position: 'relative',
  },
  tunerRow: {
    flexDirection: 'row',
    gap: 8,
  },
  tunerBtn: {
    flex: 1,
    borderWidth: StyleSheet.hairlineWidth * 1.4,
    borderRadius: 14,
    paddingVertical: 7,
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  tunerKey: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  tunerVal: {
    fontSize: 12.5,
    fontWeight: '700',
    marginTop: 1,
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  stepBtn: {
    borderWidth: StyleSheet.hairlineWidth * 1.4,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 7,
  },
});

export default LiquidGlassLabModal;
