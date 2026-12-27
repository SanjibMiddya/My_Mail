import React from 'react';
import {
  useWindowDimensions,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  FadeIn,
  FadeOut,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SF_FONT, type MailThemeTokens } from '../theme/tokens';
import type { ComposeDraft, MailAccount } from '../types/mail';
import { LiquidGlassBackdrop } from '../../modules/liquid-glass';
import { AppleGlassCapsule, AppleGlassCircleButton } from './AppleMailGlass';
import { ProgressiveEdgeScrim } from './ProgressiveEdgeScrim';
import { SfMailIcon } from './SfMailIcons';


interface Props {
  visible: boolean;
  drafts: ComposeDraft[];
  accounts: MailAccount[];
  inboxTitle: string;
  latestPreviewSender?: string;
  latestPreviewSubject?: string;
  theme: MailThemeTokens;
  onSelectDraft: (draftId: string) => void;
  onDiscardDraft: (draftId: string) => void;
  onComposeNew?: () => void;
  onCloseToInbox: () => void;
}

const SwipeableDraftCard: React.FC<{
  draft: ComposeDraft;
  idx: number;
  cardSurface: string;
  cardBorder: string;
  closeBg: string;
  sig: string;
  theme: MailThemeTokens;
  onSelect: () => void;
  onDiscard: () => void;
}> = ({
  draft,
  idx,
  cardSurface,
  cardBorder,
  closeBg,
  sig,
  theme,
  onSelect,
  onDiscard,
}) => {
  const { width: screenW } = useWindowDimensions();
  const tx = useSharedValue(0);

  const fireDiscard = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    onDiscard();
  };

  const pan = Gesture.Pan()
    .activeOffsetX([-18, 18])
    .failOffsetY([-10, 10])
    .onUpdate((e) => {
      tx.value = e.translationX;
    })
    .onEnd((e) => {
      if (Math.abs(tx.value) > screenW * 0.34 || Math.abs(e.velocityX) > 750) {
        const dir = tx.value >= 0 ? 1 : -1;
        tx.value = withTiming(dir * screenW * 1.15, { duration: 190 }, (finished) => {
          if (finished) runOnJS(fireDiscard)();
        });
      } else {
        tx.value = withSpring(0, { damping: 22, stiffness: 360, mass: 0.7 });
      }
    });

  const animStyle = useAnimatedStyle(() => ({
    transform: [
      { perspective: 1050 },
      { rotateX: '-4deg' },
      { translateX: tx.value },
    ],
    opacity: Math.max(0.25, 1 - Math.abs(tx.value) / (screenW * 0.85)),
  }));

  const titleText = draft.subject.trim() || 'New Message';

  return (
    <GestureDetector gesture={pan}>
      <Animated.View
        style={[
          styles.deckCard,
          styles.draftCard,
          {
            backgroundColor: cardSurface,
            borderColor: cardBorder,
            marginTop: idx === 0 ? -24 : -42,
            zIndex: 10 + idx,
          },
          animStyle,
        ]}
      >
        <Pressable onPress={onSelect} style={{ flex: 1 }}>
          <View style={styles.draftCardHeader}>
            <Pressable
              onPress={(e) => {
                e.stopPropagation();
                fireDiscard();
              }}
              hitSlop={10}
              style={[styles.miniCircle, { backgroundColor: closeBg }]}
            >
              <SfMailIcon name="close" size={17} color={theme.textPrimary} />
            </Pressable>

            <Text
              numberOfLines={1}
              style={[
                styles.draftCardTitle,
                { color: theme.textPrimary, fontFamily: SF_FONT.semibold },
              ]}
            >
              {titleText}
            </Text>

            <View style={{ width: 32 }} />
          </View>

          <View style={[styles.draftFieldLine, { borderBottomColor: theme.separator }]}>
            <Text numberOfLines={1} style={[styles.draftFieldText, { color: theme.textSecondary }]}>
              To: {draft.to.join(', ')}
            </Text>
          </View>

          <View style={[styles.draftFieldLine, { borderBottomColor: theme.separator }]}>
            <Text numberOfLines={1} style={[styles.draftFieldText, { color: theme.textSecondary }]}>
              Subject: {draft.subject}
            </Text>
          </View>

          <Text
            numberOfLines={3}
            style={[
              styles.draftBodyPreview,
              { color: theme.textPrimary, fontFamily: SF_FONT.regular },
            ]}
          >
            {draft.bodyText.trim() || sig}
          </Text>
        </Pressable>
      </Animated.View>
    </GestureDetector>
  );
};

