import React, { type ComponentRef, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  useWindowDimensions,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SfMailIcon } from '../components/SfMailIcons';
import * as Crypto from 'expo-crypto';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import Svg, { Circle, Path } from 'react-native-svg';
import Animated, {
  FadeIn,
  FadeInDown,
  FadeOut,
  FadeOutDown,
  LinearTransition,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import { WebView } from 'react-native-webview';
import { isLiquidGlassNativeAvailable, LiquidGlassBackdrop, LiquidGlassSurface } from '../../modules/liquid-glass';
import { getMenuGlassOptics, useGlassStyleMode } from '../theme/glassPreset';
import { GlassBadge, GlassDateReel, GlassDialog, toast, type GlassDateReelValue } from '../components/liquid-glass';

const HAS_NATIVE_COMPOSE_GLASS = isLiquidGlassNativeAvailable();
const NativeComposeGlass = LiquidGlassSurface as unknown as React.ComponentType<Record<string, unknown>>;
import { AppleGlassCapsule, AppleGlassCircleButton } from '../components/AppleMailGlass';
import { ProgressiveEdgeScrim } from '../components/ProgressiveEdgeScrim';
import { AttachmentViewerModal } from '../components/AttachmentViewerModal';
import { IosCardSheet } from '../components/IosCardSheet';
import { IosGlassPopover } from '../components/IosGlassPopover';
import {
  MailAttachmentPickerSheet,
  type PickerInitialTab,
} from '../components/MailAttachmentPickerSheet';
import { normalizeSignatureToHtml } from '../components/RichSignatureEditor';
import { sanitizeEmailHtml } from '../utils/htmlSanitizer';
import { SenderAvatar } from '../components/SenderAvatar';
import {
  lookupSyncedContact,
  searchAllDeviceContactsForLinking,
  searchSyncedDeviceContacts,
  syncDeviceContactsCache,
} from '../services/contactAvatarService';
import { getRecentRecipients } from '../db/phase3Db';
import { runAiWritingTool, type WritingToolMode } from '../services/aiSummaryService';
import { SF_FONT, type MailThemeTokens } from '../theme/tokens';
import { getAccountMailboxTitle } from '../utils/accountDisplay';
import { formatSenderDisplayName } from '../utils/mailTextFormat';
import type {
  ComposeAttachment,
  ImageResizePreset,
  MailAttachment,
  ComposeDraft,
  EmailParticipant,
  MailAccount,
  MailPriorityLevel,
  MailSensitivityLevel,
} from '../types/mail';
import { formatBytes, resizeImageForAttachment } from '../utils/fsBridge';

interface Props {
  visible: boolean;
  parentRecession?: SharedValue<number>;
  draft: ComposeDraft | null;
  accounts: MailAccount[];
  theme: MailThemeTokens;
  onChangeDraft: (updated: ComposeDraft) => void;
  onMinimize: () => void;
  onDiscard: (draftId: string) => void;
  onSaveDraftAndClose: (draft: ComposeDraft) => void;
  onSend: (draft: ComposeDraft, scheduledAt: number | null) => void;
}

type ActiveRecipientField = 'to' | 'cc' | 'bcc' | null;
type TextAlignMode = 'left' | 'center' | 'right';

const FONT_CHOICES = [
  { id: 'default', label: 'Default Font', css: '-apple-system, BlinkMacSystemFont, sans-serif', rnFont: undefined },
  { id: 'sf', label: 'San Francisco', css: '-apple-system, "SF Pro Text", sans-serif', rnFont: SF_FONT.regular },
  { id: 'sans', label: 'Helvetica Neue', css: '"Helvetica Neue", Arial, sans-serif', rnFont: 'sans-serif' },
  { id: 'serif', label: 'Georgia', css: 'Georgia, serif', rnFont: 'serif' },
  { id: 'times', label: 'Times New Roman', css: '"Times New Roman", Times, serif', rnFont: 'serif' },
  { id: 'mono', label: 'Courier New', css: '"Courier New", monospace', rnFont: 'monospace' },
] as const;

const EMAIL_VALID_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const IosColorWheelIcon: React.FC<{ activeColor: string | null; size?: number }> = ({
  activeColor,
  size = 34,
}) => (
  <Svg width={size} height={size} viewBox="0 0 36 36">
    <Path d="M18 2 A16 16 0 0 1 31.86 10 L25.8 13.5 A9 9 0 0 0 18 9 Z" fill="#FF3B30" />
    <Path d="M31.86 10 A16 16 0 0 1 31.86 26 L25.8 22.5 A9 9 0 0 0 25.8 13.5 Z" fill="#FFCC00" />
    <Path d="M31.86 26 A16 16 0 0 1 18 34 L18 27 A9 9 0 0 0 25.8 22.5 Z" fill="#34C759" />
    <Path d="M18 34 A16 16 0 0 1 4.14 26 L10.2 22.5 A9 9 0 0 0 18 27 Z" fill="#0A84FF" />
    <Path d="M4.14 26 A16 16 0 0 1 4.14 10 L10.2 13.5 A9 9 0 0 0 10.2 22.5 Z" fill="#AF52DE" />
    <Path d="M4.14 10 A16 16 0 0 1 18 2 L18 9 A9 9 0 0 0 10.2 13.5 Z" fill="#FF2D55" />
    <Circle cx={18} cy={18} r={7.2} fill={activeColor ?? '#FFFFFF'} stroke="#FFFFFF" strokeWidth={1.6} />
  </Svg>
);

const IOS_COLOR_PALETTE: string[] = [
  '#FFFFFF', '#E5E5EA', '#C7C7CC', '#8E8E93', '#636366', '#48484A', '#2C2C2E', '#000000',
  '#FF3B30', '#FF6961', '#FF9500', '#FFCC00', '#34C759', '#00C7BE', '#007AFF', '#5856D6',
  '#AF52DE', '#FF2D55', '#A2845E', '#5AC8FA', '#30B0C7', '#32ADE6', '#0A84FF', '#BF5AF2',
  '#FFD60A', '#FF9F0A', '#FF453A', '#30D158', '#64D2FF', '#5E5CE6', '#FF375F', '#AC8E68',
];

function computeSchedulePreset(preset: '1h' | 'tonight' | 'tomorrow' | 'monday'): number {
  const now = new Date();
  if (preset === '1h') return now.getTime() + 60 * 60 * 1000;
  if (preset === 'tonight') {
    const d = new Date(now);
    d.setHours(21, 0, 0, 0);
    if (d.getTime() <= now.getTime()) d.setDate(d.getDate() + 1);
    return d.getTime();
  }
  if (preset === 'tomorrow') {
    const d = new Date(now);
    d.setDate(d.getDate() + 1);
    d.setHours(8, 0, 0, 0);
    return d.getTime();
  }
  const d = new Date(now);
  const daysToMon = (8 - d.getDay()) % 7 || 7;
  d.setDate(d.getDate() + daysToMon);
  d.setHours(8, 0, 0, 0);
  return d.getTime();
}

function formatScheduleChipLabel(ts: number): string {
  const d = new Date(ts);
  const now = new Date();
  const timeStr = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) return `Today, ${timeStr}`;
  const tom = new Date(now);
  tom.setDate(tom.getDate() + 1);
  const isTomorrow =
    d.getFullYear() === tom.getFullYear() &&
    d.getMonth() === tom.getMonth() &&
    d.getDate() === tom.getDate();
  if (isTomorrow) return `Tomorrow, ${timeStr}`;
  const dayStr = d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
  return `${dayStr}, ${timeStr}`;
}

function formatPriorityLabel(p?: MailPriorityLevel): string {
  if (p === 'high') return 'High';
  if (p === 'low') return 'Low';
  return 'Normal';
}

function formatSensitivityLabel(s?: MailSensitivityLevel): string {
  if (s === 'personal') return 'Personal';
  if (s === 'private') return 'Private';
  if (s === 'confidential') return 'Confidential';
  return 'Normal';
}

function buildComposeEditorHtml(params: {
  initialBodyHtml: string;
  initialBodyText: string;
  signatureHtml: string;
  quotedHtml: string;
  isDark: boolean;
}): string {
  const { initialBodyHtml, initialBodyText, signatureHtml, quotedHtml, isDark } = params;
  const bodySeed = initialBodyHtml.trim()
    ? initialBodyHtml
    : initialBodyText
      ? initialBodyText
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/\n/g, '<br/>')
      : '';

  const bg = isDark ? '#1C1C1E' : '#FFFFFF';
  const fg = isDark ? '#FFFFFF' : '#1C1C1E';
  const sigFg = isDark ? 'rgba(235,235,245,0.78)' : 'rgba(28,28,30,0.82)';
  const placeholderFg = isDark ? 'rgba(235,235,245,0.34)' : 'rgba(60,60,67,0.34)';
  const sep = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(60,60,67,0.14)';

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: cid: https:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none';" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
<style>
  * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
  html, body {
    margin: 0;
    padding: 0;
    background: ${bg};
    color: ${fg};
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    font-size: 16px;
    line-height: 1.5;
    min-height: 100%;
  }
  body {
    padding-bottom: 88px;
  }
  #compose-body {
    min-height: 62px;
    padding: 12px 16px 8px 16px;
    outline: none;
    word-wrap: break-word;
    overflow-wrap: break-word;
  }
  #compose-body:empty:before {
    content: "Write your message...";
    color: ${placeholderFg};
    pointer-events: none;
  }
  #compose-body blockquote {
    border-left: 3px solid #0A84FF;
    margin: 6px 0;
    padding-left: 10px;
    opacity: 0.85;
  }
  #sig-wrap {
    padding: 8px 16px 14px 16px;
    color: ${sigFg};
    font-size: 14px;
    line-height: 1.46;
    word-wrap: break-word;
  }
  #sig-wrap img {
    max-width: 230px;
    max-height: 78px;
    width: auto;
    height: auto;
    display: block;
    margin-top: 6px;
    border-radius: 8px;
    ${isDark ? 'background: rgba(255,255,255,0.94); padding: 4px 8px;' : ''}
  }
  #sig-wrap a { color: #0A84FF; }
  #quote-section {
    margin: 4px 16px 24px 16px;
    padding-top: 10px;
    border-top: 1px solid ${sep};
  }
  #quote-toggle {
    display: inline-block;
    padding: 3px 12px;
    border-radius: 999px;
    border: 1px solid ${sep};
    background: ${isDark ? 'rgba(255,255,255,0.08)' : 'rgba(118,118,128,0.12)'};
    color: ${fg};
    font-size: 12px;
    font-weight: 600;
    letter-spacing: 1px;
    margin-bottom: 8px;
  }
  #quote-content {
    font-size: 13.5px;
    line-height: 1.46;
    opacity: 0.82;
    word-wrap: break-word;
  }
  #quote-content img { max-width: 100%; height: auto; }
  .hidden { display: none !important; }
</style>
</head>
<body>
  <div id="compose-body" contenteditable="true" spellcheck="true"></div>
  <div id="sig-wrap"></div>
  <div id="quote-section" class="hidden">
    <button id="quote-toggle" type="button">••• Quoted Message</button>
    <div id="quote-content" class="hidden"></div>
  </div>
