import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import type { MailThemeTokens } from '../../theme/tokens';
import { GlassAccordion, GlassAccordionItem } from './GlassAccordion';
import {
  GlassButtonGroup,
  GlassButtonGroupItem,
  GlassButtonGroupSeparator,
} from './GlassButtonGroup';
import { GlassCard } from './GlassCard';
import { GlassCarousel } from './GlassCarousel';
import { GlassDateReel, type GlassDateReelValue } from './GlassDateReel';
import { GlassInput } from './GlassInput';
import { GlassSearch, type GlassSearchLayer } from './GlassSearch';
import { GlassTabBar, type GlassTabBarItem } from './GlassTabBar';
import { GlassTabs } from './GlassTabs';

export interface Phase3NavigationLabProps {
  theme: MailThemeTokens;
  groupId?: string;
}

const DEMO_SEARCH_LAYERS: readonly GlassSearchLayer[] = [
  {
    value: 'mail',
    label: 'Mail',
    badgeText: 'M',
    items: [
      { value: 'invoice', label: 'Loan Sanction Receipt', subtitle: 'Shriram Green Finance · Today' },
      { value: 'flight', label: 'Howrah to Jammu Itinerary', subtitle: 'IRCTC · Apr 30' },
    ],
  },
  {
    value: 'people',
    label: 'People',
    badgeText: 'P',
    items: [
      { value: 'priti', label: 'Priti Paul', subtitle: 'Sector V · Digital Specialist' },
      { value: 'branch', label: 'Howrah Branch Ops', subtitle: 'Green Finance Team' },
    ],
  },
  {
    value: 'files',
    label: 'Files',
    badgeText: 'F',
    items: [
      { value: 'emi', label: 'EV_EMI_Calculator.xlsx', subtitle: 'Google Sheets · 24 KB' },
      { value: 'policy', label: 'SGIC_Insurance_Schedule.pdf', subtitle: 'PDF · 412 KB' },
    ],
  },
];