const DraftCardDeckModalInner: React.FC<Props> = ({
  visible,
  drafts,
  accounts,
  inboxTitle,
  latestPreviewSender,
  latestPreviewSubject,
  theme,
  onSelectDraft,
  onDiscardDraft,
  onComposeNew,
  onCloseToInbox,
}) => {
  const insets = useSafeAreaInsets();
  const isDark = theme.mode === 'dark';

  const cardSurface = isDark ? '#1C1C1E' : '#FFFFFF';
  const cardBorder = isDark ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.08)';
  const closeBg = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(118,118,128,0.14)';

  return (
    <Modal
      visible={visible}
      transparent
      statusBarTranslucent
      animationType="none"
      onRequestClose={onCloseToInbox}
    >
      <Animated.View entering={FadeIn.duration(190)} exiting={FadeOut.duration(150)} style={styles.deckRoot}>
        <LiquidGlassBackdrop
          groupId="mail_draft_deck"
          style={styles.deckRoot}
        >
        <ScrollView
          overScrollMode="never"
          contentContainerStyle={[
            styles.deckScroll,
            { paddingTop: insets.top + 14, paddingBottom: insets.bottom + 94 },
          ]}
          showsVerticalScrollIndicator={false}
        >
          {/* Card 0: Miniature 3D Receded Inbox Card */}
          <Pressable
            onPress={() => {
              void Haptics.selectionAsync();
              onCloseToInbox();
            }}
            style={[
              styles.deckCard,
              styles.inboxDeckCard,
              { backgroundColor: cardSurface, borderColor: cardBorder },
            ]}
          >
            <View style={styles.miniTopRow}>
              <View style={[styles.miniCircle, { backgroundColor: closeBg }]}>
                <SfMailIcon name="chevron-back" size={16} color={theme.textPrimary} />
              </View>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                <View style={[styles.miniPill, { backgroundColor: closeBg }]}>
                  <Text style={[styles.miniPillText, { color: theme.textPrimary }]}>Select</Text>
                </View>
                <View style={[styles.miniCircle, { backgroundColor: closeBg }]}>
                  <SfMailIcon name="ellipsis-horizontal" size={15} color={theme.textPrimary} />
                </View>
              </View>
            </View>

            <Text
              style={[
                styles.miniInboxTitle,
                { color: theme.textPrimary, fontFamily: SF_FONT.displayBold },
              ]}
            >
              {inboxTitle}
            </Text>

            <View style={styles.miniCatsRow}>
              <View style={[styles.miniCatActive, { backgroundColor: theme.accentBlue }]}>
                <SfMailIcon name="person" size={11} color="#FFFFFF" />
                <Text style={styles.miniCatText}>Primary</Text>
              </View>
              <View style={[styles.miniCatIcon, { backgroundColor: closeBg }]}>
                <SfMailIcon name="cart" size={11} color={theme.textSecondary} />
              </View>
              <View style={[styles.miniCatIcon, { backgroundColor: closeBg }]}>
                <SfMailIcon name="chatbubble-ellipses" size={11} color={theme.textSecondary} />
              </View>
              <View style={[styles.miniCatIcon, { backgroundColor: closeBg }]}>
                <SfMailIcon name="megaphone" size={11} color={theme.textSecondary} />
              </View>
            </View>

            {latestPreviewSender ? (
              <View style={[styles.miniMailPreview, { borderTopColor: theme.separator }]}>
                <Text numberOfLines={1} style={[styles.miniSender, { color: theme.textPrimary }]}>
                  {latestPreviewSender}
                </Text>
                <Text numberOfLines={1} style={[styles.miniSubj, { color: theme.textSecondary }]}>
                  {latestPreviewSubject || ''}
                </Text>
              </View>
            ) : null}
          </Pressable>

          {/* Swipeable Stacked 3D Perspective Draft Cards (Swipe sideways to discard!) */}
          {drafts.map((draft, idx) => {
            const acc = accounts.find((a) => a.id === draft.accountId);
            const sig = acc?.signatureHtml?.replace(/<[^>]+>/g, '').trim() || 'Sent from My Mail';
            return (
              <SwipeableDraftCard
                key={draft.id}
                draft={draft}
                idx={idx}
                cardSurface={cardSurface}
                cardBorder={cardBorder}
                closeBg={closeBg}
                sig={sig}
                theme={theme}
                onSelect={() => {
                  void Haptics.selectionAsync();
                  onSelectDraft(draft.id);
                }}
                onDiscard={() => onDiscardDraft(draft.id)}
              />
            );
          })}

          {drafts.length > 0 && (
            <Text style={styles.swipeHint}>Swipe a draft left or right to delete</Text>
          )}
        </ScrollView>
        </LiquidGlassBackdrop>

        <ProgressiveEdgeScrim theme={theme} edge="top" height={insets.top + 36} surfaceColor="#000000" groupId="mail_draft_deck" />
        <ProgressiveEdgeScrim theme={theme} edge="bottom" height={insets.bottom + 84} surfaceColor="#000000" groupId="mail_draft_deck" />

        {/* Floating 3D Liquid Glass Bottom Bar (Done + New Message) */}
        <View
          pointerEvents="box-none"
          style={[styles.deckBottomBar, { paddingBottom: Math.max(insets.bottom + 12, 20) }]}
        >
          <AppleGlassCapsule
            theme={theme}
            groupId="mail_draft_deck"
            borderRadius={22}
            interactive
            onPress={onCloseToInbox}
            style={{ height: 44, paddingHorizontal: 22 }}
            contentStyle={{ alignItems: 'center', justifyContent: 'center' }}
          >
            <Text style={{ color: '#FFFFFF', fontSize: 15.5, fontWeight: '600', fontFamily: SF_FONT.semibold }}>
              Done
            </Text>
          </AppleGlassCapsule>

          {onComposeNew && (
            <AppleGlassCircleButton
              theme={theme}
              groupId="mail_draft_deck"
              size={44}
              active
              onPress={() => {
                onCloseToInbox();
                onComposeNew();
              }}
            >
              <SfMailIcon name="compose" size={20} color="#FFFFFF" />
            </AppleGlassCircleButton>
          )}
        </View>
      </Animated.View>
    </Modal>
  );
};