<script>
  (function() {
    var bodyEl = document.getElementById('compose-body');
    var sigEl = document.getElementById('sig-wrap');
    var quoteSec = document.getElementById('quote-section');
    var quoteBtn = document.getElementById('quote-toggle');
    var quoteContent = document.getElementById('quote-content');

    var savedRange = null;
    var suppressFocusUntil = 0;

    function sanitizeBrokenImages(container) {
      if (!container) return;
      var imgs = container.querySelectorAll('img');
      imgs.forEach(function(img) {
        var src = (img.getAttribute('src') || '').trim();
        if (!src || src.indexOf('cid:') === 0 || src.indexOf('webkit-fake-url:') === 0) {
          img.remove();
          return;
        }
        img.onerror = function() { img.remove(); };
        if (img.complete && img.naturalWidth === 0) {
          img.remove();
        }
      });
    }

    function saveSelection() {
      try {
        var sel = window.getSelection();
        if (sel && sel.rangeCount > 0) {
          var rng = sel.getRangeAt(0);
          if (bodyEl.contains(rng.commonAncestorContainer)) {
            savedRange = rng.cloneRange();
          }
        }
      } catch (e) {}
    }

    function restoreSelection() {
      if (!savedRange) return;
      try {
        var sel = window.getSelection();
        if (sel) {
          sel.removeAllRanges();
          sel.addRange(savedRange);
        }
      } catch (e) {}
    }

    bodyEl.innerHTML = ${JSON.stringify(sanitizeEmailHtml(bodySeed))};
    var initSig = ${JSON.stringify(sanitizeEmailHtml(normalizeSignatureToHtml(signatureHtml)))};
    sigEl.innerHTML = initSig;
    sanitizeBrokenImages(sigEl);
    if (!initSig) sigEl.classList.add('hidden');

    var initQuote = ${JSON.stringify(sanitizeEmailHtml(quotedHtml || ''))};
    if (initQuote) {
      quoteSec.classList.remove('hidden');
      quoteContent.innerHTML = initQuote;
    }

    quoteBtn.onclick = function() {
      quoteContent.classList.toggle('hidden');
    };

    function emitState() {
      if (!window.ReactNativeWebView) return;
      var fmt = {
        bold: false,
        italic: false,
        underline: false,
        strike: false
      };
      try {
        fmt.bold = document.queryCommandState('bold');
        fmt.italic = document.queryCommandState('italic');
        fmt.underline = document.queryCommandState('underline');
        fmt.strike = document.queryCommandState('strikeThrough');
      } catch (e) {}
      window.ReactNativeWebView.postMessage(JSON.stringify({
        type: 'bodyChange',
        bodyHtml: bodyEl.innerHTML,
        bodyText: bodyEl.innerText || '',
        fmt: fmt
      }));
    }

    var emitTimer = null;
    function scheduleEmitState() {
      if (emitTimer) clearTimeout(emitTimer);
      emitTimer = setTimeout(function() { emitTimer = null; emitState(); }, 140);
    }
    document.addEventListener('selectionchange', saveSelection);
    bodyEl.addEventListener('input', function() { saveSelection(); scheduleEmitState(); });
    bodyEl.addEventListener('keyup', function() { saveSelection(); scheduleEmitState(); });
    bodyEl.addEventListener('blur', function() { if (emitTimer) { clearTimeout(emitTimer); emitTimer = null; } emitState(); });
    bodyEl.addEventListener('mouseup', function() { saveSelection(); emitState(); });
    bodyEl.addEventListener('touchend', function() { setTimeout(saveSelection, 20); });
    bodyEl.addEventListener('focus', function() {
      if (Date.now() < suppressFocusUntil) return;
      if (window.ReactNativeWebView) {
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'bodyFocus' }));
      }
      emitState();
    });

    window.__composeExec = function(cmd, val) {
      suppressFocusUntil = Date.now() + 450;
      bodyEl.focus();
      restoreSelection();
      try {
        if (cmd === 'fontSizePx') {
          var sel = window.getSelection();
          if (sel && sel.rangeCount > 0 && !sel.isCollapsed) {
            document.execCommand('fontSize', false, '4');
            var fonts = bodyEl.querySelectorAll('font[size="4"]');
            fonts.forEach(function(f) {
              var span = document.createElement('span');
              span.style.fontSize = val + 'px';
              span.innerHTML = f.innerHTML;
              f.parentNode.replaceChild(span, f);
            });
          } else {
            bodyEl.style.fontSize = val + 'px';
          }
        } else if (cmd === 'fontFamilyCss') {
          var selF = window.getSelection();
          if (selF && selF.rangeCount > 0 && !selF.isCollapsed) {
            document.execCommand('fontName', false, val);
          } else {
            bodyEl.style.fontFamily = val;
          }
        } else {
          document.execCommand(cmd, false, val === undefined ? null : val);
        }
        saveSelection();
      } catch (e) {}
      setTimeout(emitState, 40);
    };

    window.__composeSetSignature = function(sigHtml) {
      sigEl.innerHTML = sigHtml || '';
      sanitizeBrokenImages(sigEl);
      if (sigHtml) sigEl.classList.remove('hidden');
      else sigEl.classList.add('hidden');
    };

    window.__composeSetBodyHtml = function(nextHtml) {
      bodyEl.innerHTML = nextHtml || '';
      emitState();
    };
  })();
