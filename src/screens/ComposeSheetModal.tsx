import React, { type ComponentRef, useEffect, useMemo, useRef, useState } from 'react';
import {
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Crypto from 'expo-crypto';
import * as Haptics from 'expo-haptics';
import type { SharedValue } from 'react-native-reanimated';
import { WebView } from 'react-native-webview';
import { AppleGlassCapsule, AppleGlassCircleButton } from '../components/AppleMailGlass';
import { IosCardSheet } from '../components/IosCardSheet';
import { IosGlassPopover } from '../components/IosGlassPopover';
import {
  MailAttachmentPickerSheet,
  type PickerInitialTab,
} from '../components/MailAttachmentPickerSheet';
import { normalizeSignatureToHtml } from '../components/RichSignatureEditor';
import { SenderAvatar } from '../components/SenderAvatar';
import {
  searchSyncedDeviceContacts,
  syncDeviceContactsCache,
} from '../services/contactAvatarService';
import { getRecentRecipients } from '../db/phase3Db';
import { SF_FONT, type MailThemeTokens } from '../theme/tokens';
import type {
  ComposeAttachment,
  ComposeDraft,
  EmailParticipant,
  MailAccount,
} from '../types/mail';
import { formatBytes } from '../utils/fsBridge';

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
  { id: 'default', label: 'Default Font', css: '-apple-system, BlinkMacSystemFont, sans-serif' },
  { id: 'sans', label: 'Helvetica Neue', css: '"Helvetica Neue", Arial, sans-serif' },
  { id: 'serif', label: 'Georgia', css: 'Georgia, serif' },
  { id: 'mono', label: 'Courier New', css: '"Courier New", monospace' },
] as const;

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
  #compose-body {
    min-height: 120px;
    padding: 14px 16px 12px 16px;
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
    max-width: 260px;
    height: auto;
    display: block;
    margin-top: 6px;
    border-radius: 4px;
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

    bodyEl.innerHTML = ${JSON.stringify(bodySeed)};
    var initSig = ${JSON.stringify(normalizeSignatureToHtml(signatureHtml))};
    sigEl.innerHTML = initSig;
    sanitizeBrokenImages(sigEl);
    if (!initSig) sigEl.classList.add('hidden');

    var initQuote = ${JSON.stringify(quotedHtml || '')};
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

    document.addEventListener('selectionchange', saveSelection);
    bodyEl.addEventListener('input', function() { saveSelection(); emitState(); });
    bodyEl.addEventListener('keyup', function() { saveSelection(); emitState(); });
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
  const webRef = useRef<ComponentRef<typeof WebView> | null>(null);

  const [toInput, setToInput] = useState('');
  const [ccInput, setCcInput] = useState('');
  const [bccInput, setBccInput] = useState('');
  const [showCcBcc, setShowCcBcc] = useState(false);
  const [activeField, setActiveField] = useState<ActiveRecipientField>(null);
  const [suggestions, setSuggestions] = useState<EmailParticipant[]>([]);
  const [contactsReadyTick, setContactsReadyTick] = useState(0);
  const [showFromPicker, setShowFromPicker] = useState(false);
  const [showFormatBar, setShowFormatBar] = useState(false);
  const [showColorPalette, setShowColorPalette] = useState(false);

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
  const [showDraftClosePopover, setShowDraftClosePopover] = useState(false);
  const [missingRecipientAlert, setMissingRecipientAlert] = useState(false);
  const [composeNotice, setComposeNotice] = useState<{ title: string; subtitle: string } | null>(null);
  const [pickerSheetTab, setPickerSheetTab] = useState<PickerInitialTab | null>(null);

  const isDark = theme.mode === 'dark';

  const activeAccount = useMemo(
    () => accounts.find((a) => a.id === draft?.accountId) ?? accounts[0] ?? null,
    [accounts, draft?.accountId]
  );

  // Reset transient UI state whenever switching draft or closing
  useEffect(() => {
    if (!visible) {
      setShowFormatBar(false);
      setShowColorPalette(false);
      setShowCcBcc(false);
      setShowFromPicker(false);
      setPickerSheetTab(null);
      return;
    }
    if (draft && (draft.cc.length > 0 || draft.bcc.length > 0)) {
      setShowCcBcc(true);
    }
  }, [visible, draft?.id]);

  // Live-update signature inside Compose WebView whenever account or saved signature changes!
  useEffect(() => {
    if (!visible || !activeAccount) return;
    const normSig = normalizeSignatureToHtml(activeAccount.signatureHtml || '');
    webRef.current?.injectJavaScript(
      `window.__composeSetSignature && window.__composeSetSignature(${JSON.stringify(normSig)}); true;`
    );
  }, [visible, activeAccount?.id, activeAccount?.signatureHtml]);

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
      const recents = await getRecentRecipients(term, 12);

      const seen = new Set<string>();
      const merged: EmailParticipant[] = [];
      // Device Contacts first (by name or email), then memorized past email senders/recipients!
      for (const item of [...fromContacts, ...recents]) {
        const key = item.email.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          merged.push({ name: item.name, email: key });
        }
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

  const commitRecipient = (field: 'to' | 'cc' | 'bcc', rawEmail: string) => {
    const clean = rawEmail.replace(/[,;\s]+/g, '').trim();
    if (!clean) return;
    const current = draft[field];
    if (!current.includes(clean)) {
      onChangeDraft({ ...draft, [field]: [...current, clean], updatedAt: Date.now() });
    }
    if (field === 'to') setToInput('');
    if (field === 'cc') setCcInput('');
    if (field === 'bcc') setBccInput('');
    setSuggestions([]);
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
    const arg = val !== undefined ? JSON.stringify(val) : 'undefined';
    webRef.current?.injectJavaScript(
      `window.__composeExec && window.__composeExec(${JSON.stringify(cmd)}, ${arg}); true;`
    );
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

    return {
      ...draft,
      to: finalTo,
      cc: finalCc,
      bcc: finalBcc,
      updatedAt: Date.now(),
    };
  };

  const handleCloseAction = () => {
    const hasContent =
      draft.to.length > 0 ||
      toInput.trim().length > 0 ||
      draft.subject.trim().length > 0 ||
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
      onDismiss={onMinimize}
    >
      <KeyboardAvoidingView
        style={[styles.root, { backgroundColor: theme.sheetSurface }]}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'android' ? 48 : 0}
      >
        {/* Top 3D Liquid Glass Header (`✕` circle + Title + Tinted Blue `↑` Send circle) */}
        <View style={styles.headerRow}>
          <AppleGlassCircleButton
            theme={theme}
            useNativeBackdrop={false}
            size={36}
            onPress={handleCloseAction}
          >
            <Ionicons name="close" size={21.5} color={theme.textPrimary} />
          </AppleGlassCircleButton>

          <Text
            numberOfLines={1}
            style={[
              styles.headerTitle,
              { color: theme.textPrimary, fontFamily: SF_FONT.displayBold },
            ]}
          >
            {draft.subject.trim() || 'New Message'}
          </Text>

          <AppleGlassCircleButton
            theme={theme}
            useNativeBackdrop={false}
            size={36}
            active={canSend}
            onPress={() => {
              const finalDraft = prepareFinalDraft();
              if (finalDraft) {
                void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                onSend(finalDraft, null);
              }
            }}
            onLongPress={() => {
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              setShowSendLaterModal(true);
            }}
          >
            <Ionicons
              name="arrow-up"
              size={19}
              color={canSend ? '#FFFFFF' : theme.textTertiary}
            />
          </AppleGlassCircleButton>
        </View>

        {/* PINNED Recipient & Subject Header Block (To: NEVER scrolls out of sight!) */}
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
                  <Text style={[styles.chipText, { color: theme.accentBlue, fontFamily: SF_FONT.medium }]}>
                    {addr}
                  </Text>
                  <Ionicons name="close" size={13} color={theme.accentBlue} />
                </Pressable>
              ))}
              <TextInput
                value={toInput}
                onFocus={() => setActiveField('to')}
                onChangeText={(txt) => {
                  if (txt.endsWith(',') || txt.endsWith(' ')) {
                    commitRecipient('to', txt);
                  } else {
                    setToInput(txt);
                  }
                }}
                onSubmitEditing={() => commitRecipient('to', toInput)}
                placeholder=""
                placeholderTextColor={theme.textTertiary}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                style={[styles.chipInput, { color: theme.textPrimary, fontFamily: SF_FONT.regular }]}
              />
            </View>
          </View>

          {/* Collapsible Cc/Bcc + From Switcher (bounded height so To: stays pinned!) */}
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
            <ScrollView
              overScrollMode="never"
              style={{ maxHeight: 158 }}
              keyboardShouldPersistTaps="handled"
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
                      <Text style={[styles.chipText, { color: theme.accentBlue }]}>{addr}</Text>
                      <Ionicons name="close" size={13} color={theme.accentBlue} />
                    </Pressable>
                  ))}
                  <TextInput
                    value={ccInput}
                    onFocus={() => setActiveField('cc')}
                    onChangeText={(txt) => {
                      if (txt.endsWith(',') || txt.endsWith(' ')) commitRecipient('cc', txt);
                      else setCcInput(txt);
                    }}
                    onSubmitEditing={() => commitRecipient('cc', ccInput)}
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
                      <Text style={[styles.chipText, { color: theme.accentBlue }]}>{addr}</Text>
                      <Ionicons name="close" size={13} color={theme.accentBlue} />
                    </Pressable>
                  ))}
                  <TextInput
                    value={bccInput}
                    onFocus={() => setActiveField('bcc')}
                    onChangeText={(txt) => {
                      if (txt.endsWith(',') || txt.endsWith(' ')) commitRecipient('bcc', txt);
                      else setBccInput(txt);
                    }}
                    onSubmitEditing={() => commitRecipient('bcc', bccInput)}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoCorrect={false}
                    style={[styles.chipInput, { color: theme.textPrimary }]}
                  />
                </View>
              </View>

              <Pressable
                onPress={() => setShowFromPicker((v) => !v)}
                style={[styles.fieldRow, { borderBottomColor: theme.separator }]}
              >
                <Text style={[styles.fieldLabel, { color: theme.textSecondary, fontFamily: SF_FONT.regular }]}>
                  From:
                </Text>
                <Text numberOfLines={1} style={[styles.fromSummary, { color: theme.accentBlue, fontFamily: SF_FONT.medium }]}>
                  {activeAccount?.email ?? 'Select Account'} ▾
                </Text>
              </Pressable>

              {showFromPicker && (
                <View style={[styles.fromList, { backgroundColor: theme.sheetCard }]}>
                  {accounts.map((acc) => (
                    <Pressable
                      key={acc.id}
                      onPress={() => {
                        void Haptics.selectionAsync();
                        onChangeDraft({ ...draft, accountId: acc.id, updatedAt: Date.now() });
                        setShowFromPicker(false);
                      }}
                      style={[styles.fromOption, { borderBottomColor: theme.separator }]}
                    >
                      <Text style={{ color: theme.textPrimary, fontWeight: '600', fontFamily: SF_FONT.medium }}>
                        {acc.email}
                      </Text>
                      {acc.id === draft.accountId && (
                        <Ionicons name="checkmark" size={18} color={theme.accentBlue} />
                      )}
                    </Pressable>
                  ))}
                </View>
              )}
            </ScrollView>
          )}

          {/* Recipient Autocomplete Suggestions */}
          {suggestions.length > 0 && activeField && (
            <ScrollView
              overScrollMode="never"
              keyboardShouldPersistTaps="always"
              style={[styles.autocompleteBox, { backgroundColor: theme.sheetCard, borderColor: theme.separator }]}
            >
              {suggestions.map((s) => (
                <Pressable
                  key={s.email}
                  onPress={() => commitRecipient(activeField, s.email)}
                  style={[styles.suggestRow, { borderBottomColor: theme.separator, flexDirection: 'row', alignItems: 'center', gap: 10 }]}
                >
                  <SenderAvatar email={s.email} name={s.name} size={32} />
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
          )}

          {/* Clean Subject Row (NO ugly duplicate "Subject: Subject" text!) */}
          <View style={[styles.fieldRow, { borderBottomColor: theme.separator }]}>
            <Text style={[styles.fieldLabel, { color: theme.textSecondary, fontFamily: SF_FONT.regular }]}>
              Subject:
            </Text>
            <TextInput
              value={draft.subject}
              onFocus={() => setActiveField(null)}
              onChangeText={(subject) =>
                onChangeDraft({ ...draft, subject, updatedAt: Date.now() })
              }
              placeholder=""
              placeholderTextColor={theme.textTertiary}
              style={[styles.subjectInput, { color: theme.textPrimary, fontFamily: SF_FONT.semibold }]}
            />
          </View>

          {/* Compact Staged Attachments Strip */}
          {draft.attachments.length > 0 && (
            <ScrollView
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
                  {att.isImage ? (
                    <Image source={{ uri: att.uri }} style={styles.attachThumb} />
                  ) : (
                    <Ionicons name="document-text-outline" size={17} color={theme.accentBlue} />
                  )}
                  <View style={{ maxWidth: 132 }}>
                    <Text numberOfLines={1} style={[styles.attachName, { color: theme.textPrimary, fontFamily: SF_FONT.medium }]}>
                      {att.fileName}
                    </Text>
                    <Text style={{ fontSize: 10.5, color: theme.textSecondary }}>
                      {formatBytes(att.sizeBytes)}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() =>
                      onChangeDraft({
                        ...draft,
                        attachments: draft.attachments.filter((a) => a.id !== att.id),
                        updatedAt: Date.now(),
                      })
                    }
                    hitSlop={6}
                  >
                    <Ionicons name="close-circle" size={17} color={theme.textTertiary} />
                  </Pressable>
                </View>
              ))}
            </ScrollView>
          )}
        </View>

        {/* True WYSIWYG Rich HTML Body + Live Corporate Signature (with Logo!) + Quoted Reply/Forward */}
        <View style={styles.editorFlex}>
          <WebView
            ref={webRef}
            originWhitelist={['*']}
            source={{ html: editorInitialHtml }}
            javaScriptEnabled
            hideKeyboardAccessoryView
            style={{ flex: 1, backgroundColor: theme.sheetSurface }}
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
        </View>

        {/* Floating 3D Liquid Glass Accessory Toolbar (ALWAYS glued above keyboard, NEVER buried!) */}
        <View style={styles.accessoryOuter}>
          <AppleGlassCapsule
            theme={theme}
            useNativeBackdrop={false}
            borderRadius={22}
            style={styles.accessoryPill}
            contentStyle={styles.accessoryContent}
          >
            <Pressable
              onPress={() => {
                void Haptics.selectionAsync();
                if (!showFormatBar) Keyboard.dismiss();
                setShowColorPalette(false);
                setShowFormatBar((v) => !v);
              }}
              style={[
                styles.accBtn,
                showFormatBar && { backgroundColor: 'rgba(10,132,255,0.18)' },
              ]}
            >
              <Text style={[styles.aaLabel, { color: theme.accentBlue, fontFamily: SF_FONT.semibold }]}>
                Aa
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                void Haptics.selectionAsync();
                Keyboard.dismiss();
                setPickerSheetTab('media');
              }}
              style={styles.accBtn}
            >
              <Ionicons name="images-outline" size={20} color={theme.accentBlue} />
            </Pressable>

            <Pressable onPress={() => { void Haptics.selectionAsync(); Keyboard.dismiss(); setPickerSheetTab('media'); }} style={styles.accBtn}>
              <Ionicons name="camera-outline" size={20} color={theme.accentBlue} />
            </Pressable>

            <Pressable
              onPress={() => {
                void Haptics.selectionAsync();
                Keyboard.dismiss();
                setPickerSheetTab('documents');
              }}
              style={styles.accBtn}
            >
              <Ionicons name="attach" size={21} color={theme.accentBlue} />
            </Pressable>

            <View style={{ flex: 1 }} />

            <Pressable
              onPress={() => {
                void Haptics.selectionAsync();
                setShowSendLaterModal(true);
              }}
              style={styles.accBtn}
            >
              <Ionicons name="time-outline" size={20} color={theme.accentBlue} />
            </Pressable>

            <Pressable onPress={onMinimize} style={styles.accBtn}>
              <Ionicons name="chevron-down" size={20} color={theme.textSecondary} />
            </Pressable>
          </AppleGlassCapsule>
        </View>

        {/* Exact iOS 26/27 Selection-Aware Format Drawer */}
        {showFormatBar && (
          <View
            style={[
              styles.formatDrawer,
              {
                backgroundColor: theme.sheetGrouped,
                borderTopColor: theme.separator,
              },
            ]}
          >
            <View style={styles.formatDrawerTop}>
              <Text
                style={[
                  styles.formatDrawerTitle,
                  { color: theme.textPrimary, fontFamily: SF_FONT.semibold },
                ]}
              >
                {showColorPalette ? 'Text Color' : 'Format'}
              </Text>
              <Pressable
                onPress={() => {
                  if (showColorPalette) setShowColorPalette(false);
                  else setShowFormatBar(false);
                }}
                style={[styles.fmtCloseCircle, { backgroundColor: circleBg }]}
              >
                <Ionicons name="close" size={16} color={theme.textPrimary} />
              </Pressable>
            </View>

            {showColorPalette ? (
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
                {/* Row 1: Segmented B | I | U | S (Selection-Only!) */}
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

                {/* Row 2: Font Picker + Size (- / +) + Color Wheel */}
                <View style={styles.fmtControlRow}>
                  <Pressable
                    onPress={() => {
                      const nextIdx = (fmtFontIdx + 1) % FONT_CHOICES.length;
                      setFmtFontIdx(nextIdx);
                      const choice = FONT_CHOICES[nextIdx] ?? FONT_CHOICES[0];
                      execComposeCmd('fontFamilyCss', choice.css);
                    }}
                    style={[styles.fmtPillCard, { flex: 1.5, backgroundColor: theme.sheetCard }]}
                  >
                    <Text
                      numberOfLines={1}
                      style={[styles.fmtPillText, { color: theme.textPrimary, fontFamily: SF_FONT.medium }]}
                    >
                      {FONT_CHOICES[fmtFontIdx]?.label ?? 'Default Font'}
                    </Text>
                    <Ionicons name="chevron-expand" size={14} color={theme.textSecondary} />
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
                    <Text style={{ fontSize: 12.5, color: theme.textSecondary }}>{fmtSize}</Text>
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
                    style={[
                      styles.colorWheelBtn,
                      {
                        backgroundColor: fmtColor ?? theme.accentBlue,
                        borderColor: theme.sheetCard,
                      },
                    ]}
                  />
                </View>

                {/* Row 3: Bullet List / Numbered List / Quote + Alignment */}
                <View style={styles.fmtControlRow}>
                  <View style={[styles.fmtPillCard, { flex: 1, backgroundColor: theme.sheetCard }]}>
                    <Pressable onPress={() => execComposeCmd('insertUnorderedList')} style={styles.stepperHit}>
                      <Ionicons name="list-outline" size={21} color={theme.textPrimary} />
                    </Pressable>
                    <Pressable onPress={() => execComposeCmd('insertOrderedList')} style={styles.stepperHit}>
                      <Text style={{ color: theme.textPrimary, fontSize: 13, fontWeight: '600' }}>1.</Text>
                    </Pressable>
                    <Pressable onPress={() => execComposeCmd('formatBlock', 'BLOCKQUOTE')} style={styles.stepperHit}>
                      <Text style={{ color: theme.textPrimary, fontSize: 15, fontWeight: '700' }}>”</Text>
                    </Pressable>
                  </View>

                  <View style={[styles.fmtPillCard, { flex: 1.2, backgroundColor: theme.sheetCard }]}>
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
                        <Ionicons
                          name={
                            al === 'left'
                              ? 'reorder-three-outline'
                              : al === 'center'
                                ? 'menu-outline'
                                : 'filter-outline'
                          }
                          size={16}
                          color={fmtAlign === al ? '#FFFFFF' : theme.textPrimary}
                        />
                      </Pressable>
                    ))}
                  </View>
                </View>
              </View>
            )}
          </View>
        )}

        {/* In-App Card-Sheet Media, Document & Recent Mail Picker */}
        <MailAttachmentPickerSheet
          visible={pickerSheetTab !== null}
          initialTab={pickerSheetTab ?? 'media'}
          existingBytes={existingAttBytes}
          theme={theme}
          onAttach={(added) => {
            onChangeDraft({
              ...draft,
              attachments: [...draft.attachments, ...added],
              updatedAt: Date.now(),
            });
          }}
          onClose={() => setPickerSheetTab(null)}
        />

        {/* Draft Close Floating Glass Popover */}
        <IosGlassPopover
          visible={showDraftClosePopover}
          theme={theme}
          anchorTop={104}
          anchorLeft={16}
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
              onPress: () => onSaveDraftAndClose(draft),
            },
            {
              id: 'minimize',
              label: 'Minimize Draft',
              onPress: onMinimize,
            },
          ]}
        />

        {/* Send Later Glass Popover */}
        <IosGlassPopover
          visible={showSendLaterModal}
          theme={theme}
          title="Send Later"
          centered
          onClose={() => setShowSendLaterModal(false)}
          items={[
            {
              id: '1h',
              label: 'Send in 1 Hour',
              icon: 'time-outline',
              primary: true,
              onPress: () => {
                const finalDraft = prepareFinalDraft();
                if (finalDraft) onSend(finalDraft, computeSchedulePreset('1h'));
              },
            },
            {
              id: 'tonight',
              label: 'Send Tonight (9:00 PM)',
              icon: 'moon-outline',
              primary: true,
              onPress: () => {
                const finalDraft = prepareFinalDraft();
                if (finalDraft) onSend(finalDraft, computeSchedulePreset('tonight'));
              },
            },
            {
              id: 'tomorrow',
              label: 'Send Tomorrow (8:00 AM)',
              icon: 'sunny-outline',
              primary: true,
              onPress: () => {
                const finalDraft = prepareFinalDraft();
                if (finalDraft) onSend(finalDraft, computeSchedulePreset('tomorrow'));
              },
            },
            {
              id: 'monday',
              label: 'Send Next Monday (8:00 AM)',
              icon: 'calendar-outline',
              primary: true,
              onPress: () => {
                const finalDraft = prepareFinalDraft();
                if (finalDraft) onSend(finalDraft, computeSchedulePreset('monday'));
              },
            },
          ]}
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
  fieldLabel: { fontSize: 14.5, fontWeight: '400' },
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
  chipText: { fontSize: 13, fontWeight: '500' },
  chipInput: { flex: 1, minWidth: 110, fontSize: 15, paddingVertical: 3 },
  fromSummary: { flex: 1, fontSize: 14.5 },
  fromList: { paddingHorizontal: 14 },
  fromOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  autocompleteBox: {
    maxHeight: 170,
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
    paddingHorizontal: 12,
    paddingTop: 6,
    paddingBottom: 8,
  },
  accessoryPill: {
    height: 44,
    paddingHorizontal: 8,
  },
  accessoryContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  accBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
  aaLabel: { fontSize: 15.5, fontWeight: '700' },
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
  fmtPillText: { fontSize: 14, fontWeight: '500', flex: 1 },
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
  colorSwatch: {
    width: '11%',
    aspectRatio: 1,
    borderRadius: 8,
  },
});