export const Phase3NavigationLab: React.FC<Phase3NavigationLabProps> = ({
  theme,
  groupId = 'mail_settings',
}) => {
  const isDark = theme.mode === 'dark';
  const [emailText, setEmailText] = useState('sanjib@mymail.app');
  const [invalidEmail, setInvalidEmail] = useState(false);
  const [rangeTab, setRangeTab] = useState<'day' | 'week' | 'month'>('week');
  const [bottomTab, setBottomTab] = useState<'inbox' | 'vip' | 'search' | 'drafts'>('inbox');
  const [activeAction, setActiveAction] = useState<'archive' | 'flag' | 'reply'>('reply');
  const [scheduleVal, setScheduleVal] = useState<GlassDateReelValue>({
    month: 11,
    day: 29,
    year: 2026,
    hour: 9,
    minute: 30,
    ampm: 'AM',
  });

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

  const carouselSlides = useMemo(
    () => [
      {
        key: 's1',
        render: () => (
          <GlassCard
            surface="hybrid"
            groupId={groupId}
            isDark={isDark}
            borderRadius={20}
            style={{ flex: 1 }}
            contentStyle={{ padding: 14, flex: 1, justifyContent: 'space-between' }}
          >
            <Text style={[styles.slideTag, { color: '#3291FF' }]}>AI SUMMARY</Text>
            <Text style={[styles.slideTitle, { color: theme.textPrimary }]}>
              3 Priority Emails Need Reply
            </Text>
            <Text style={[styles.slideSub, { color: theme.textSecondary }]}>
              Swipe or tap play to cycle through glass cards.
            </Text>
          </GlassCard>
        ),
      },
      {
        key: 's2',
        render: () => (
          <GlassCard
            surface="frosted"
            groupId={groupId}
            isDark={isDark}
            borderRadius={20}
            style={{ flex: 1 }}
            contentStyle={{ padding: 14, flex: 1, justifyContent: 'space-between' }}
          >
            <Text style={[styles.slideTag, { color: '#10B981' }]}>OPTICAL LENS</Text>
            <Text style={[styles.slideTitle, { color: theme.textPrimary }]}>
              120Hz Physics TabBar
            </Text>
            <Text style={[styles.slideSub, { color: theme.textSecondary }]}>
              Hold & drag across tabs to bend the glass lens.
            </Text>
          </GlassCard>
        ),
      },
      {
        key: 's3',
        render: () => (
          <GlassCard
            surface="liquid"
            groupId={groupId}
            isDark={isDark}
            borderRadius={20}
            style={{ flex: 1 }}
            contentStyle={{ padding: 14, flex: 1, justifyContent: 'space-between' }}
          >
            <Text style={[styles.slideTag, { color: '#F59E0B' }]}>SCHEDULE SEND</Text>
            <Text style={[styles.slideTitle, { color: theme.textPrimary }]}>
              3D Glass Date Reel
            </Text>
            <Text style={[styles.slideSub, { color: theme.textSecondary }]}>
              Scroll month, day & time wheels smoothly.
            </Text>
          </GlassCard>
        ),
      },
    ],
    [groupId, isDark, theme.textPrimary, theme.textSecondary]
  );

  return (
    <View style={styles.root}>
      <Text style={[styles.sectionTitle, { color: theme.textSecondary }]}>
        NAVIGATION, SEARCH & INPUTS LAB (PHASE 3)
      </Text>

      <GlassCard
        surface="hybrid"
        groupId={groupId}
        isDark={isDark}
        borderRadius={24}
        contentStyle={styles.cardPad}
      >
        {/* 1. GlassInput with pinching clear droplet & invalid shake */}
        <Text style={[styles.miniLabel, { color: theme.textSecondary }]}>
          GLASS INPUT (PINCH CLEAR DROPLET)
        </Text>
        <GlassInput
          value={emailText}
          onValueChange={(v) => {
            setEmailText(v);
            setInvalidEmail(v.length > 0 && !v.includes('@'));
          }}
          placeholder="Recipient email…"
          invalid={invalidEmail}
          errorMessage="Enter a valid email address"
          groupId={groupId}
          isDark={isDark}
        />

        {/* 2. GlassSearch with budding layer droplets */}
        <Text style={[styles.miniLabel, { color: theme.textSecondary, marginTop: 16 }]}>
          GLASS SEARCH (BUDDING LAYER DROPLETS)
        </Text>
        <GlassSearch
          layers={DEMO_SEARCH_LAYERS}
          groupId={groupId}
          isDark={isDark}
        />

        {/* 3. GlassTabs */}
        <Text style={[styles.miniLabel, { color: theme.textSecondary, marginTop: 16 }]}>
          GLASS TABS & COHESIVE BUTTON GROUP
        </Text>
        <View style={styles.inlineWrap}>
          <GlassTabs
            value={rangeTab}
            onValueChange={setRangeTab}
            options={[
              { value: 'day', label: 'Day' },
              { value: 'week', label: 'Week' },
              { value: 'month', label: 'Month' },
            ]}
            size="sm"
            groupId={groupId}
            isDark={isDark}
          />

          <GlassButtonGroup size="sm" groupId={groupId} isDark={isDark}>
            <GlassButtonGroupItem
              active={activeAction === 'reply'}
              onPress={() => setActiveAction('reply')}
            >
              Reply
            </GlassButtonGroupItem>
            <GlassButtonGroupSeparator />
            <GlassButtonGroupItem
              active={activeAction === 'archive'}
              onPress={() => setActiveAction('archive')}
            >
              Archive
            </GlassButtonGroupItem>
            <GlassButtonGroupSeparator />
            <GlassButtonGroupItem
              active={activeAction === 'flag'}
              onPress={() => setActiveAction('flag')}
            >
              Flag
            </GlassButtonGroupItem>
          </GlassButtonGroup>
        </View>

        {/* 4. GlassTabBar with createTabBarMotion drag-scrub lens */}
        <Text style={[styles.miniLabel, { color: theme.textSecondary, marginTop: 16 }]}>
          GLASS TAB BAR (HOLD & DRAG LENS SCRUB)
        </Text>
        <GlassTabBar
          items={tabBarItems}
          value={bottomTab}
          onValueChange={setBottomTab}
          groupId={groupId}
          isDark={isDark}
        />

        {/* 5. GlassAccordion */}
        <Text style={[styles.miniLabel, { color: theme.textSecondary, marginTop: 16 }]}>
          GLASS ACCORDION (PARTING TILES)
        </Text>
        <GlassAccordion
          variant="tiles"
          defaultValue={['engine']}
          groupId={groupId}
          isDark={isDark}
        >
          <GlassAccordionItem value="engine" title="AGSL v6 Optical Surface" subtitle="120Hz Android 13+ GPU">
            <Text style={[styles.accText, { color: theme.textSecondary }]}>
              Supports Liquid, Frosted, Hybrid & Clear modes with directional rim lighting and caustic focus.
            </Text>
          </GlassAccordionItem>
          <GlassAccordionItem value="motion" title="Spring & Budding Physics" subtitle="Zero-DOM math port">
            <Text style={[styles.accText, { color: theme.textSecondary }]}>
              Exact tab bar lens inertia, rubber-band pull, and pinching clear/search droplets.
            </Text>
          </GlassAccordionItem>
        </GlassAccordion>

        {/* 6. GlassCarousel */}
        <Text style={[styles.miniLabel, { color: theme.textSecondary, marginTop: 16 }]}>
          GLASS CAROUSEL (PLAY DROPLET & PROGRESS DOTS)
        </Text>
        <GlassCarousel slides={carouselSlides} groupId={groupId} isDark={isDark} />

        {/* 7. GlassDateReel */}
        <Text style={[styles.miniLabel, { color: theme.textSecondary, marginTop: 16 }]}>
          GLASS DATE REEL (SCHEDULE SEND PICKER)
        </Text>
        <GlassDateReel
          value={scheduleVal}
          onChange={setScheduleVal}
          mode="datetime"
          groupId={groupId}
          isDark={isDark}
        />
      </GlassCard>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    marginTop: 18,
    marginBottom: 14,
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.45,
    marginLeft: 14,
    marginBottom: 8,
  },
  cardPad: {
    padding: 15,
  },
  miniLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.4,
    marginBottom: 8,
    marginLeft: 2,
  },
  inlineWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 10,
  },
  accText: {
    fontSize: 12.5,
    lineHeight: 18,
  },
  slideTag: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  slideTitle: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  slideSub: {
    fontSize: 12,
    lineHeight: 16,
  },
});

export default Phase3NavigationLab;