export const DraftCardDeckModal = React.memo(DraftCardDeckModalInner);

const styles = StyleSheet.create({
  deckRoot: {
    flex: 1,
    backgroundColor: '#000000',
  },
  deckScroll: {
    paddingHorizontal: 14,
  },
  deckCard: {
    borderRadius: 28,
    borderWidth: 0.75,
    padding: 16,
    boxShadow: '0px -10px 28px -4px rgba(0, 0, 0, 0.56)',
    transform: [{ perspective: 1050 }, { rotateX: '-4deg' }],
  },
  inboxDeckCard: {
    minHeight: 206,
  },
  miniTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  miniCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniPill: {
    height: 32,
    paddingHorizontal: 12,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniPillText: { fontSize: 13, fontWeight: '600', includeFontPadding: false },
  miniInboxTitle: { fontSize: 26, fontWeight: '700', letterSpacing: -0.4, marginBottom: 10 },
  miniCatsRow: { flexDirection: 'row', gap: 6, marginBottom: 12 },
  miniCatActive: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    height: 26,
    borderRadius: 13,
  },
  miniCatText: { color: '#FFFFFF', fontSize: 11.5, fontWeight: '600', includeFontPadding: false },
  miniCatIcon: {
    width: 36,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniMailPreview: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 8,
    gap: 2,
  },
  miniSender: { fontSize: 13.5, fontWeight: '700' },
  miniSubj: { fontSize: 12.5 },
  draftCard: {
    minHeight: 228,
  },
  draftCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  draftCardTitle: {
    flex: 1,
    fontSize: 16,
    fontWeight: '600',
    textAlign: 'center',
    marginHorizontal: 8,
  },
  draftFieldLine: {
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  draftFieldText: { fontSize: 13.5 },
  draftBodyPreview: {
    marginTop: 12,
    fontSize: 14,
    lineHeight: 20,
  },
  swipeHint: {
    marginTop: 18,
    textAlign: 'center',
    fontSize: 12.5,
    color: 'rgba(235,235,245,0.48)',
  },
  deckBottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
});