</script>
</body>
</html>`;
}

export const ComposeSheetModal: React.FC<Props> = ({
  visible,
  parentRecession,
  draft,
  accounts,
  theme,
  onChangeDraft,
  onMinimize,
  onDiscard,
  onSaveDraftAndClose,
  onSend,
}) => {
  const latestDraftRef = useRef(draft);
  latestDraftRef.current = draft;
  const [previewAttachment, setPreviewAttachment] = useState<ComposeAttachment | null>(null);
  const webRef = useRef<ComponentRef<typeof WebView> | null>(null);

  const _glassStyleMode = useGlassStyleMode(); void _glassStyleMode;
  const [toInput, setToInput] = useState('');
  const [ccInput, setCcInput] = useState('');
  const [bccInput, setBccInput] = useState('');
  const [showCcBcc, setShowCcBcc] = useState(false);
  const [activeField, setActiveField] = useState<ActiveRecipientField>(null);
  const [suggestions, setSuggestions] = useState<EmailParticipant[]>([]);
  const [contactsReadyTick, setContactsReadyTick] = useState(0);
  const [showFromPicker, setShowFromPicker] = useState(false);
  const [showFormatBar, setShowFormatBar] = useState(false);
  const [showWritingTools, setShowWritingTools] = useState(false);
  const [writingBusyMode, setWritingBusyMode] = useState<WritingToolMode | null>(null);
  const [writingPrompt, setWritingPrompt] = useState('');
  const [writingUndoSnapshot, setWritingUndoSnapshot] = useState<{ subject: string; bodyHtml: string; bodyText: string } | null>(null);
  const [showColorPalette, setShowColorPalette] = useState(false);
  const [showFontMenu, setShowFontMenu] = useState(false);
  const { height: winHeight } = useWindowDimensions();
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [composeKbHeight, setComposeKbHeight] = useState(0);
  const [composeLayoutH, setComposeLayoutH] = useState(0);
  const baselineComposeHRef = useRef(0);
  const [localSubject, setLocalSubject] = useState(draft?.subject ?? '');
  const localSubjectRef = useRef(draft?.subject ?? '');
  const subjectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [composeWebReady, setComposeWebReady] = useState(false);
  const [recipientNames, setRecipientNames] = useState<Record<string, string>>({});

  // Live formatting toolbar active indicators (per selection!)
  const [fmtBold, setFmtBold] = useState(false);
  const [fmtItalic, setFmtItalic] = useState(false);
  const [fmtUnderline, setFmtUnderline] = useState(false);
  const [fmtStrike, setFmtStrike] = useState(false);
  const [fmtFontIdx, setFmtFontIdx] = useState(0);
  const [fmtSize, setFmtSize] = useState(16);
  const [fmtColor, setFmtColor] = useState<string | null>(null);
  const [fmtAlign, setFmtAlign] = useState<TextAlignMode>('left');

  const [showSendLaterModal, setShowSendLaterModal] = useState(false);
  const [showCustomScheduleReel, setShowCustomScheduleReel] = useState(false);
  const [customScheduleReel, setCustomScheduleReel] = useState<GlassDateReelValue>(() => {
    const d = new Date(Date.now() + 2 * 60 * 60 * 1000);
    const h24 = d.getHours();
    const ampm: 'AM' | 'PM' = h24 >= 12 ? 'PM' : 'AM';
    const hour = h24 % 12 || 12;
    const minute = Math.floor(d.getMinutes() / 5) * 5;
    return { month: d.getMonth(), day: d.getDate(), year: d.getFullYear(), hour, minute, ampm };
  });
  const [showMessageOptionsMenu, setShowMessageOptionsMenu] = useState(false);
  const [showPriorityMenu, setShowPriorityMenu] = useState(false);
  const [showSensitivityMenu, setShowSensitivityMenu] = useState(false);
  const [scheduledAtMs, setScheduledAtMs] = useState<number | null>(null);
  const [showDraftClosePopover, setShowDraftClosePopover] = useState(false);
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const [preSendWarn, setPreSendWarn] = useState<{
    kind: 'missing_attachment' | 'empty_subject';
    draftToSend: ComposeDraft;
    scheduledAtMs: number | null;
  } | null>(null);
  const subjectInputRef = useRef<React.ComponentRef<typeof TextInput> | null>(null);
  const [missingRecipientAlert, setMissingRecipientAlert] = useState(false);
  const [composeNotice, setComposeNotice] = useState<{ title: string; subtitle: string } | null>(null);
  const [pickerSheetTab, setPickerSheetTab] = useState<PickerInitialTab | null>(null);
  const [editorPainted, setEditorPainted] = useState(false);

  const isDark = theme.mode === 'dark';

  const activeAccount = useMemo(
    () => accounts.find((a) => a.id === draft?.accountId) ?? accounts[0] ?? null,
    [accounts, draft?.accountId]
  );

  // Reset transient UI state whenever switching draft or closing
  useEffect(() => {
    if (!visible) {
      setShowFormatBar(false);
      setShowWritingTools(false);
      setWritingUndoSnapshot(null);
      setShowColorPalette(false);
      setShowFontMenu(false);
      setShowCcBcc(false);
      setShowFromPicker(false);
      setShowMessageOptionsMenu(false);
      setShowPriorityMenu(false);
      setShowSensitivityMenu(false);
      setScheduledAtMs(null);
      setPickerSheetTab(null);
      return;
    }
    setScheduledAtMs(null);
    const nextSubj = draft?.subject ?? '';
    setLocalSubject(nextSubj);
    localSubjectRef.current = nextSubj;
    setComposeWebReady(false);
    const webMountTimer = setTimeout(() => setComposeWebReady(true), 90);
    setEditorPainted(false);
    const paintFailsafe = setTimeout(() => setEditorPainted(true), 240);
    if (draft && (draft.cc.length > 0 || draft.bcc.length > 0)) {
      setShowCcBcc(true);
    }
    return () => {
      clearTimeout(paintFailsafe);
      clearTimeout(webMountTimer);
    };
  }, [visible, draft?.id]);

  // Live-update signature inside Compose WebView whenever account or saved signature changes!
  useEffect(() => {
    if (!visible || !activeAccount) return;
    const normSig = normalizeSignatureToHtml(activeAccount.signatureHtml || '');
    webRef.current?.injectJavaScript(
      `window.__composeSetSignature && window.__composeSetSignature(${JSON.stringify(normSig)}); true;`
    );
  }, [visible, activeAccount?.id, activeAccount?.signatureHtml]);

  useEffect(() => {
    const s1 = Keyboard.addListener('keyboardDidShow', (e) => {
      const kh = e.endCoordinates?.height ?? 0;
      setKeyboardVisible(true);
      setComposeKbHeight(kh);
    });
    const s2 = Keyboard.addListener('keyboardDidHide', () => {
      setKeyboardVisible(false);
      setComposeKbHeight(0);
    });
    return () => {
      s1.remove();
      s2.remove();
      if (subjectTimerRef.current) clearTimeout(subjectTimerRef.current);
    };
  }, []);

  const handleSubjectChange = (nextVal: string) => {
    setLocalSubject(nextVal);
    localSubjectRef.current = nextVal;
    if (subjectTimerRef.current) clearTimeout(subjectTimerRef.current);
    subjectTimerRef.current = setTimeout(() => {
      subjectTimerRef.current = null;
      if (draft) {
        onChangeDraft({ ...draft, subject: localSubjectRef.current, updatedAt: Date.now() });
      }
    }, 300);
  };

  const flushLocalSubjectNow = (): ComposeDraft | null => {
    if (!draft) return null;
    if (subjectTimerRef.current) {
      clearTimeout(subjectTimerRef.current);
      subjectTimerRef.current = null;
    }
    if (localSubjectRef.current !== draft.subject) {
      const synced = { ...draft, subject: localSubjectRef.current, updatedAt: Date.now() };
      onChangeDraft(synced);
      return synced;
    }
    return draft;
  };

  // Sync device contacts (names + emails + contact photos) cleanly via shared cache
  useEffect(() => {
    if (!visible) return;
    let active = true;
    void syncDeviceContactsCache().then(() => {
      if (active) setContactsReadyTick((t) => t + 1);
    });
    return () => {
      active = false;
    };
  }, [visible]);

  const currentSearchTerm =
    activeField === 'to'
      ? toInput
      : activeField === 'cc'
        ? ccInput
        : activeField === 'bcc'
          ? bccInput
          : '';

  useEffect(() => {
    if (!visible || !activeField || currentSearchTerm.trim().length < 1) {
      setSuggestions([]);
      return;
    }
    let active = true;
    const term = currentSearchTerm.trim().toLowerCase();

    const search = async () => {
      const fromContacts = searchSyncedDeviceContacts(term, 12);
      const [fromAllDevice, recents] = await Promise.all([
        fromContacts.length < 4
          ? searchAllDeviceContactsForLinking(term, 10).catch(() => [])
          : Promise.resolve([]),
        getRecentRecipients(term, 14).catch(() => []),
      ]);

      const seen = new Set<string>();
      const merged: EmailParticipant[] = [];
      const pushCandidate = (rawName: string, rawEmail: string) => {
        const key = (rawEmail || '').trim().toLowerCase();
        if (!key || !key.includes('@') || seen.has(key)) return;
        seen.add(key);
        const cleanName = formatSenderDisplayName(rawName, key);
        merged.push({ name: cleanName, email: key });
      };

      for (const item of [...fromContacts, ...fromAllDevice]) {
        if (item.email) pushCandidate(item.name, item.email);
        for (const alt of item.allEmails ?? []) {
          pushCandidate(item.name, alt);
        }
      }
      for (const item of recents) {
        pushCandidate(item.name, item.email);
      }
      if (active) setSuggestions(merged.slice(0, 8));
    };
    void search();
    return () => {
      active = false;
    };
  }, [visible, activeField, currentSearchTerm, contactsReadyTick]);

  // Build stable HTML source per draft.id + theme (so live edits never reload WebView!)
  const editorInitialHtml = useMemo(() => {
    if (!draft) return '';
    return buildComposeEditorHtml({
      initialBodyHtml: draft.bodyHtml,
      initialBodyText: draft.bodyText,
      signatureHtml: activeAccount?.signatureHtml ?? '',
      quotedHtml: draft.quotedHtml,
      isDark,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft?.id, isDark]);

  const existingAttBytes = useMemo(
    () => (draft?.attachments ?? []).reduce((s, a) => s + (a.sizeBytes || 0), 0),
    [draft?.attachments]
  );

  if (!draft) {
    return (
      <IosCardSheet
        visible={false}
        theme={theme}
        backgroundColor={theme.sheetSurface}
        parentRecession={parentRecession}
        onDismiss={onMinimize}
      >
        <View />
      </IosCardSheet>
    );
  }

  const resolveChipDisplayName = (emailAddr: string): string => {
    const key = emailAddr.trim().toLowerCase();
    if (recipientNames[key]) return recipientNames[key];
    const hit = lookupSyncedContact(key);
    if (hit?.name && !hit.name.includes('@')) return hit.name;
    return emailAddr;
  };

  const commitRecipient = (
    field: 'to' | 'cc' | 'bcc',
    rawEmail: string,
    displayNameHint?: string
  ): boolean => {
    const clean = rawEmail.replace(/[,;\s]+/g, '').trim().toLowerCase();
    if (!clean || !EMAIL_VALID_RE.test(clean)) return false;
    if (displayNameHint && displayNameHint.trim() && !displayNameHint.includes('@')) {
      setRecipientNames((prev) => ({ ...prev, [clean]: displayNameHint.trim() }));
    } else {
      const hit = lookupSyncedContact(clean);
      if (hit?.name && !hit.name.includes('@')) {
        setRecipientNames((prev) => ({ ...prev, [clean]: hit.name }));
      }
    }
    const current = draft[field];
    if (!current.includes(clean)) {
      onChangeDraft({ ...draft, [field]: [...current, clean], updatedAt: Date.now() });
    }
    if (field === 'to') setToInput('');
    if (field === 'cc') setCcInput('');
    if (field === 'bcc') setBccInput('');
    setSuggestions([]);
    return true;
  };

  const handleRecipientTextChange = (field: 'to' | 'cc' | 'bcc', txt: string) => {
    if (txt.endsWith(',') || txt.endsWith(';')) {
      const trimmed = txt.slice(0, -1).trim();
      if (EMAIL_VALID_RE.test(trimmed)) {
        commitRecipient(field, trimmed);
        return;
      }
    } else if (txt.endsWith(' ')) {
      const trimmed = txt.trim();
      if (EMAIL_VALID_RE.test(trimmed)) {
        commitRecipient(field, trimmed);
        return;
      }
    }
    if (field === 'to') setToInput(txt);
    else if (field === 'cc') setCcInput(txt);
    else setBccInput(txt);
  };

  const handleRecipientSubmit = (field: 'to' | 'cc' | 'bcc', rawVal: string) => {
    const trimmed = rawVal.trim();
    if (EMAIL_VALID_RE.test(trimmed)) {
      commitRecipient(field, trimmed);
      return;
    }
    if (suggestions.length > 0 && suggestions[0]) {
      commitRecipient(field, suggestions[0].email, suggestions[0].name);
    }
  };

  const handleDirectCameraCapture = async () => {
    void Haptics.selectionAsync();
    Keyboard.dismiss();
    try {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (perm.status !== 'granted') {
        setComposeNotice({
          title: 'Camera Permission',
          subtitle: 'Allow Camera access for My Mail in Android Settings to capture photos directly.',
        });
        return;
      }
      const res = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        quality: 0.9,
      });
      if (res.canceled || !res.assets?.[0]) return;
      const a = res.assets[0];
      onChangeDraft({
        ...draft,
        attachments: [
          ...draft.attachments,
          {
            id: Crypto.randomUUID(),
            uri: a.uri,
            fileName: a.fileName || `photo_${Date.now()}.jpg`,
            mimeType: a.mimeType || 'image/jpeg',
            sizeBytes: a.fileSize ?? 0,
            isImage: true,
          },
        ],
        updatedAt: Date.now(),
      });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch {
      setComposeNotice({ title: 'Camera Error', subtitle: 'Could not open device camera.' });
    }
  };

  const removeRecipient = (field: 'to' | 'cc' | 'bcc', email: string) => {
    void Haptics.selectionAsync();
    onChangeDraft({
      ...draft,
      [field]: draft[field].filter((item) => item !== email),
      updatedAt: Date.now(),
    });
  };

  const execComposeCmd = (cmd: string, val?: string | number) => {
    void Haptics.selectionAsync();
    if (cmd === 'bold') setFmtBold((v) => !v);
    else if (cmd === 'italic') setFmtItalic((v) => !v);
    else if (cmd === 'underline') setFmtUnderline((v) => !v);
    else if (cmd === 'strikeThrough') setFmtStrike((v) => !v);
    const arg = val !== undefined ? JSON.stringify(val) : 'undefined';
    webRef.current?.injectJavaScript(
      `window.__composeExec && window.__composeExec(${JSON.stringify(cmd)}, ${arg}); true;`
    );
  };


  const applyBodyHtmlToEditor = (plainText: string, nextSubject?: string) => {
    const html = plainText
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/\n/g, '<br/>');
    webRef.current?.injectJavaScript(
      `window.__composeSetBodyHtml && window.__composeSetBodyHtml(${JSON.stringify(html)}); true;`
    );
    onChangeDraft({
      ...draft,
      subject: (() => { const sVal = nextSubject && !localSubjectRef.current.trim() ? nextSubject : localSubjectRef.current; setLocalSubject(sVal); localSubjectRef.current = sVal; return sVal; })(),
      bodyHtml: html,
      bodyText: plainText,
      updatedAt: Date.now(),
    });
  };

  const handleRunWritingTool = async (mode: WritingToolMode) => {
    if (writingBusyMode) return;
    if (mode !== 'custom' && draft.bodyText.trim().length < 3) {
      setComposeNotice({
        title: 'Write a Draft First',
        subtitle: 'Type a few words in your email, or use "Describe your email..." below to draft from scratch.',
      });
      return;
    }
    if (mode === 'custom' && writingPrompt.trim().length < 2) return;

    void Haptics.selectionAsync();
    Keyboard.dismiss();
    setWritingBusyMode(mode);
    const prevSnap = {
      subject: draft.subject,
      bodyHtml: draft.bodyHtml,
      bodyText: draft.bodyText,
    };

    const res = await runAiWritingTool({
      mode,
      subject: draft.subject,
      bodyText: draft.bodyText,
      customInstruction: mode === 'custom' ? writingPrompt : undefined,
    });
    setWritingBusyMode(null);

    if (!res.ok || !res.bodyText) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setComposeNotice({
        title: 'Writing Tools',
        subtitle: res.error || 'Could not process text right now.',
      });
      return;
    }

    setWritingUndoSnapshot(prevSnap);
    if (mode === 'custom') setWritingPrompt('');
    applyBodyHtmlToEditor(res.bodyText, res.subject);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    toast.success('Writing Tools Applied', { description: 'Tap Undo anytime to revert' });
  };

  const handleUndoWritingTool = () => {
    if (!writingUndoSnapshot) return;
    void Haptics.selectionAsync();
    webRef.current?.injectJavaScript(
      `window.__composeSetBodyHtml && window.__composeSetBodyHtml(${JSON.stringify(writingUndoSnapshot.bodyHtml)}); true;`
    );
    onChangeDraft({
      ...draft,
      subject: writingUndoSnapshot.subject,
      bodyHtml: writingUndoSnapshot.bodyHtml,
      bodyText: writingUndoSnapshot.bodyText,
      updatedAt: Date.now(),
    });
    setLocalSubject(writingUndoSnapshot.subject);
    localSubjectRef.current = writingUndoSnapshot.subject;
    setWritingUndoSnapshot(null);
  };

  const prepareFinalDraft = (): ComposeDraft | null => {
    const finalTo = [...draft.to];
    const finalCc = [...draft.cc];
    const finalBcc = [...draft.bcc];

    if (toInput.trim()) finalTo.push(toInput.trim());
    if (ccInput.trim()) finalCc.push(ccInput.trim());
    if (bccInput.trim()) finalBcc.push(bccInput.trim());

    if (finalTo.length === 0 && finalCc.length === 0 && finalBcc.length === 0) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      setMissingRecipientAlert(true);
      return null;
    }

    if (subjectTimerRef.current) {
      clearTimeout(subjectTimerRef.current);
      subjectTimerRef.current = null;
    }
    return {
      ...draft,
      subject: localSubjectRef.current,
      to: finalTo,
      cc: finalCc,
      bcc: finalBcc,
      updatedAt: Date.now(),
    };
  };

  const handleAttachPending = (pendingItems: ComposeAttachment[], preset: ImageResizePreset) => {
    if (pendingItems.length === 0) return;
    const base = latestDraftRef.current;
    if (!base) return;
    const withPending = {
      ...base,
      attachments: [...base.attachments, ...pendingItems],
      updatedAt: Date.now(),
    };
    latestDraftRef.current = withPending;
    onChangeDraft(withPending);

    // Prepare/resize each image in background so each chip individually replaces its spinner with the thumbnail
    pendingItems.forEach((item) => {
      if (!item.isLoading) return;
      void (async () => {
        let nextUri = item.uri;
        let nextSize = item.sizeBytes;
        try {
          if (item.isImage) {
            const resized = await resizeImageForAttachment(item.uri, preset);
            nextUri = resized.uri || item.uri;
            nextSize = resized.sizeBytes || item.sizeBytes;
          }
        } catch {
          // Keep original URI so chip never gets stuck spinning
        }
        const cur = latestDraftRef.current;
        if (!cur || !cur.attachments.some((a) => a.id === item.id)) return;
        const updated = {
          ...cur,
          attachments: cur.attachments.map((a) =>
            a.id === item.id ? { ...a, uri: nextUri, sizeBytes: nextSize, isLoading: false } : a
          ),
          updatedAt: Date.now(),
        };
        latestDraftRef.current = updated;
        onChangeDraft(updated);
      })();
    });
  };

  const dispatchSendWithSmartChecks = (
    scheduledAtMs: number | null,
    opts?: { skipAttachmentCheck?: boolean; skipSubjectCheck?: boolean }
  ) => {
    const finalDraft = prepareFinalDraft();
    if (!finalDraft) return;
    if (finalDraft.attachments.some((a) => a.isLoading)) {
      setComposeNotice({ title: 'Preparing Attachments', subtitle: 'Please wait a moment while your attached files finish preparing.' });
      return;
    }

    // Strip quoted reply lines before checking whether the user mentioned an attachment
    const freshBodyOnly = (finalDraft.bodyText || '')
      .split(/\r?\n/)
      .filter((ln) => !ln.trim().startsWith('>') && !/^On\s.+wrote:\s*$/i.test(ln.trim()))
      .join(' ');
    const combinedText = `${finalDraft.subject} ${freshBodyOnly}`;
    const mentionsAttachment =
      /\b(?:attach(?:ed|ing|ment|ments)?|enclosed|enclosing|pfa|please\s+find\s+(?:the\s+)?attach(?:ed|ment)?|find\s+attached|see\s+attached|herewith)\b/i.test(
        combinedText
      );

    if (!opts?.skipAttachmentCheck && finalDraft.attachments.length === 0 && mentionsAttachment) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      Keyboard.dismiss();
      setPreSendWarn({ kind: 'missing_attachment', draftToSend: finalDraft, scheduledAtMs });
      return;
    }

    if (!opts?.skipSubjectCheck && finalDraft.subject.trim().length === 0) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      Keyboard.dismiss();
      setPreSendWarn({ kind: 'empty_subject', draftToSend: finalDraft, scheduledAtMs });
      return;
    }

    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    onSend(finalDraft, scheduledAtMs);
  };

  const handleCloseAction = () => {
    const hasContent =
      draft.to.length > 0 ||
      toInput.trim().length > 0 ||
      localSubjectRef.current.trim().length > 0 ||
      draft.bodyText.trim().length > 0 ||
      draft.attachments.length > 0;

    if (!hasContent) {
      onDiscard(draft.id);
      return;
    }

    void Haptics.selectionAsync();
    setShowDraftClosePopover(true);
  };

  const canSend = draft.to.length > 0 || toInput.trim().length > 0;
  const circleBg = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(118,118,128,0.12)';

  return (
    <IosCardSheet
      visible={visible}
      theme={theme}
      backgroundColor={theme.sheetSurface}
      parentRecession={parentRecession}
      onDismiss={() => { flushLocalSubjectNow(); onMinimize(); }}
    >
      <KeyboardAvoidingView
        onLayout={(ev) => {
          const h = ev.nativeEvent.layout.height;
          if (h > 120) {
            setComposeLayoutH(h);
            if (composeKbHeight === 0 && h > baselineComposeHRef.current) {
              baselineComposeHRef.current = h;
            }
          }
        }}
        style={[
          styles.root,
          {
            backgroundColor: theme.sheetSurface,
            paddingBottom:
              Platform.OS === 'android' && composeKbHeight > 0
                ? Math.max(
                    0,
                    composeKbHeight -
                      Math.max(
                        0,
                        (baselineComposeHRef.current || winHeight) -
                          (composeLayoutH || baselineComposeHRef.current || winHeight)
                      )
                  )
                : 0,
          },
        ]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={0}
      >
        <LiquidGlassBackdrop
          groupId="mail_compose"
          style={[styles.root, { backgroundColor: theme.sheetSurface }]}
        >
        <View style={styles.root}>
        {/* Top 3D Liquid Glass Header (`✕` circle + Title + Tinted Blue `↑` Send circle) */}
        <View style={styles.headerRow}>
          <View
            style={{ opacity: showDraftClosePopover ? 0 : 1 }}
            pointerEvents={showDraftClosePopover ? 'none' : 'auto'}
          >
            <AppleGlassCircleButton
              theme={theme}
              groupId="mail_compose"
              useNativeBackdrop={false}
              size={36}
              onPress={handleCloseAction}
            >
              <SfMailIcon name="close" size={21.5} color={theme.textPrimary} />
            </AppleGlassCircleButton>
          </View>

          <Text
            numberOfLines={1}
            style={[
              styles.headerTitle,
              { color: theme.textPrimary, fontFamily: SF_FONT.displayBold },
            ]}
          >
            {localSubject.trim() || 'New Message'}
          </Text>

          <AppleGlassCircleButton
            theme={theme}
            groupId="mail_compose"
            useNativeBackdrop={false}
            size={36}
            active={canSend}
            onPress={() => dispatchSendWithSmartChecks(scheduledAtMs)}
            onLongPress={() => {
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              setShowSendLaterModal(true);
            }}
          >
            <SfMailIcon
              name="arrow-up"
              size={19}
              color={canSend ? '#FFFFFF' : theme.textTertiary}
            />
          </AppleGlassCircleButton>
        </View>

        {/* PINNED Recipient & Subject Header Block */}
        <View style={styles.pinnedFieldsWrap}>
          {/* Always-visible To: Row */}
          <View style={[styles.fieldRow, { borderBottomColor: theme.separator }]}>
            <Text style={[styles.fieldLabel, { color: theme.textSecondary, fontFamily: SF_FONT.regular }]}>
              To:
            </Text>
            <View style={styles.chipsWrap}>
              {draft.to.map((addr) => (
                <Pressable
                  key={addr}
                  onPress={() => removeRecipient('to', addr)}
                  style={[styles.recipientChip, { backgroundColor: 'rgba(10,132,255,0.16)' }]}
                >
                  <Text numberOfLines={1} style={[styles.chipText, { color: theme.accentBlue, fontFamily: SF_FONT.medium }]}>
                    {resolveChipDisplayName(addr)}
                  </Text>
                  <SfMailIcon name="close" size={12.5} color={theme.accentBlue} />
                </Pressable>
              ))}
              <TextInput
                value={toInput}
                onFocus={() => setActiveField('to')}
                onChangeText={(txt) => handleRecipientTextChange('to', txt)}
                onSubmitEditing={() => handleRecipientSubmit('to', toInput)}
                placeholder=""
                placeholderTextColor={theme.textTertiary}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                style={[styles.chipInput, { color: theme.textPrimary, fontFamily: SF_FONT.regular }]}
              />
            </View>
          </View>
          {!showCcBcc ? (
            <Pressable
              onPress={() => {
                void Haptics.selectionAsync();
                setShowCcBcc(true);
              }}
              style={[styles.fieldRow, { borderBottomColor: theme.separator }]}
            >
              <Text style={[styles.fieldLabel, { color: theme.textSecondary, fontFamily: SF_FONT.regular }]}>
                Cc/Bcc, From:
              </Text>
              <Text numberOfLines={1} style={[styles.fromSummary, { color: theme.textSecondary, fontFamily: SF_FONT.regular }]}>
                {activeAccount?.email ?? 'Select Account'}
              </Text>
            </Pressable>
          ) : (
            <Animated.View
              entering={FadeIn.duration(160)}
            >
              <View style={[styles.fieldRow, { borderBottomColor: theme.separator }]}>
                <Text style={[styles.fieldLabel, { color: theme.textSecondary, fontFamily: SF_FONT.regular }]}>
                  Cc:
                </Text>
                <View style={styles.chipsWrap}>
                  {draft.cc.map((addr) => (
                    <Pressable
                      key={addr}
                      onPress={() => removeRecipient('cc', addr)}
                      style={[styles.recipientChip, { backgroundColor: 'rgba(10,132,255,0.16)' }]}
                    >
                      <Text numberOfLines={1} style={[styles.chipText, { color: theme.accentBlue, fontFamily: SF_FONT.medium }]}>
                        {resolveChipDisplayName(addr)}
                      </Text>
                      <SfMailIcon name="close" size={12.5} color={theme.accentBlue} />
                    </Pressable>
                  ))}
                  <TextInput
                    value={ccInput}
                    onFocus={() => setActiveField('cc')}
                    onChangeText={(txt) => handleRecipientTextChange('cc', txt)}
                    onSubmitEditing={() => handleRecipientSubmit('cc', ccInput)}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoCorrect={false}
                    style={[styles.chipInput, { color: theme.textPrimary }]}
                  />
                </View>
              </View>
              <View style={[styles.fieldRow, { borderBottomColor: theme.separator }]}>
                <Text style={[styles.fieldLabel, { color: theme.textSecondary, fontFamily: SF_FONT.regular }]}>
                  Bcc:
                </Text>
                <View style={styles.chipsWrap}>
                  {draft.bcc.map((addr) => (
                    <Pressable
                      key={addr}
                      onPress={() => removeRecipient('bcc', addr)}
                      style={[styles.recipientChip, { backgroundColor: 'rgba(10,132,255,0.16)' }]}
                    >
                      <Text numberOfLines={1} style={[styles.chipText, { color: theme.accentBlue, fontFamily: SF_FONT.medium }]}>
                        {resolveChipDisplayName(addr)}
                      </Text>
                      <SfMailIcon name="close" size={12.5} color={theme.accentBlue} />
                    </Pressable>
                  ))}
                  <TextInput
                    value={bccInput}
                    onFocus={() => setActiveField('bcc')}
                    onChangeText={(txt) => handleRecipientTextChange('bcc', txt)}
                    onSubmitEditing={() => handleRecipientSubmit('bcc', bccInput)}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoCorrect={false}
                    style={[styles.chipInput, { color: theme.textPrimary }]}
                  />
                </View>
              </View>
              <Pressable
                onPress={() => {
                  void Haptics.selectionAsync();
                  Keyboard.dismiss();
                  setShowFromPicker(true);
                }}
                style={({ pressed }) => [
                  styles.fieldRow,
                  { borderBottomColor: theme.separator },
                  pressed && { backgroundColor: theme.sheetCardPressed },
                ]}
              >
                <Text style={[styles.fieldLabel, { color: theme.textSecondary, fontFamily: SF_FONT.regular }]}>
                  From:
                </Text>
                <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text numberOfLines={1} style={[styles.fromSummary, { color: theme.accentBlue, fontFamily: SF_FONT.medium, flex: 0, flexShrink: 1 }]}>
                    {activeAccount?.email ?? 'Select Account'}
                  </Text>
                  <SfMailIcon name="chevron-expand" size={14} color={theme.accentBlue} />
                </View>
              </Pressable>
            </Animated.View>
          )}

          {/* Clean Subject Row (NO ugly duplicate "Subject: Subject" text!) */}
          <View style={[styles.fieldRow, { borderBottomColor: theme.separator }]}>
            <Text style={[styles.fieldLabel, { color: theme.textSecondary, fontFamily: SF_FONT.regular }]}>
              Subject:
            </Text>
            <TextInput
              ref={subjectInputRef}
              value={localSubject}
              onFocus={() => setActiveField(null)}
              onChangeText={handleSubjectChange}
              placeholder=""
              placeholderTextColor={theme.textTertiary}
              style={[styles.subjectInput, { color: theme.textPrimary, fontFamily: SF_FONT.semibold }]}
            />
          </View>

          {/* Active Message Options Pills (Schedule email · Priority · Sensitivity) */}
          {(scheduledAtMs !== null ||
            (draft.priority && draft.priority !== 'normal') ||
            (draft.sensitivity && draft.sensitivity !== 'normal')) && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.msgOptStrip}
            >
              {scheduledAtMs !== null && (
                <View style={[styles.msgOptChip, { backgroundColor: 'rgba(10,132,255,0.16)' }]}>
                  <Pressable
                    onPress={() => {
                      void Haptics.selectionAsync();
                      setShowSendLaterModal(true);
                    }}
                    style={styles.msgOptChipMain}
                  >
                    <SfMailIcon name="time-outline" size={13} color={theme.accentBlue} />
                    <Text style={[styles.msgOptChipText, { color: theme.accentBlue, fontFamily: SF_FONT.semibold }]}>
                      {formatScheduleChipLabel(scheduledAtMs)}
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      void Haptics.selectionAsync();
                      setScheduledAtMs(null);
                    }}
                    hitSlop={6}
                  >
                    <SfMailIcon name="close-circle" size={14} color={theme.accentBlue} />
                  </Pressable>
                </View>
              )}

              {draft.priority && draft.priority !== 'normal' && (
                <View
                  style={[
                    styles.msgOptChip,
                    {
                      backgroundColor:
                        draft.priority === 'high'
                          ? 'rgba(255,59,48,0.16)'
                          : isDark
                            ? 'rgba(255,255,255,0.10)'
                            : 'rgba(118,118,128,0.14)',
                    },
                  ]}
                >
                  <Pressable
                    onPress={() => {
                      void Haptics.selectionAsync();
                      setShowPriorityMenu(true);
                    }}
                    style={styles.msgOptChipMain}
                  >
                    <SfMailIcon
                      name="flag"
                      size={12.5}
                      color={draft.priority === 'high' ? theme.destructiveRed : theme.textSecondary}
                    />
                    <Text
                      style={[
                        styles.msgOptChipText,
                        {
                          color: draft.priority === 'high' ? theme.destructiveRed : theme.textSecondary,
                          fontFamily: SF_FONT.semibold,
                        },
                      ]}
                    >
                      {formatPriorityLabel(draft.priority)} Priority
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      void Haptics.selectionAsync();
                      onChangeDraft({ ...draft, priority: 'normal', updatedAt: Date.now() });
                    }}
                    hitSlop={6}
                  >
                    <SfMailIcon
                      name="close-circle"
                      size={14}
                      color={draft.priority === 'high' ? theme.destructiveRed : theme.textSecondary}
                    />
                  </Pressable>
                </View>
              )}

              {draft.sensitivity && draft.sensitivity !== 'normal' && (
                <View style={[styles.msgOptChip, { backgroundColor: 'rgba(175,82,222,0.16)' }]}>
                  <Pressable
                    onPress={() => {
                      void Haptics.selectionAsync();
                      setShowSensitivityMenu(true);
                    }}
                    style={styles.msgOptChipMain}
                  >
                    <SfMailIcon name="alert-circle" size={13} color="#AF52DE" />
                    <Text style={[styles.msgOptChipText, { color: '#AF52DE', fontFamily: SF_FONT.semibold }]}>
                      {formatSensitivityLabel(draft.sensitivity)}
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      void Haptics.selectionAsync();
                      onChangeDraft({ ...draft, sensitivity: 'normal', updatedAt: Date.now() });
                    }}
                    hitSlop={6}
                  >
                    <SfMailIcon name="close-circle" size={14} color="#AF52DE" />
                  </Pressable>
                </View>
              )}
            </ScrollView>
          )}

          {/* Compact Staged Attachments Strip */}
          {draft.attachments.length > 0 && (
            <Animated.ScrollView entering={FadeIn.duration(160)}
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.attachRow}
            >
              {draft.attachments.map((att) => (
                <View
                  key={att.id}
                  style={[
                    styles.attachPill,
                    { backgroundColor: theme.sheetCard, borderColor: theme.glassBorder },
                  ]}
                >
                  <Pressable
                    disabled={Boolean(att.isLoading)}
                    onPress={() => {
                      void Haptics.selectionAsync();
                      Keyboard.dismiss();
                      setPreviewAttachment(att);
                    }}
                    style={({ pressed }) => ({
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 8,
                      opacity: pressed ? 0.72 : 1,
                    })}
                  >
                    {att.isLoading ? (
                      <View
                        style={[
                          styles.attachThumb,
                          {
                            alignItems: 'center',
                            justifyContent: 'center',
                            backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(10,132,255,0.10)',
                          },
                        ]}
                      >
                        <ActivityIndicator size="small" color={theme.accentBlue} />
                      </View>
                    ) : att.isImage ? (
                      <Image source={{ uri: att.uri }} style={styles.attachThumb} />
                    ) : (
                      <View
                        style={[
                          styles.attachThumb,
                          {
                            alignItems: 'center',
                            justifyContent: 'center',
                            backgroundColor: 'rgba(10,132,255,0.12)',
                          },
                        ]}
                      >
                        <SfMailIcon name="document-text-outline" size={16} color={theme.accentBlue} />
                      </View>
                    )}
                    <View style={{ maxWidth: 132 }}>
                      <Text numberOfLines={1} style={[styles.attachName, { color: theme.textPrimary, fontFamily: SF_FONT.medium }]}>
                        {att.fileName}
                      </Text>
                      <Text style={{ fontSize: 10.5, color: theme.textSecondary }}>
                        {att.isLoading ? 'Preparing...' : formatBytes(att.sizeBytes)}
                      </Text>
                    </View>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      const cur = latestDraftRef.current ?? draft;
                      const next = {
                        ...cur,
                        attachments: cur.attachments.filter((a) => a.id !== att.id),
                        updatedAt: Date.now(),
                      };
                      latestDraftRef.current = next;
                      onChangeDraft(next);
                    }}
                    hitSlop={6}
                  >
                    <SfMailIcon name="close-circle" size={17} color={theme.textTertiary} />
                  </Pressable>
                </View>
              ))}
            </Animated.ScrollView>
          )}
        </View>

        {/* True WYSIWYG Rich HTML Body + Live Corporate Signature (with Logo!) + Quoted Reply/Forward */}
        <View style={styles.editorFlex}>
          {composeWebReady && (
          <WebView
            ref={webRef}
            originWhitelist={['about:blank', 'data:*']}
            allowFileAccess={false}
            onShouldStartLoadWithRequest={(req) => !req.url || req.url === 'about:blank' || req.url.startsWith('data:text/html')}
            source={{ html: editorInitialHtml }}
            androidLayerType="hardware"
            javaScriptEnabled
            hideKeyboardAccessoryView
            onLoadEnd={() => setEditorPainted(true)}
            style={{ flex: 1, backgroundColor: theme.sheetSurface, opacity: editorPainted ? 1 : 0.01 }}
            onMessage={(ev) => {
              try {
                const payload = JSON.parse(ev.nativeEvent.data) as {
                  type?: string;
                  bodyHtml?: string;
                  bodyText?: string;
                  fmt?: { bold?: boolean; italic?: boolean; underline?: boolean; strike?: boolean };
                };
                if (payload.type === 'bodyFocus') {
                  setActiveField(null);
                  setShowFormatBar(false);
                  setShowWritingTools(false);
                } else if (payload.type === 'bodyChange') {
                  if (payload.fmt) {
                    setFmtBold(Boolean(payload.fmt.bold));
                    setFmtItalic(Boolean(payload.fmt.italic));
                    setFmtUnderline(Boolean(payload.fmt.underline));
                    setFmtStrike(Boolean(payload.fmt.strike));
                  }
                  onChangeDraft({
                    ...draft,
                    bodyHtml: payload.bodyHtml ?? draft.bodyHtml,
                    bodyText: payload.bodyText ?? draft.bodyText,
                    updatedAt: Date.now(),
                  });
                }
              } catch {
                // Ignore
              }
            }}
          />
          )}
        </View>

        </View>
        </LiquidGlassBackdrop>

        {/* Floating iOS 27 Option C Liquid Glass Contact Autocomplete Menu (ZERO layout bounce!) */}
        {suggestions.length > 0 && activeField !== null && (
          <Animated.View
            entering={FadeIn.duration(140)}
            style={[
              styles.floatingSuggestOuter,
              {
                top: activeField === 'to' ? 96 : activeField === 'cc' ? 140 : 184,
                boxShadow: isDark
                  ? '0px 18px 42px -4px rgba(0, 0, 0, 0.85), 0px 4px 14px -2px rgba(0, 0, 0, 0.60)'
                  : '0px 16px 36px -4px rgba(15, 23, 42, 0.22), 0px 4px 12px -2px rgba(15, 23, 42, 0.12)',
              } as any,
            ]}
          >
            <View
              style={[
                styles.floatingSuggestCard,
                {
                  borderColor: isDark ? 'rgba(255, 255, 255, 0.22)' : 'rgba(15, 23, 42, 0.13)',
                  backgroundColor: HAS_NATIVE_COMPOSE_GLASS
                    ? 'transparent'
                    : isDark
                      ? 'rgba(28, 30, 38, 0.96)'
                      : 'rgba(255, 255, 255, 0.97)',
                },
              ]}
            >
              {HAS_NATIVE_COMPOSE_GLASS && (() => {
                const mOpt = getMenuGlassOptics(isDark);
                return (
                  <NativeComposeGlass
                    groupId="mail_compose"
                    isDark={isDark}
                    cornerRadius={20}
                    blurRadius={mOpt.blurRadius}
                    refraction={mOpt.refraction}
                    chromatic={mOpt.chromatic}
                    edgeReflection={mOpt.edgeReflection}
                    vibrancy={mOpt.vibrancy}
                    frost={mOpt.frost}
                    tintColor={mOpt.tintColor}
                    tintAlpha={mOpt.tintAlpha}
                    interactive={false}
                    liveTrack={false}
                    adaptiveContrast={false}
                    style={StyleSheet.absoluteFill}
                  />
                );
              })()}
              <ScrollView
                overScrollMode="never"
                keyboardShouldPersistTaps="always"
                style={{ maxHeight: 210 }}
              >
                {suggestions.map((s, idx) => (
                  <Pressable
                    key={s.email}
                    onPress={() => commitRecipient(activeField, s.email, s.name)}
                    style={({ pressed }) => [
                      styles.suggestRow,
                      {
                        borderBottomColor: isDark ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.08)',
                        borderBottomWidth: idx === suggestions.length - 1 ? 0 : StyleSheet.hairlineWidth,
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 10,
                        backgroundColor: pressed
                          ? isDark
                            ? 'rgba(255,255,255,0.08)'
                            : 'rgba(0,0,0,0.05)'
                          : 'transparent',
                      },
                    ]}
                  >
                    <SenderAvatar email={s.email} name={s.name} size={30} />
                    <View style={{ flex: 1 }}>
                      <Text numberOfLines={1} style={[styles.suggestName, { color: theme.textPrimary, fontFamily: SF_FONT.semibold }]}>
                        {s.name}
                      </Text>
                      <Text numberOfLines={1} style={[styles.suggestEmail, { color: theme.textSecondary, fontFamily: SF_FONT.regular }]}>
                        {s.email}
                      </Text>
                    </View>
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          </Animated.View>
        )}

        <ProgressiveEdgeScrim theme={theme} edge="bottom" height={58} surfaceColor={theme.sheetSurface} groupId="mail_compose" />

        {/* Split Compact Floating Liquid Glass Accessory Pills (ZERO stretched empty-gap bar!) */}
        <View pointerEvents="box-none" style={styles.accessoryOuter}>
          <AppleGlassCapsule
            theme={theme}
            groupId="mail_compose"
            borderRadius={21}
            style={styles.accessoryPillCompact}
            contentStyle={styles.accessoryContent}
          >
            <Pressable
              onPress={() => {
                void Haptics.selectionAsync();
                if (!showFormatBar) Keyboard.dismiss();
                setShowColorPalette(false);
                setShowFontMenu(false);
                setShowWritingTools(false);
                setShowFormatBar((v) => !v);
              }}
              style={[
                styles.accBtn,
                showFormatBar && { backgroundColor: 'rgba(10,132,255,0.20)' },
              ]}
            >
              <Text style={[styles.aaLabel, { color: theme.accentBlue, fontFamily: SF_FONT.semibold }]}>
                Aa
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                void Haptics.selectionAsync();
                if (!showWritingTools) Keyboard.dismiss();
                setShowFormatBar(false);
                setShowWritingTools((v) => !v);
              }}
              style={[
                styles.accBtn,
                showWritingTools && { backgroundColor: 'rgba(175,82,222,0.22)' },
              ]}
            >
              <SfMailIcon
                name="sparkles"
                size={19}
                color={showWritingTools ? '#AF52DE' : theme.accentBlue}
              />
            </Pressable>

            <Pressable
              onPress={() => {
                void Haptics.selectionAsync();
                Keyboard.dismiss();
                setShowFormatBar(false);
                setShowWritingTools(false);
                setShowAttachMenu((v) => !v);
              }}
              style={[
                styles.accBtn,
                showAttachMenu && { backgroundColor: 'rgba(10,132,255,0.20)' },
              ]}
            >
              <SfMailIcon name="attach" size={20} color={theme.accentBlue} />
            </Pressable>
          </AppleGlassCapsule>

          <AppleGlassCapsule
            theme={theme}
            groupId="mail_compose"
            borderRadius={21}
            style={styles.accessoryPillCompact}
            contentStyle={styles.accessoryContent}
          >
            <Pressable
              onPress={() => {
                void Haptics.selectionAsync();
                Keyboard.dismiss();
                setShowFormatBar(false);
                setShowWritingTools(false);
                setShowAttachMenu(false);
                setShowMessageOptionsMenu((v) => !v);
              }}
              style={[
                styles.accBtn,
                showMessageOptionsMenu && { backgroundColor: 'rgba(10,132,255,0.20)' },
              ]}
            >
              <View style={{ position: 'relative' }}>
                <SfMailIcon name="time-outline" size={19.5} color={theme.accentBlue} />
                {(scheduledAtMs !== null ||
                  (draft.priority && draft.priority !== 'normal') ||
                  (draft.sensitivity && draft.sensitivity !== 'normal')) && (
                  <View
                    style={[
                      styles.optActiveDot,
                      {
                        backgroundColor:
                          draft.priority === 'high' ? theme.destructiveRed : theme.accentBlue,
                      },
                    ]}
                  />
                )}
              </View>
            </Pressable>

            <Pressable
              onPress={() => {
                void Haptics.selectionAsync();
                if (keyboardVisible) {
                  Keyboard.dismiss();
                } else {
                  onMinimize();
                }
              }}
              style={styles.accBtn}
            >
              <SfMailIcon name="chevron-down" size={19.5} color={theme.textSecondary} />
            </Pressable>
          </AppleGlassCapsule>
        </View>

        {/* Apple Intelligence AI Writing Tools Drawer (Proofread, Rewrite, Tone, Concise, Custom Draft) */}
        {showWritingTools && (
          <Animated.View
            entering={FadeIn.duration(150)}
                style={[
              styles.formatDrawer,
              {
                backgroundColor: theme.sheetGrouped,
                borderTopColor: theme.separator,
              },
            ]}
          >
            <View style={styles.formatDrawerTop}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <SfMailIcon name="sparkles" size={16} color="#AF52DE" />
                <Text
                  style={[
                    styles.formatDrawerTitle,
                    { color: theme.textPrimary, fontFamily: SF_FONT.semibold },
                  ]}
                >
                  Writing Tools
                </Text>
                <GlassBadge color="#AF52DE" groupId="mail_compose" isDark={isDark} style={{ width: 42, height: 20 }}>
                  AI
                </GlassBadge>
                {writingBusyMode && <ActivityIndicator size="small" color="#AF52DE" style={{ marginLeft: 4 }} />}
              </View>

              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                {writingUndoSnapshot && !writingBusyMode && (
                  <Pressable
                    onPress={handleUndoWritingTool}
                    style={[styles.wtUndoPill, { backgroundColor: 'rgba(10,132,255,0.16)' }]}
                  >
                    <SfMailIcon name="arrow-undo" size={13.5} color={theme.accentBlue} />
                    <Text style={{ color: theme.accentBlue, fontSize: 12.5, fontWeight: '600', fontFamily: SF_FONT.semibold, includeFontPadding: false }}>
                      Undo
                    </Text>
                  </Pressable>
                )}
                <Pressable
                  onPress={() => setShowWritingTools(false)}
                  style={[styles.fmtCloseCircle, { backgroundColor: circleBg }]}
                >
                  <SfMailIcon name="close" size={15} color={theme.textPrimary} />
                </Pressable>
              </View>
            </View>

            <View style={[styles.wtInputRow, { backgroundColor: theme.sheetCard }]}>
              <TextInput
                value={writingPrompt}
                onChangeText={setWritingPrompt}
                onSubmitEditing={() => void handleRunWritingTool('custom')}
                placeholder="Describe your email or change..."
                placeholderTextColor={theme.textTertiary}
                returnKeyType="send"
                editable={!writingBusyMode}
                style={[styles.wtInput, { color: theme.textPrimary, fontFamily: SF_FONT.regular }]}
              />
              <Pressable
                disabled={Boolean(writingBusyMode) || writingPrompt.trim().length < 2}
                onPress={() => void handleRunWritingTool('custom')}
                style={[
                  styles.wtSendBtn,
                  {
                    backgroundColor: writingPrompt.trim().length >= 2 ? '#AF52DE' : circleBg,
                    opacity: writingBusyMode ? 0.5 : 1,
                  },
                ]}
              >
                <SfMailIcon
                  name="arrow-up"
                  size={15}
                  color={writingPrompt.trim().length >= 2 ? '#FFFFFF' : theme.textTertiary}
                />
              </Pressable>
            </View>

            <View style={styles.wtGrid}>
              {(
                [
                  { id: 'proofread', label: 'Proofread', tint: '#0A84FF' },
                  { id: 'rewrite', label: 'Rewrite', tint: '#AF52DE' },
                  { id: 'friendly', label: 'Friendly', tint: '#30D158' },
                  { id: 'professional', label: 'Professional', tint: '#5E5CE6' },
                  { id: 'concise', label: 'Concise', tint: '#FF9F0A' },
                  { id: 'key_points', label: 'Key Points', tint: '#FF375F' },
                ] as const
              ).map((tool) => {
                const busyThis = writingBusyMode === tool.id;
                return (
                  <Pressable
                    key={tool.id}
                    disabled={Boolean(writingBusyMode)}
                    onPress={() => void handleRunWritingTool(tool.id)}
                    style={({ pressed }) => [
                      styles.wtChip,
                      {
                        backgroundColor: pressed ? theme.sheetCardPressed : theme.sheetCard,
                        opacity: writingBusyMode && !busyThis ? 0.5 : 1,
                      },
                    ]}
                  >
                    <View style={[styles.wtDot, { backgroundColor: tool.tint }]} />
                    <Text
                      numberOfLines={1}
                      style={[styles.wtChipText, { color: theme.textPrimary, fontFamily: SF_FONT.semibold }]}
                    >
                      {busyThis ? 'Working...' : tool.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </Animated.View>
        )}

        {/* Exact iOS 26/27 Format Sheet Drawer (with Font Picker Menu & Rainbow Color Wheel!) */}
        {showFormatBar && (
          <Animated.View
            entering={FadeIn.duration(150)}
                layout={LinearTransition.duration(180)}
            style={[
              styles.formatDrawer,
              {
                backgroundColor: theme.sheetGrouped,
                borderTopColor: theme.separator,
              },
            ]}
          >
            <View style={styles.formatDrawerTop}>
              {(showColorPalette || showFontMenu) ? (
                <Pressable
                  onPress={() => {
                    void Haptics.selectionAsync();
                    setShowColorPalette(false);
                    setShowFontMenu(false);
                  }}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}
                >
                  <SfMailIcon name="chevron-back" size={16} color={theme.accentBlue} />
                  <Text style={{ color: theme.accentBlue, fontSize: 15, fontFamily: SF_FONT.semibold }}>
                    Format
                  </Text>
                </Pressable>
              ) : (
                <Text
                  style={[
                    styles.formatDrawerTitle,
                    { color: theme.textPrimary, fontFamily: SF_FONT.semibold },
                  ]}
                >
                  Format
                </Text>
              )}

              {(showColorPalette || showFontMenu) && (
                <Text
                  style={[
                    styles.formatDrawerTitle,
                    { color: theme.textPrimary, fontFamily: SF_FONT.semibold },
                  ]}
                >
                  {showFontMenu ? 'Font' : 'Text Color'}
                </Text>
              )}

              <Pressable
                onPress={() => {
                  setShowColorPalette(false);
                  setShowFontMenu(false);
                  setShowFormatBar(false);
                }}
                style={[styles.fmtCloseCircle, { backgroundColor: circleBg }]}
              >
                <SfMailIcon name="close" size={15} color={theme.textPrimary} />
              </Pressable>
            </View>

            {showFontMenu ? (
              <Animated.ScrollView entering={FadeIn.duration(160)}
                overScrollMode="never"
                style={{ maxHeight: 196 }}
                showsVerticalScrollIndicator={false}
              >
                <View style={[styles.fontMenuCard, { backgroundColor: theme.sheetCard }]}>
                  {FONT_CHOICES.map((f, idx) => {
                    const selected = fmtFontIdx === idx;
                    return (
                      <View key={f.id}>
                        <Pressable
                          onPress={() => {
                            void Haptics.selectionAsync();
                            setFmtFontIdx(idx);
                            execComposeCmd('fontFamilyCss', f.css);
                            setShowFontMenu(false);
                          }}
                          style={({ pressed }) => [
                            styles.fontMenuRow,
                            pressed && { backgroundColor: theme.sheetCardPressed },
                          ]}
                        >
                          <Text
                            style={[
                              styles.fontMenuLabel,
                              {
                                color: theme.textPrimary,
                                fontFamily: f.rnFont ?? SF_FONT.regular,
                              },
                            ]}
                          >
                            {f.label}
                          </Text>
                          {selected && <SfMailIcon name="checkmark" size={18} color={theme.accentBlue} />}
                        </Pressable>
                        {idx < FONT_CHOICES.length - 1 && (
                          <View style={{ height: StyleSheet.hairlineWidth, marginLeft: 14, backgroundColor: theme.separator }} />
                        )}
                      </View>
                    );
                  })}
                </View>
              </Animated.ScrollView>
            ) : showColorPalette ? (
              <View style={styles.colorGrid}>
                {IOS_COLOR_PALETTE.map((hex) => {
                  const selectedSwatch = fmtColor === hex;
                  return (
                    <Pressable
                      key={hex}
                      onPress={() => {
                        setFmtColor(hex);
                        execComposeCmd('foreColor', hex);
                      }}
                      style={[
                        styles.colorSwatch,
                        {
                          backgroundColor: hex,
                          borderWidth: selectedSwatch ? 2.5 : StyleSheet.hairlineWidth,
                          borderColor: selectedSwatch ? theme.accentBlue : theme.separator,
                        },
                      ]}
                    />
                  );
                })}
              </View>
            ) : (
              <View style={styles.formatRowsWrap}>
                {/* Row 1: Segmented B | I | U | S */}
                <View style={[styles.fmtSegmentRow, { backgroundColor: theme.sheetCard }]}>
                  {(
                    [
                      { k: 'bold', label: 'B', active: fmtBold, style: { fontWeight: '800' as const } },
                      { k: 'italic', label: 'I', active: fmtItalic, style: { fontStyle: 'italic' as const } },
                      { k: 'underline', label: 'U', active: fmtUnderline, style: { textDecorationLine: 'underline' as const } },
                      { k: 'strikeThrough', label: 'S', active: fmtStrike, style: { textDecorationLine: 'line-through' as const } },
                    ] as const
                  ).map((btn) => (
                    <Pressable
                      key={btn.k}
                      onPress={() => execComposeCmd(btn.k)}
                      style={[
                        styles.fmtSegBtn,
                        btn.active && { backgroundColor: theme.accentBlue },
                      ]}
                    >
                      <Text
                        style={[
                          styles.fmtSegText,
                          btn.style,
                          { color: btn.active ? '#FFFFFF' : theme.textPrimary },
                        ]}
                      >
                        {btn.label}
                      </Text>
                    </Pressable>
                  ))}
                </View>

                {/* Row 2: Font Style Menu + Size (- / +) + True Rainbow Color Wheel */}
                <View style={styles.fmtControlRow}>
                  <Pressable
                    onPress={() => {
                      void Haptics.selectionAsync();
                      setShowFontMenu(true);
                    }}
                    style={[styles.fmtPillCard, { flex: 1.5, backgroundColor: theme.sheetCard }]}
                  >
                    <Text
                      numberOfLines={1}
                      style={[styles.fmtPillText, { color: theme.textPrimary, fontFamily: SF_FONT.medium }]}
                    >
                      {FONT_CHOICES[fmtFontIdx]?.label ?? 'Default Font'}
                    </Text>
                    <SfMailIcon name="chevron-expand" size={14} color={theme.textSecondary} />
                  </Pressable>

                  <View style={[styles.fmtPillCard, { flex: 1, backgroundColor: theme.sheetCard }]}>
                    <Pressable
                      onPress={() => {
                        const nextSz = Math.max(12, fmtSize - 2);
                        setFmtSize(nextSz);
                        execComposeCmd('fontSizePx', nextSz);
                      }}
                      style={styles.stepperHit}
                    >
                      <Text style={[styles.stepperText, { color: theme.textPrimary }]}>−</Text>
                    </Pressable>
                    <Text style={{ fontSize: 12.5, color: theme.textSecondary, fontFamily: SF_FONT.medium }}>
                      {fmtSize}
                    </Text>
                    <Pressable
                      onPress={() => {
                        const nextSz = Math.min(28, fmtSize + 2);
                        setFmtSize(nextSz);
                        execComposeCmd('fontSizePx', nextSz);
                      }}
                      style={styles.stepperHit}
                    >
                      <Text style={[styles.stepperText, { color: theme.textPrimary }]}>+</Text>
                    </Pressable>
                  </View>

                  <Pressable
                    onPress={() => {
                      void Haptics.selectionAsync();
                      setShowColorPalette(true);
                    }}
                    style={styles.colorWheelHit}
                  >
                    <IosColorWheelIcon activeColor={fmtColor} size={34} />
                  </Pressable>
                </View>

                {/* Row 3: Crisp SF Bullet / Numbered / Quote + Distinct Left / Center / Right Alignment */}
                <View style={styles.fmtControlRow}>
                  <View style={[styles.fmtPillCard, { flex: 1, backgroundColor: theme.sheetCard, paddingHorizontal: 6 }]}>
                    <Pressable onPress={() => execComposeCmd('insertUnorderedList')} style={styles.fmtIconHit}>
                      <SfMailIcon name="list-outline" size={19} color={theme.textPrimary} />
                    </Pressable>
                    <Pressable onPress={() => execComposeCmd('insertOrderedList')} style={styles.fmtIconHit}>
                      <SfMailIcon name="list-numbered-outline" size={19} color={theme.textPrimary} />
                    </Pressable>
                    <Pressable onPress={() => execComposeCmd('formatBlock', 'BLOCKQUOTE')} style={styles.fmtIconHit}>
                      <SfMailIcon name="quote-outline" size={19} color={theme.textPrimary} />
                    </Pressable>
                  </View>

                  <View style={[styles.fmtPillCard, { flex: 1.2, backgroundColor: theme.sheetCard, paddingHorizontal: 5, gap: 4 }]}>
                    {(['left', 'center', 'right'] as const).map((al) => (
                      <Pressable
                        key={al}
                        onPress={() => {
                          setFmtAlign(al);
                          execComposeCmd(
                            al === 'left'
                              ? 'justifyLeft'
                              : al === 'center'
                                ? 'justifyCenter'
                                : 'justifyRight'
                          );
                        }}
                        style={[
                          styles.alignHit,
                          fmtAlign === al && { backgroundColor: theme.accentBlue },
                        ]}
                      >
                        <SfMailIcon
                          name={
                            al === 'left'
                              ? 'reorder-three-outline'
                              : al === 'center'
                                ? 'menu-outline'
                                : 'filter-outline'
                          }
                          size={17}
                          color={fmtAlign === al ? '#FFFFFF' : theme.textPrimary}
                        />
                      </Pressable>
                    ))}
                  </View>
                </View>
              </View>
            )}
          </Animated.View>
        )}

        {/* Authentic iOS Liquid Glass From Account Picker Popover */}
        <IosGlassPopover
          visible={showFromPicker}
          theme={theme}
          title="Send From"
          subtitle="Choose which email account sends this message."
          centered
          alignLeft
          onClose={() => setShowFromPicker(false)}
          items={accounts.map((acc) => ({
            id: acc.id,
            label: getAccountMailboxTitle(acc, accounts),
            subtitle: acc.email,
            icon: acc.id === draft.accountId ? 'checkmark' : undefined,
            primary: acc.id === draft.accountId,
            onPress: () => {
              onChangeDraft({ ...draft, accountId: acc.id, updatedAt: Date.now() });
            },
          }))}
        />

        {/* In-App Card-Sheet Media, Document & Recent Mail Picker */}
        <MailAttachmentPickerSheet
          visible={pickerSheetTab !== null}
          initialTab={pickerSheetTab ?? 'media'}
          existingBytes={existingAttBytes}
          theme={theme}
          onAttach={(added) => {
            const cur = latestDraftRef.current ?? draft;
            const next = {
              ...cur,
              attachments: [...cur.attachments, ...added],
              updatedAt: Date.now(),
            };
            latestDraftRef.current = next;
            onChangeDraft(next);
          }}
          onAttachPending={handleAttachPending}
          onClose={() => setPickerSheetTab(null)}
        />

        {/* In-App Preview for Attached Images & Documents directly from Compose */}
        <AttachmentViewerModal
          visible={previewAttachment !== null}
          attachment={
            previewAttachment
              ? ({
                  id: previewAttachment.id,
                  messageId: draft.id,
                  accountId: draft.accountId,
                  partIndex: 0,
                  fileName: previewAttachment.fileName,
                  mimeType: previewAttachment.mimeType,
                  sizeBytes: previewAttachment.sizeBytes,
                  contentId: '',
                  isInline: false,
                  localPath: previewAttachment.uri,
                  downloaded: true,
                } as MailAttachment)
              : null
          }
          localUri={previewAttachment?.uri ?? null}
          theme={theme}
          onClose={() => setPreviewAttachment(null)}
        />

        {/* Draft Close Floating Glass Popover */}
        <IosGlassPopover
          visible={showDraftClosePopover}
          theme={theme}
          groupId="mail_compose"
          anchorTop={8}
          anchorLeft={14}
          compactWidth={198}
          alignLeft
          onClose={() => setShowDraftClosePopover(false)}
          items={[
            {
              id: 'delete',
              label: 'Delete Draft',
              destructive: true,
              onPress: () => onDiscard(draft.id),
            },
            {
              id: 'save',
              label: 'Save Draft',
              onPress: () => { const latest = flushLocalSubjectNow() ?? draft; onSaveDraftAndClose(latest); },
            },
            {
              id: 'minimize',
              label: 'Minimize Draft',
              onPress: () => { flushLocalSubjectNow(); onMinimize(); },
            },
          ]}
        />

        {/* Paperclip Option C Liquid Glass Attach Menu */}
        <IosGlassPopover
          visible={showAttachMenu}
          theme={theme}
          groupId="mail_compose"
          anchorBottom={62}
          anchorLeft={14}
          compactWidth={206}
          alignLeft
          onClose={() => setShowAttachMenu(false)}
          items={[
            {
              id: 'attach_photo',
              label: 'Photo & Video',
              icon: 'images-outline',
              onPress: () => setPickerSheetTab('media'),
            },
            {
              id: 'attach_camera',
              label: 'Take Photo',
              icon: 'camera-outline',
              onPress: () => void handleDirectCameraCapture(),
            },
            {
              id: 'attach_file',
              label: 'Attach File',
              icon: 'document-text-outline',
              onPress: () => setPickerSheetTab('documents'),
            },
          ]}
        />

        {/* OfficeMail-Style Pre-Send Smart Warning Popover (Missing Attachment / Empty Subject) */}
        <IosGlassPopover
          visible={preSendWarn !== null}
          theme={theme}
          groupId="mail_compose"
          centered
          pillLayout
          title={preSendWarn?.kind === 'missing_attachment' ? 'Missing Attachment?' : 'No Subject'}
          subtitle={
            preSendWarn?.kind === 'missing_attachment'
              ? 'You mentioned an attachment, but no files are attached.'
              : 'This message has no subject. Do you want to send it anyway?'
          }
          onClose={() => setPreSendWarn(null)}
          items={
            preSendWarn?.kind === 'missing_attachment'
              ? [
                  {
                    id: 'add_att',
                    label: 'Add Attachment',
                    primary: true,
                    onPress: () => setShowAttachMenu(true),
                  },
                  {
                    id: 'send_anyway_att',
                    label: 'Send Anyway',
                    onPress: () => {
                      const sched = preSendWarn.scheduledAtMs;
                      setTimeout(() => dispatchSendWithSmartChecks(sched, { skipAttachmentCheck: true }), 80);
                    },
                  },
                  { id: 'cancel_att', label: 'Cancel', onPress: () => {} },
                ]
              : [
                  {
                    id: 'add_subj',
                    label: 'Add Subject',
                    primary: true,
                    onPress: () => {
                      setTimeout(() => subjectInputRef.current?.focus(), 120);
                    },
                  },
                  {
                    id: 'send_anyway_subj',
                    label: 'Send Anyway',
                    onPress: () => {
                      if (preSendWarn) {
                        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                        onSend(preSendWarn.draftToSend, preSendWarn.scheduledAtMs);
                      }
                    },
                  },
                ]
          }
        />

        {/* Message Options Liquid Glass Popover (Schedule email · Priority · Sensitivity) */}
        <IosGlassPopover
          visible={showMessageOptionsMenu}
          theme={theme}
          groupId="mail_compose"
          anchorBottom={62}
          anchorRight={14}
          compactWidth={246}
          alignLeft
          title="Message Options"
          onClose={() => setShowMessageOptionsMenu(false)}
          items={[
            {
              id: 'opt_schedule',
              label: 'Schedule email',
              subtitle: scheduledAtMs !== null ? formatScheduleChipLabel(scheduledAtMs) : 'Off',
              icon: 'time-outline',
              primary: scheduledAtMs !== null,
              onPress: () => setTimeout(() => setShowSendLaterModal(true), 90),
            },
            {
              id: 'opt_priority',
              label: 'Priority',
              subtitle: formatPriorityLabel(draft.priority),
              icon: 'flag',
              destructive: draft.priority === 'high',
              primary: draft.priority === 'low',
              onPress: () => setTimeout(() => setShowPriorityMenu(true), 90),
            },
            {
              id: 'opt_sensitivity',
              label: 'Sensitivity',
              subtitle: formatSensitivityLabel(draft.sensitivity),
              icon: 'alert-circle',
              primary: Boolean(draft.sensitivity && draft.sensitivity !== 'normal'),
              onPress: () => setTimeout(() => setShowSensitivityMenu(true), 90),
            },
          ]}
        />

        {/* Schedule Email Glass Popover */}
        <IosGlassPopover
          visible={showSendLaterModal}
          theme={theme}
          title="Schedule Email"
          subtitle={
            scheduledAtMs !== null
              ? `Scheduled for ${formatScheduleChipLabel(scheduledAtMs)}`
              : 'Choose when this email should be sent.'
          }
          centered
          alignLeft
          onClose={() => setShowSendLaterModal(false)}
          items={[
            ...(scheduledAtMs !== null
              ? [
                  {
                    id: 'sched_off',
                    label: 'Turn Off Schedule',
                    subtitle: 'Send immediately when you tap Send',
                    icon: 'close' as const,
                    destructive: true,
                    onPress: () => setScheduledAtMs(null),
                  },
                ]
              : []),
            {
              id: '1h',
              label: 'In 1 Hour',
              subtitle: formatScheduleChipLabel(computeSchedulePreset('1h')),
              icon: 'time-outline' as const,
              primary: true,
              onPress: () => setScheduledAtMs(computeSchedulePreset('1h')),
            },
            {
              id: 'tonight',
              label: 'Tonight (9:00 PM)',
              subtitle: formatScheduleChipLabel(computeSchedulePreset('tonight')),
              icon: 'moon-outline' as const,
              primary: true,
              onPress: () => setScheduledAtMs(computeSchedulePreset('tonight')),
            },
            {
              id: 'tomorrow',
              label: 'Tomorrow (8:00 AM)',
              subtitle: formatScheduleChipLabel(computeSchedulePreset('tomorrow')),
              icon: 'sunny-outline' as const,
              primary: true,
              onPress: () => setScheduledAtMs(computeSchedulePreset('tomorrow')),
            },
            {
              id: 'monday',
              label: 'Next Monday (8:00 AM)',
              subtitle: formatScheduleChipLabel(computeSchedulePreset('monday')),
              icon: 'calendar-outline' as const,
              primary: true,
              onPress: () => setScheduledAtMs(computeSchedulePreset('monday')),
            },
            {
              id: 'custom_reel',
              label: 'Pick Custom Date & Time…',
              subtitle: 'Open 3D Glass Date Reel',
              icon: 'time-outline' as const,
              primary: true,
              onPress: () => setTimeout(() => setShowCustomScheduleReel(true), 90),
            },
          ]}
        />

        {/* Priority Picker Glass Popover */}
        <IosGlassPopover
          visible={showPriorityMenu}
          theme={theme}
          title="Priority"
          subtitle="Set importance level for recipients."
          centered
          alignLeft
          onClose={() => setShowPriorityMenu(false)}
          items={(
            [
              { id: 'high', label: 'High', subtitle: 'Marks email as High Importance / Urgent' },
              { id: 'normal', label: 'Normal', subtitle: 'Standard delivery priority' },
              { id: 'low', label: 'Low', subtitle: 'Marks email as Low Importance' },
            ] as const
          ).map((opt) => {
            const active = (draft.priority ?? 'normal') === opt.id;
            return {
              id: `prio_${opt.id}`,
              label: opt.label,
              subtitle: opt.subtitle,
              icon: active ? ('checkmark' as const) : undefined,
              destructive: opt.id === 'high' && active,
              primary: active && opt.id !== 'high',
              onPress: () => {
                onChangeDraft({ ...draft, priority: opt.id, updatedAt: Date.now() });
              },
            };
          })}
        />

        {/* Sensitivity Picker Glass Popover */}
        <IosGlassPopover
          visible={showSensitivityMenu}
          theme={theme}
          title="Sensitivity"
          subtitle="Adds standard Sensitivity header to this email."
          centered
          alignLeft
          onClose={() => setShowSensitivityMenu(false)}
          items={(
            [
              { id: 'normal', label: 'Normal', subtitle: 'Default sensitivity' },
              { id: 'personal', label: 'Personal', subtitle: 'Intended for recipient personally' },
              { id: 'private', label: 'Private', subtitle: 'Private — do not forward or share' },
              { id: 'confidential', label: 'Confidential', subtitle: 'Company-Confidential header' },
            ] as const
          ).map((opt) => {
            const active = (draft.sensitivity ?? 'normal') === opt.id;
            return {
              id: `sens_${opt.id}`,
              label: opt.label,
              subtitle: opt.subtitle,
              icon: active ? ('checkmark' as const) : undefined,
              primary: active,
              onPress: () => {
                onChangeDraft({ ...draft, sensitivity: opt.id, updatedAt: Date.now() });
              },
            };
          })}
        />

        <IosGlassPopover
          visible={missingRecipientAlert}
          theme={theme}
          title="No Recipients"
          subtitle="Please enter at least one email address in the To field."
          centered
          pillLayout
          onClose={() => setMissingRecipientAlert(false)}
          items={[{ id: 'ok', label: 'OK', primary: true, onPress: () => {} }]}
        />

        <IosGlassPopover
          visible={composeNotice !== null}
          theme={theme}
          title={composeNotice?.title}
          subtitle={composeNotice?.subtitle}
          centered
          pillLayout
          onClose={() => setComposeNotice(null)}
          items={[{ id: 'ok', label: 'OK', primary: true, onPress: () => {} }]}
        />
      </KeyboardAvoidingView>
    </IosCardSheet>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  headerRow: {
    height: 48,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  headerTitle: {
    flex: 1,
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: -0.3,
    textAlign: 'center',
    includeFontPadding: false,
  },
  pinnedFieldsWrap: {
    flexShrink: 0,
  },
  fieldRow: {
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 5,
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  fieldLabel: { fontSize: 14.5, fontWeight: '400', includeFontPadding: false },
  chipsWrap: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  recipientChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  chipText: { fontSize: 13, fontWeight: '500', includeFontPadding: false },
  chipInput: { flex: 1, minWidth: 110, fontSize: 15, paddingVertical: 3, includeFontPadding: false },
  fromSummary: { flex: 1, fontSize: 14.5 },
  fromList: { paddingHorizontal: 14 },
  fromOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  floatingSuggestOuter: {
    position: 'absolute',
    left: 12,
    right: 12,
    zIndex: 55,
    borderRadius: 20,
  },
  floatingSuggestCard: {
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  autocompleteBox: {
    maxHeight: 224,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  suggestRow: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  suggestName: { fontSize: 14.5, fontWeight: '600' },
  suggestEmail: { fontSize: 12.5, marginTop: 1 },
  subjectInput: { flex: 1, fontSize: 15.5, fontWeight: '600', paddingVertical: 3 },
  msgOptStrip: { paddingHorizontal: 14, paddingTop: 7, paddingBottom: 3, gap: 7 },
  msgOptChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  msgOptChipMain: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  msgOptChipText: { fontSize: 12, fontWeight: '600', includeFontPadding: false },
  optActiveDot: {
    position: 'absolute',
    top: -2,
    right: -3,
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  attachRow: { paddingHorizontal: 14, paddingVertical: 8, gap: 8 },
  attachPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  attachThumb: { width: 28, height: 28, borderRadius: 6 },
  attachName: { fontSize: 12.5, fontWeight: '600' },
  editorFlex: {
    flex: 1,
    minHeight: 120,
  },
  accessoryOuter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: 8,
  },
  accessoryPillCompact: {
    height: 42,
    paddingHorizontal: 5,
  },
  accessoryContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 0,
  },
  accBtn: {
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fmtIconHit: {
    flex: 1,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 9,
  },
  colorWheelHit: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fontMenuCard: {
    borderRadius: 16,
    overflow: 'hidden',
  },
  fontMenuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  fontMenuLabel: {
    fontSize: 15.5,
    includeFontPadding: false,
  },
  aaLabel: { fontSize: 15.5, fontWeight: '700', includeFontPadding: false },
  formatDrawer: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 14,
  },
  formatDrawerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  formatDrawerTitle: { fontSize: 16, fontWeight: '600' },
  fmtCloseCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  formatRowsWrap: { gap: 10 },
  fmtSegmentRow: {
    flexDirection: 'row',
    borderRadius: 14,
    padding: 3,
    gap: 4,
  },
  fmtSegBtn: {
    flex: 1,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fmtSegText: { fontSize: 16 },
  fmtControlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  fmtPillCard: {
    height: 40,
    borderRadius: 14,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  fmtPillText: { fontSize: 14, fontWeight: '500', flex: 1, includeFontPadding: false },
  stepperHit: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperText: { fontSize: 18, fontWeight: '600' },
  colorWheelBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 3,
  },
  alignHit: {
    flex: 1,
    height: 30,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  colorGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    justifyContent: 'space-between',
  },
  wtUndoPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    height: 28,
    borderRadius: 14,
  },
  wtInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    paddingLeft: 12,
    paddingRight: 6,
    height: 42,
    marginBottom: 10,
    gap: 8,
  },
  wtInput: {
    flex: 1,
    fontSize: 14.5,
    paddingVertical: 0,
    includeFontPadding: false,
  },
  wtSendBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wtGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  wtChip: {
    width: '31.5%',
    height: 38,
    borderRadius: 12,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  wtDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  wtChipText: {
    fontSize: 13,
    fontWeight: '600',
    includeFontPadding: false,
  },
  colorSwatch: {
    width: '11%',
    aspectRatio: 1,
    borderRadius: 8,
  },
});



