import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import Animated, {
  Extrapolation,
  FadeIn,
  FadeOut,
  LinearTransition,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { LiquidGlassBackdrop } from '../../modules/liquid-glass';
import { AppleGlassCapsule, AppleGlassCircleButton } from '../components/AppleMailGlass';
import { ReaderLiquidBridgeDock } from '../components/LiquidGlassBridgeDock';
import { AttachmentViewerModal } from '../components/AttachmentViewerModal';
import { IosCardSheet } from '../components/IosCardSheet';
import { IosGlassPopover } from '../components/IosGlassPopover';
import { ProgressiveEdgeScrim } from '../components/ProgressiveEdgeScrim';
import { ContactCardSheetModal, type ContactCardTarget } from '../components/ContactCardSheetModal';
import { extractPhoneNumbersFromText } from '../services/contactAvatarService';
import { SenderAvatar } from '../components/SenderAvatar';
import { SfMailIcon } from '../components/SfMailIcons';
import { listAllAttachmentsForMessage } from '../db/database';
import { useMailStore } from '../store/mailStore';
import { queryThreadMessages } from '../db/phase3Db';
import {
  downloadAttachmentFile,
  fetchRawMessageSource,
} from '../services/mailDispatchService';
import { getCachedMessageBody, getCachedWebHeight, setCachedMessageBody, setCachedWebHeight } from '../services/mailMemoryCache';
import { loadMessageBodyCached } from '../services/syncEngine';
import {
  executeUnsubscribe,
  parseListUnsubscribe,
} from '../services/unsubscribeService';
import { APPLE_FLAG_COLORS, APPLE_MAIL_THEMES, SF_FONT, type MailThemeTokens } from '../theme/tokens';
import type { ComposeMode, MailAttachment, MailFolder, MailMessage } from '../types/mail';
import type { BrowserMode, ThreadOrderMode } from '../types/settings';
import { formatBytes } from '../utils/fsBridge';
import { cleanEmailSnippet, formatRecipientClean, formatSenderDisplayName } from '../utils/mailTextFormat';

interface Props {
  visible: boolean;
  initialMessage: MailMessage | null;
  theme: MailThemeTokens;
  blockRemoteDefault: boolean;
  askBeforeDeleting: boolean;
  accountFolders: MailFolder[];
  threadOrder: ThreadOrderMode;
  defaultBrowser: BrowserMode;
  hasPrevMessage: boolean;
  hasNextMessage: boolean;
  onNavigatePrev: () => void;
  onNavigateNext: () => void;
  onComposeNew: (toEmail?: string) => void;
  onMoveToFolder: (msg: MailMessage, folderFullName: string) => void;
  onCategorizeSender: (email: string, cat: 'primary' | 'transactions' | 'updates' | 'promotions') => void;
  onBlockSender: (email: string) => void;
  onClose: () => void;
  onReplyAction: (msg: MailMessage, mode: ComposeMode, attachments: MailAttachment[]) => void;
  onToggleSeen: (msg: MailMessage) => void;
  onToggleFlag: (msg: MailMessage) => void;
  onArchive: (msg: MailMessage) => void;
  onTrash: (msg: MailMessage) => void;
}

function isImageAttachment(att: MailAttachment): boolean {
  const mime = (att.mimeType || '').toLowerCase();
  return mime.startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp|heic)$/i.test(att.fileName || '');
}

/**
 * Strips known 1x1 tracking pixels & open-tracking beacons while preserving
 * legitimate corporate banners, flyers, and visual email imagery!
 */
function stripTrackingPixelsOnly(html: string): { cleaned: string; blockedCount: number } {
  let blockedCount = 0;
  const cleaned = html.replace(/<img\b[^>]*>/gi, (tag) => {
    const isTinyWidth = /\bwidth\s*=\s*["']?\s*[012]\s*(?:px)?["']?/i.test(tag);
    const isTinyHeight = /\bheight\s*=\s*["']?\s*[012]\s*(?:px)?["']?/i.test(tag);
    const isHidden = /display\s*:\s*none|visibility\s*:\s*hidden|opacity\s*:\s*0\b/i.test(tag);
    const isTrackerUrl =
      /src\s*=\s*["'][^"']*(?:\/open\?|\/track\/|\/pixel|\/beacon|mailtrack|sendgrid\.net\/wf\/open|list-manage\.com\/track|mandrillapp\.com\/track)/i.test(
        tag
      );
    if ((isTinyWidth && isTinyHeight) || isHidden || isTrackerUrl) {
      blockedCount += 1;
      return '';
    }
    return tag;
  });
  return { cleaned, blockedCount };
}

function buildReaderHtml(params: {
  msg: MailMessage;
  useDarkInversion: boolean;
  stripTrackers: boolean;
}): string {
  const { msg, useDarkInversion, stripTrackers } = params;
  let body = (msg.textHtml || '').trim();
  const isPlainOnly = !body;

  if (isPlainOnly) {
    const escaped = (msg.textPlain || msg.snippet || '(Empty message)')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/\n/g, '<br/>');
    body = `<div class="plain-text">${escaped}</div>`;
  } else {
    for (const [cid, dataUri] of Object.entries(msg.inlineImages || {})) {
      const cleanCid = cid.replace(/^<|>$/g, '');
      const escapedCid = cleanCid.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      body = body.replace(new RegExp(`cid:${escapedCid}`, 'gi'), dataUri);
    }
    if (stripTrackers) {
      body = stripTrackingPixelsOnly(body).cleaned;
    }
  }

  const csp =
    "default-src 'self' 'unsafe-inline' data: cid: file: https: http:; script-src 'unsafe-inline';";

  const themeCss = useDarkInversion
    ? `
      :root { color-scheme: dark; }
      html, body, #mymail-root {
        background: #000000 !important;
        color: #F2F2F7 !important;
      }
      blockquote {
        border-left-color: rgba(255,255,255,0.28) !important;
        color: #F2F2F7;
      }
      a { color: #4DA3FF !important; }
      hr { border: none; border-top: 1px solid rgba(255,255,255,0.16); }
    `
    : `
      :root { color-scheme: light; }
      html, body, #mymail-root {
        background: #FFFFFF !important;
        color: #1C1C1E !important;
      }
      a { color: #007AFF; }
    `;

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="${csp}" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=3.0, user-scalable=yes" />
<style>
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    width: 100%;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    font-size: 15.5px;
    line-height: 1.56;
    word-wrap: break-word;
    overflow-wrap: break-word;
    overflow-x: hidden;
    overflow-y: hidden;
  }
  #mymail-root {
    padding: 8px 14px 20px 14px;
    min-height: 60px;
    width: 100%;
  }
  img {
    max-width: 100%;
    height: auto;
    object-fit: contain;
  }
  pre { white-space: pre-wrap; overflow-x: auto; }
  .mymail-quote-btn {
    display: inline-block;
    margin: 10px 0 4px 0;
    padding: 3px 12px;
    border-radius: 999px;
    border: 1px solid rgba(128,128,128,0.45);
    background: rgba(128,128,128,0.16);
    color: inherit;
    font-size: 13px;
    font-weight: 700;
    letter-spacing: 2px;
    cursor: pointer;
  }
  .mymail-quote-hidden { display: none !important; }
  ${themeCss}
</style>
</head>
<body>
<div id="mymail-root">${body}</div>
<script>
  (function() {
    var lastH = 0;
    var root = document.getElementById('mymail-root');

    var IS_DARK = ${useDarkInversion ? 'true' : 'false'};

    function parseRgb(str) {
      if (!str || str === 'transparent' || str === 'rgba(0, 0, 0, 0)') return null;
      var m = str.match(/rgba?\\(\\s*(\\d+)[,\\s]+(\\d+)[,\\s]+(\\d+)(?:[,/\\s]+([\\d.]+))?\\s*\\)/i);
      if (!m) return null;
      if (m[4] !== undefined && parseFloat(m[4]) < 0.08) return null;
      return [parseInt(m[1], 10), parseInt(m[2], 10), parseInt(m[3], 10)];
    }

    function adaptDarkColors(scopeEl) {
      if (!IS_DARK || !root) return;
      try {
        var container = scopeEl || root;
        var all = container.querySelectorAll('*');
        for (var i = 0; i < all.length; i++) {
          var el = all[i];
          var tag = el.tagName;
          if (tag === 'IMG' || tag === 'SVG' || tag === 'PATH' || tag === 'SCRIPT' || tag === 'STYLE') continue;
          if (el.hasAttribute('bgcolor')) {
            el.removeAttribute('bgcolor');
          }
          if (tag === 'FONT' && el.hasAttribute('color')) {
            var fc = (el.getAttribute('color') || '').trim().toLowerCase();
            if (fc === 'black' || fc === '#000' || fc === '#000000' || fc === '#111' || fc === '#222' || fc === '#222222' || fc === '#333' || fc === '#333333') {
              el.removeAttribute('color');
            }
          }
          var cs = window.getComputedStyle(el);
          var bg = parseRgb(cs.backgroundColor);
          if (bg) {
            var bgLuma = 0.2126 * bg[0] + 0.7152 * bg[1] + 0.0722 * bg[2];
            if (bgLuma > 165) {
              el.style.setProperty('background-color', '#000000', 'important');
            } else if (bgLuma > 118) {
              el.style.setProperty('background-color', '#16161A', 'important');
            }
          }
          var fg = parseRgb(cs.color);
          if (fg) {
            var r = fg[0], g = fg[1], b = fg[2];
            var fgLuma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
            var sat = Math.max(r, g, b) - Math.min(r, g, b);
            if (fgLuma < 135) {
              if (sat < 48) {
                el.style.setProperty('color', '#F2F2F7', 'important');
              } else {
                // Brighten dark saturated corporate colors (Outlook navy #1F497D, dark red, dark green)
                var boost = Math.min(2.3, 175 / Math.max(fgLuma, 35));
                var nr = Math.min(255, Math.round(r * boost + 38));
                var ng = Math.min(255, Math.round(g * boost + 38));
                var nb = Math.min(255, Math.round(b * boost + 38));
                el.style.setProperty('color', 'rgb(' + nr + ',' + ng + ',' + nb + ')', 'important');
              }
            }
          }
          var bc = parseRgb(cs.borderTopColor);
          if (bc && (0.2126 * bc[0] + 0.7152 * bc[1] + 0.0722 * bc[2]) < 75) {
            el.style.setProperty('border-color', 'rgba(255,255,255,0.20)', 'important');
          }
        }
      } catch (e) {}
    }

    function collapseForwardedHeaders() {
      try {
        var blocks = root.querySelectorAll('div, p');
        for (var i = 0; i < blocks.length; i++) {
          var el = blocks[i];
          if (el.id === 'mymail-root' || el.closest('.mymail-quote-hidden')) continue;
          var txt = (el.textContent || '').trim();
          if (txt.length > 220 && /^From:/i.test(txt) && /Sent:/i.test(txt) && /To:/i.test(txt)) {
            if (el.querySelectorAll('img').length > 0) continue;
            el.classList.add('mymail-quote-hidden');
            var btn = document.createElement('button');
            btn.className = 'mymail-quote-btn';
            btn.textContent = '••• Forwarded Header';
            (function(targetEl, b) {
              b.onclick = function() {
                var showH = targetEl.classList.contains('mymail-quote-hidden');
                targetEl.classList.toggle('mymail-quote-hidden');
                if (showH) adaptDarkColors(targetEl);
                b.textContent = targetEl.classList.contains('mymail-quote-hidden') ? '••• Forwarded Header' : 'Hide Header';
                setTimeout(function() { scheduleMeasure(true); }, 40);
              };
            })(el, btn);
            el.parentNode.insertBefore(btn, el);
          }
        }
      } catch (e) {}
    }

    function collapseEmptySpacers() {
      try {
        // Collapse gigantic empty HTML spacer rows/cells (common in bank marketing emails like Axis Bank)
        var cells = root.querySelectorAll('td, tr, div');
        cells.forEach(function(el) {
          if (el.id === 'mymail-root') return;
          if (el.querySelector('img, svg, table, a, p, h1, h2, h3')) return;
          var txt = (el.textContent || '').replace(/[\\s\\u00A0\\u200B\\u200A]+/g, '');
          if (txt.length === 0) {
            var r = el.getBoundingClientRect();
            if (r.height > 72) {
              el.style.height = '12px';
              el.style.minHeight = '0px';
              el.style.paddingTop = '0px';
              el.style.paddingBottom = '0px';
              el.style.lineHeight = '12px';
            }
          }
        });
      } catch (e) {}
    }

    var fittedScale = 1;
    var fittedVw = 0;
    var rafPending = false;
    var readySent = false;

    function fitToViewportAndPostHeight(forceRefit) {
      if (!root) return;
      try {
        var vw = Math.max(window.innerWidth || document.documentElement.clientWidth || 360, 280);
        if (forceRefit || fittedVw !== vw) {
          fittedVw = vw;
          root.style.zoom = '1';
          root.style.width = '100%';
          var maxW = root.scrollWidth;
          var wideEls = root.querySelectorAll('table, img, div');
          for (var wi = 0; wi < wideEls.length; wi++) {
            var elW = wideEls[wi].scrollWidth;
            if (elW > maxW && elW < 2600) maxW = elW;
          }
          if (maxW > vw + 4) {
            fittedScale = Math.max(0.42, (vw - 2) / maxW);
            root.style.width = maxW + 'px';
            root.style.zoom = String(fittedScale);
          } else {
            fittedScale = 1;
          }
        }
      } catch (e) {}

      var rect = root.getBoundingClientRect();
      var visualH = Math.ceil(Math.max(rect.height || 0, document.body.scrollHeight || 100, 80)) + 12;
      if (Math.abs(visualH - lastH) >= 4 || !readySent) {
        lastH = visualH;
        readySent = true;
        if (window.ReactNativeWebView) {
          window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'height', height: visualH, ready: true }));
        }
      }
    }

    function scheduleMeasure(forceRefit) {
      if (rafPending) return;
      rafPending = true;
      requestAnimationFrame(function() {
        rafPending = false;
        fitToViewportAndPostHeight(Boolean(forceRefit));
      });
    }

    // Adapt dark colors BEFORE collapsing quotes so hidden subtrees are already styled!
    adaptDarkColors();

    try {
      var quotes = document.querySelectorAll('blockquote, .gmail_quote, #appendonsend ~ div');
      quotes.forEach(function(q) {
        if (q.parentElement && q.parentElement.closest('blockquote, .gmail_quote')) return;
        q.classList.add('mymail-quote-hidden');
        var btn = document.createElement('button');
        btn.className = 'mymail-quote-btn';
        btn.textContent = '•••';
        btn.onclick = function() {
          var willShow = q.classList.contains('mymail-quote-hidden');
          q.classList.toggle('mymail-quote-hidden');
          if (willShow) adaptDarkColors(q);
          setTimeout(function() { scheduleMeasure(true); }, 45);
        };
        q.parentNode.insertBefore(btn, q);
      });
      var imgs = document.querySelectorAll('img');
      imgs.forEach(function(img) {
        img.addEventListener('load', function() { scheduleMeasure(false); });
        img.addEventListener('error', function() {
          img.style.display = 'none';
          scheduleMeasure(false);
        });
      });
      if (typeof ResizeObserver !== 'undefined') {
        var ro = new ResizeObserver(function() { scheduleMeasure(false); });
        if (root) ro.observe(root);
      }
    } catch (e) {}

    adaptDarkColors();
    collapseForwardedHeaders();
    collapseEmptySpacers();
    fitToViewportAndPostHeight(true);
    window.addEventListener('load', function() {
      adaptDarkColors();
      collapseEmptySpacers();
      scheduleMeasure(true);
    });
    setTimeout(function() { collapseEmptySpacers(); scheduleMeasure(false); }, 120);
  })();
</script>
</body>
</html>`;
}

interface MemoMailWebViewProps {
  msg: MailMessage;
  useDarkInversion: boolean;
  stripTrackers: boolean;
  readerBg: string;
  height: number;
  onHeight: (msgId: string, nextH: number) => void;
}

const MemoMailWebView: React.FC<MemoMailWebViewProps> = React.memo(
  ({ msg, useDarkInversion, stripTrackers, readerBg, height, onHeight }) => {
    const [painted, setPainted] = useState(false);
    const [webReady, setWebReady] = useState(false);

    useEffect(() => {
      const wt = setTimeout(() => setWebReady(true), 180);
      return () => clearTimeout(wt);
    }, []);

    useEffect(() => {
      setPainted(false);
      // Failsafe reveal so body is ALWAYS visible even on unusual HTML
      const t = setTimeout(() => setPainted(true), 220);
      return () => clearTimeout(t);
    }, [msg.id, useDarkInversion]);

    const source = useMemo(
      () => ({
        html: buildReaderHtml({
          msg,
          useDarkInversion,
          stripTrackers,
        }),
      }),
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [msg.id, msg.textHtml, msg.textPlain, useDarkInversion, stripTrackers]
    );

    if (!webReady) {
      const preview = cleanEmailSnippet(msg.snippet, msg.textPlain, '', false);
      return (
        <View style={{ width: '100%', minHeight: 140, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: readerBg }}>
          <Text style={{ fontSize: 15.5, lineHeight: 23, color: useDarkInversion ? '#E5E5EA' : '#1C1C1E', fontFamily: SF_FONT.regular }}>
            {preview}
          </Text>
        </View>
      );
    }

    return (
      <View style={{ width: '100%', backgroundColor: readerBg }}>
        <WebView
          originWhitelist={['*']}
          source={source}
          androidLayerType="hardware"
          overScrollMode="never"
          showsHorizontalScrollIndicator={false}
          showsVerticalScrollIndicator={false}
          style={{
            width: '100%',
            height: Math.min(Math.max(height, 100), 24000),
            backgroundColor: readerBg,
            opacity: painted ? 1 : 0.01,
          }}
          scrollEnabled={false}
          nestedScrollEnabled={false}
          javaScriptEnabled
          onLoadEnd={() => setPainted(true)}
          onMessage={(ev) => {
            try {
              const data = JSON.parse(ev.nativeEvent.data) as {
                type?: string;
                height?: number;
                ready?: boolean;
              };
              if (data.ready) setPainted(true);
              if (data.type === 'height' && typeof data.height === 'number') {
                onHeight(msg.id, Math.ceil(data.height) + 14);
              }
            } catch {
              // Ignore
            }
          }}
        />
      </View>
    );
  }
);

export const ThreadReaderModal: React.FC<Props> = ({
  visible,
  initialMessage,
  theme,
  blockRemoteDefault,
  askBeforeDeleting,
  accountFolders,
  threadOrder,
  defaultBrowser,
  hasPrevMessage,
  hasNextMessage,
  onNavigatePrev,
  onNavigateNext,
  onComposeNew,
  onMoveToFolder,
  onCategorizeSender,
  onBlockSender,
  onClose,
  onReplyAction,
  onToggleSeen,
  onToggleFlag,
  onArchive,
  onTrash,
}) => {
  const insets = useSafeAreaInsets();
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (ev) => {
      scrollY.value = ev.contentOffset.y;
    },
  });
  const compactSubjectStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [164, 210], [0, 1], Extrapolation.CLAMP),
    transform: [
      { translateY: interpolate(scrollY.value, [164, 210], [4, 0], Extrapolation.CLAMP) },
    ],
  }));
  const inlineSubjectFadeStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [118, 168], [1, 0], Extrapolation.CLAMP),
  }));

  // ZERO-FLASH INIT: seed immediately with [initialMessage] so sender & subject render on frame 1!
  const [threadMessages, setThreadMessages] = useState<MailMessage[]>(() =>
    initialMessage ? [initialMessage] : []
  );
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() =>
    initialMessage ? new Set([initialMessage.id]) : new Set()
  );
  const [loadingMsgIds, setLoadingMsgIds] = useState<Set<string>>(new Set());
  const [attachmentsByMsg, setAttachmentsByMsg] = useState<Record<string, MailAttachment[]>>({});
  const [inlineBannerUris, setInlineBannerUris] = useState<Record<string, string>>({});
  const [inlineBannerAspects, setInlineBannerAspects] = useState<Record<string, number>>({});
  const [failedInlineIds, setFailedInlineIds] = useState<Set<string>>(new Set());
  const handleWebHeight = useCallback((mid: string, nextH: number) => {
    setCachedWebHeight(mid, nextH);
    setWebHeights((prev) =>
      Math.abs((prev[mid] ?? 0) - nextH) >= 4 ? { ...prev, [mid]: nextH } : prev
    );
  }, []);
  const [webHeights, setWebHeights] = useState<Record<string, number>>({});
  const [forceOriginalLight, setForceOriginalLight] = useState(false);
  const [unsubBusyId, setUnsubBusyId] = useState<string | null>(null);
  const [unsubDoneIds, setUnsubDoneIds] = useState<Set<string>>(new Set());

  const [downloadingAttId, setDownloadingAttId] = useState<string | null>(null);
  const [viewerAtt, setViewerAtt] = useState<MailAttachment | null>(null);
  const [viewerUri, setViewerUri] = useState<string | null>(null);

  const [inspectorMsg, setInspectorMsg] = useState<MailMessage | null>(null);
  const [rawSource, setRawSource] = useState<string | null>(null);
  const [loadingRaw, setLoadingRaw] = useState(false);
  const [showReplyMenu, setShowReplyMenu] = useState(false);
  const [showReplyQuickMenu, setShowReplyQuickMenu] = useState(false);
  const [contactCardTarget, setContactCardTarget] = useState<ContactCardTarget | null>(null);
  const [showMoveSheet, setShowMoveSheet] = useState(false);
  const [showCategorizeSheet, setShowCategorizeSheet] = useState(false);
  const [confirmTrashMsg, setConfirmTrashMsg] = useState<MailMessage | null>(null);
  const [trashBridgeArmed, setTrashBridgeArmed] = useState(false);
  const [dismissedUnsubIds, setDismissedUnsubIds] = useState<Set<string>>(new Set());
  const [confirmUnsubMsg, setConfirmUnsubMsg] = useState<MailMessage | null>(null);
  const [confirmBlockMsg, setConfirmBlockMsg] = useState<MailMessage | null>(null);
  const [confirmRecat, setConfirmRecat] = useState<{
    msg: MailMessage;
    cat: 'primary' | 'transactions' | 'updates' | 'promotions';
    label: string;
  } | null>(null);
  const [readerNotice, setReaderNotice] = useState<{ title: string; subtitle: string } | null>(null);

  const vipEmails = useMailStore((s) => s.vipEmails);
  const toggleVipSender = useMailStore((s) => s.toggleVipSender);
  const isDark = theme.mode === 'dark';

  // Auto-resolve inline image banners (like `KYC Flyer-9.jpg`) into local cached URIs silently!
  const autoResolveInlineImages = async (
    atts: MailAttachment[],
    isActive: () => boolean
  ) => {
    const imgs = atts.filter((a) => isImageAttachment(a));
    for (const imgAtt of imgs) {
      if (!isActive()) return;
      if (imgAtt.downloaded && imgAtt.localPath) {
        setInlineBannerUris((prev) =>
          prev[imgAtt.id] ? prev : { ...prev, [imgAtt.id]: imgAtt.localPath! }
        );
        Image.getSize(
          imgAtt.localPath,
          (w, h) => {
            if (isActive() && w > 0 && h > 0) {
              setInlineBannerAspects((prev) => ({ ...prev, [imgAtt.id]: w / h }));
            }
          },
          () => {}
        );
        continue;
      }
      try {
        const uri = await downloadAttachmentFile(imgAtt, { markUserOpened: false });
        if (!isActive()) return;
        setInlineBannerUris((prev) => ({ ...prev, [imgAtt.id]: uri }));
        Image.getSize(
          uri,
          (w, h) => {
            if (isActive() && w > 0 && h > 0) {
              setInlineBannerAspects((prev) => ({ ...prev, [imgAtt.id]: w / h }));
            }
          },
          () => {}
        );
      } catch {
        if (isActive()) {
          setFailedInlineIds((prev) => new Set(prev).add(imgAtt.id));
        }
      }
    }
  };

  useEffect(() => {
    if (!visible || !initialMessage) return;
    let active = true;
    const targetId = initialMessage.id;

    // Instant Frame-0 hydration from RAM cache (0ms body, 0ms height, 0ms spinner!)
    const instantRam = getCachedMessageBody(targetId);
    const seedMsg = instantRam?.message?.bodyLoaded ? instantRam.message : initialMessage;
    const seedHeight = getCachedWebHeight(targetId);

    setThreadMessages([seedMsg]);
    setExpandedIds(new Set([targetId]));
    setForceOriginalLight(false);
    setTrashBridgeArmed(false);
    setWebHeights(seedHeight ? { [targetId]: seedHeight } : {});
    if (instantRam?.attachments) {
      setAttachmentsByMsg((prev) => ({ ...prev, [targetId]: instantRam.attachments }));
      void autoResolveInlineImages(instantRam.attachments, () => active);
    }
    scrollY.value = 0;

    const loadThread = async () => {
      const list = await queryThreadMessages(initialMessage.accountId, initialMessage.threadKey, initialMessage.subject);
      const effective = list.length > 0 ? list : [seedMsg];
      if (!active) return;

      setThreadMessages(
        effective.map((m) => (m.id === targetId && seedMsg.bodyLoaded && !m.bodyLoaded ? seedMsg : m))
      );

      // If target body is ALREADY loaded in RAM or SQLite, only hydrate attachments silently (ZERO spinner!)
      const localTarget = effective.find((m) => m.id === targetId) ?? seedMsg;
      if (localTarget.bodyLoaded) {
        if (!instantRam?.attachments) {
          const atts = await listAllAttachmentsForMessage(targetId).catch(() => []);
          if (!active) return;
          setCachedMessageBody(localTarget, atts);
          setAttachmentsByMsg((prev) => ({ ...prev, [targetId]: atts }));
          void autoResolveInlineImages(atts, () => active);
        }
        // Silently pre-cache up to 3 unloaded sibling replies in this thread in background!
        for (const sib of effective.filter((m) => m.id !== targetId && !m.bodyLoaded).slice(0, 3)) {
          void loadMessageBodyCached(sib.id).catch(() => {});
        }
        return;
      }

      // Show body spinner ONLY if body is genuinely NOT saved locally yet
      setLoadingMsgIds(new Set([targetId]));
      try {
        const loaded = await loadMessageBodyCached(targetId);
        const atts = await listAllAttachmentsForMessage(targetId);
        if (!active) return;
        if (loaded) {
          setCachedMessageBody(loaded, atts);
          setThreadMessages((prev) => prev.map((m) => (m.id === loaded.id ? loaded : m)));
        }
        setAttachmentsByMsg((prev) => ({ ...prev, [targetId]: atts }));
        void autoResolveInlineImages(atts, () => active);
      } catch {
        // Keep cached preview visible on network error
      } finally {
        if (active) {
          setLoadingMsgIds((prev) => {
            const next = new Set(prev);
            next.delete(targetId);
            return next;
          });
        }
      }
    };

    const deferTimer = setTimeout(() => {
      if (active) void loadThread();
    }, 60);
    return () => {
      active = false;
      clearTimeout(deferTimer);
    };
  }, [visible, initialMessage?.id]);

  // Immediately absorb hydrated body if parent `mailStore.openMessage` finishes first!
  useEffect(() => {
    if (!visible || !initialMessage || !initialMessage.bodyLoaded) return;
    setThreadMessages((prev) => {
      const hit = prev.find((m) => m.id === initialMessage.id);
      if (hit && hit.bodyLoaded) return prev;
      if (!hit) return [initialMessage];
      return prev.map((m) => (m.id === initialMessage.id ? initialMessage : m));
    });
    setLoadingMsgIds((prev) => {
      if (!prev.has(initialMessage.id)) return prev;
      const next = new Set(prev);
      next.delete(initialMessage.id);
      return next;
    });
  }, [visible, initialMessage?.id, initialMessage?.bodyLoaded]);

  const orderedMessages = useMemo(
    () => (threadOrder === 'newest_top' ? [...threadMessages].reverse() : threadMessages),
    [threadMessages, threadOrder]
  );

  const activeLatest = useMemo(
    () => threadMessages[threadMessages.length - 1] ?? initialMessage,
    [threadMessages, initialMessage]
  );

  const toggleExpandMessage = async (msg: MailMessage) => {
    if (orderedMessages.length <= 1) return;
    void Haptics.selectionAsync();
    const currentlyExpanded = expandedIds.has(msg.id);
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (currentlyExpanded) next.delete(msg.id);
      else next.add(msg.id);
      return next;
    });

    if (!currentlyExpanded && !msg.bodyLoaded) {
      setLoadingMsgIds((prev) => new Set(prev).add(msg.id));
      try {
        const loaded = await loadMessageBodyCached(msg.id);
        const atts = await listAllAttachmentsForMessage(msg.id);
        if (loaded) {
          setThreadMessages((prev) => prev.map((m) => (m.id === loaded.id ? loaded : m)));
        }
        setAttachmentsByMsg((prev) => ({ ...prev, [msg.id]: atts }));
        void autoResolveInlineImages(atts, () => true);
      } catch {
        // Non-fatal
      } finally {
        setLoadingMsgIds((prev) => {
          const next = new Set(prev);
          next.delete(msg.id);
          return next;
        });
      }
    } else if (!currentlyExpanded && !attachmentsByMsg[msg.id]) {
      const atts = await listAllAttachmentsForMessage(msg.id);
      setAttachmentsByMsg((prev) => ({ ...prev, [msg.id]: atts }));
      void autoResolveInlineImages(atts, () => true);
    }
  };

  const performUnsubscribe = async (msg: MailMessage) => {
    const info = parseListUnsubscribe(msg);
    if (!info) return;
    setUnsubBusyId(msg.id);
    try {
      const status = await executeUnsubscribe(msg, info, defaultBrowser);
      setUnsubDoneIds((prev) => new Set(prev).add(msg.id));
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setReaderNotice({ title: 'Unsubscribed', subtitle: status });
    } catch (err) {
      setReaderNotice({
        title: 'Unsubscribe Failed',
        subtitle: err instanceof Error ? err.message : 'Unable to unsubscribe.',
      });
    } finally {
      setUnsubBusyId(null);
    }
  };

  const handleTapAttachment = async (att: MailAttachment) => {
    void Haptics.selectionAsync();
    const cachedUri = inlineBannerUris[att.id] || (att.downloaded ? att.localPath : null);
    if (cachedUri) {
      setViewerAtt({ ...att, downloaded: true, localPath: cachedUri });
      setViewerUri(cachedUri);
      return;
    }
    setDownloadingAttId(att.id);
    try {
      const uri = await downloadAttachmentFile(att);
      setAttachmentsByMsg((prev) => ({
        ...prev,
        [att.messageId]: (prev[att.messageId] ?? []).map((item) =>
          item.id === att.id ? { ...item, downloaded: true, localPath: uri } : item
        ),
      }));
      setViewerAtt({ ...att, downloaded: true, localPath: uri });
      setViewerUri(uri);
    } catch (err) {
      setReaderNotice({
        title: 'Download Failed',
        subtitle: err instanceof Error ? err.message : 'Unable to download file.',
      });
    } finally {
      setDownloadingAttId(null);
    }
  };

  const handlePrintToPdf = async () => {
    if (!activeLatest) return;
    void Haptics.selectionAsync();
    try {
      const html = `<!DOCTYPE html><html><body style="font-family:-apple-system,sans-serif;padding:24px;">
        <h2>${activeLatest.subject}</h2>
        <p><strong>From:</strong> ${formatSenderDisplayName(activeLatest.fromName, activeLatest.fromEmail)} &lt;${activeLatest.fromEmail}&gt;</p>
        <p><strong>Date:</strong> ${new Date(activeLatest.receivedAt).toLocaleString()}</p>
        <hr/>
        ${activeLatest.textHtml || `<pre>${activeLatest.textPlain || activeLatest.snippet}</pre>`}
      </body></html>`;
      const { uri } = await Print.printToFileAsync({ html });
      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        await Sharing.shareAsync(uri, {
          mimeType: 'application/pdf',
          dialogTitle: 'Save or Share Email PDF',
        });
      }
    } catch (err) {
      setReaderNotice({
        title: 'PDF Export Failed',
        subtitle: err instanceof Error ? err.message : 'Error creating PDF.',
      });
    }
  };

  const handleOpenRawSource = async (msg: MailMessage) => {
    setLoadingRaw(true);
    try {
      const src = await fetchRawMessageSource(msg);
      setRawSource(src);
    } catch (err) {
      setRawSource(err instanceof Error ? err.message : 'Failed to load raw source.');
    } finally {
      setLoadingRaw(false);
    }
  };

  const handleTrashRequest = (msg: MailMessage) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (askBeforeDeleting) {
      setConfirmTrashMsg(msg);
    } else {
      onTrash(msg);
      onClose();
    }
  };

  if (!initialMessage) return null;

  const subjectTitle = activeLatest?.subject ?? initialMessage.subject;
  const flagHex =
    APPLE_FLAG_COLORS[activeLatest?.flagColor ?? 'orange']?.hex ?? theme.flagOrange;
  const readerTheme = forceOriginalLight ? APPLE_MAIL_THEMES.light : theme;
  const readerBg = isDark && !forceOriginalLight ? '#000000' : '#FFFFFF';
  const topHeaderHeight = insets.top + 54;
  const glassInk = readerTheme.textPrimary;

  return (
    <View style={[styles.root, { backgroundColor: readerBg }]}>
      <LiquidGlassBackdrop
        groupId="mail_reader"
        style={[styles.root, { backgroundColor: readerBg }]}
      >
        <Animated.ScrollView
          overScrollMode="never"
          onScroll={onScroll}
          scrollEventThrottle={16}
          contentContainerStyle={{
            paddingTop: topHeaderHeight + 8,
            paddingBottom: insets.bottom + 104,
          }}
          showsVerticalScrollIndicator={false}
        >
          {/* Context Folder Caption */}
          <View style={styles.foundInRow}>
            <SfMailIcon name="tray" size={13} color={theme.textTertiary} />
            <Text
              style={[
                styles.foundInText,
                { color: theme.textTertiary, fontFamily: SF_FONT.medium },
              ]}
            >
              Found in {initialMessage.folderName.toUpperCase() === 'INBOX' ? 'Inbox' : initialMessage.folderName}
              {threadMessages.length > 1 ? ` · ${threadMessages.length} Messages` : ''}
            </Text>
          </View>

          {orderedMessages.map((msg, mIdx) => {
            const expanded = orderedMessages.length === 1 || expandedIds.has(msg.id);
            const isLoading = (!msg.bodyLoaded && !msg.textHtml && !msg.textPlain) || (loadingMsgIds.has(msg.id) && !msg.textHtml && !msg.textPlain);
            const allAtts = attachmentsByMsg[msg.id] ?? [];

            // Separate real downloadable file attachments from inline image banners!
            const htmlLower = (msg.textHtml || '').toLowerCase();
            const inlineImageBanners: MailAttachment[] = [];
            const fileAttachments: MailAttachment[] = [];

            for (const att of allAtts) {
              const cidClean = (att.contentId || '').replace(/^<|>$/g, '').toLowerCase();
              const embeddedByCid =
                Boolean(cidClean) &&
                (htmlLower.includes(`cid:${cidClean}`) ||
                  Object.keys(msg.inlineImages || {}).some(
                    (k) => k.replace(/^<|>$/g, '').toLowerCase() === cidClean
                  ));
              if (embeddedByCid) {
                // Already rendered inside HTML via cid: — NEVER show as download chip!
                continue;
              }
              if (isImageAttachment(att)) {
                // Standalone corporate flyer / image attachment -> render inline as full-width visual banner!
                inlineImageBanners.push(att);
              } else if (!att.isInline) {
                fileAttachments.push(att);
              }
            }

            const unsubInfo = parseListUnsubscribe(msg);
            const webHeight = webHeights[msg.id] ?? 180;
            const useDarkInversion = isDark && !forceOriginalLight;
            const primaryInk = useDarkInversion ? '#FFFFFF' : '#000000';
            const secondaryInk = useDarkInversion
              ? 'rgba(235, 235, 245, 0.62)'
              : 'rgba(60, 60, 67, 0.64)';
            const senderClean = formatSenderDisplayName(msg.fromName, msg.fromEmail);
            const toClean =
              msg.toList.map((t) => formatRecipientClean(t.name, t.email)).join(', ') || 'Me';

            return (
              <View
                key={msg.id}
                style={[
                  styles.msgSection,
                  mIdx > 0 && {
                    borderTopWidth: StyleSheet.hairlineWidth,
                    borderTopColor: theme.separator,
                  },
                ]}
              >
                <Pressable
                  onPress={() => void toggleExpandMessage(msg)}
                  style={styles.msgHeader}
                >
                  <SenderAvatar email={msg.fromEmail} name={senderClean} phoneHints={extractPhoneNumbersFromText(`${msg.snippet || ''} ${(msg.textPlain || '').slice(0, 500)}`)} size={40} onPress={() => setContactCardTarget({ name: senderClean, email: msg.fromEmail })} />

                  <View style={{ flex: 1 }}>
                    <View style={styles.senderRow}>
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.senderName,
                          { color: primaryInk, fontFamily: SF_FONT.semibold },
                        ]}
                      >
                        {senderClean}
                      </Text>
                      <Text
                        style={[
                          styles.timeText,
                          { color: secondaryInk, fontFamily: SF_FONT.regular },
                        ]}
                      >
                        {new Date(msg.receivedAt).toLocaleString([], {
                          day: 'numeric',
                          month: 'short',
                          hour: 'numeric',
                          minute: '2-digit',
                        })}
                      </Text>
                    </View>

                    {expanded ? (
                      <Pressable
                        onPress={() => {
                          void Haptics.selectionAsync();
                          setRawSource(null);
                          setInspectorMsg(msg);
                        }}
                        style={styles.detailsTap}
                      >
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.toLine,
                            { color: secondaryInk, fontFamily: SF_FONT.regular },
                          ]}
                        >
                          To: {toClean}
                        </Text>
                        <Text
                          style={[
                            styles.detailsLink,
                            { color: theme.accentBlue, fontFamily: SF_FONT.semibold },
                          ]}
                        >
                          Details ›
                        </Text>
                      </Pressable>
                    ) : (
                      <Text
                        numberOfLines={2}
                        style={[styles.collapsedSnippet, { color: secondaryInk }]}
                      >
                        {cleanEmailSnippet(msg.snippet, msg.textPlain, msg.fromEmail, msg.hasAttachments)}
                      </Text>
                    )}
                  </View>
                </Pressable>

                {mIdx === 0 && (
                  <Animated.View style={[styles.inlineSubjectWrap, inlineSubjectFadeStyle]}>
                    <Text
                      style={[
                        styles.subjectText,
                        {
                          color: primaryInk,
                          fontFamily: SF_FONT.displayBold,
                        },
                      ]}
                    >
                      {subjectTitle}
                    </Text>
                  </Animated.View>
                )}

                {expanded && (
                  <Animated.View
                    entering={FadeIn.duration(190)}
                    layout={LinearTransition.springify().damping(24).stiffness(290)}
                  >
                    {unsubInfo && !unsubDoneIds.has(msg.id) && !dismissedUnsubIds.has(msg.id) && (
                      <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(140)}
                        style={[
                          styles.bannerBar,
                          {
                            backgroundColor: useDarkInversion
                              ? 'rgba(255,255,255,0.08)'
                              : '#F2F2F7',
                          },
                        ]}
                      >
                        <SfMailIcon name="mail-outline" size={16} color={theme.accentBlue} />
                        <Text
                          numberOfLines={2}
                          style={[
                            styles.bannerText,
                            { color: primaryInk, fontFamily: SF_FONT.regular },
                          ]}
                        >
                          This message is from a mailing list.
                        </Text>
                        <Pressable
                          disabled={unsubBusyId === msg.id}
                          onPress={() => {
                            void Haptics.selectionAsync();
                            setConfirmUnsubMsg(msg);
                          }}
                          style={{
                            paddingHorizontal: 11,
                            paddingVertical: 5,
                            borderRadius: 999,
                            backgroundColor: useDarkInversion
                              ? 'rgba(10,132,255,0.22)'
                              : 'rgba(0,122,255,0.12)',
                          }}
                        >
                          <Text
                            style={[
                              styles.bannerAction,
                              { color: theme.accentBlue, fontFamily: SF_FONT.semibold },
                            ]}
                          >
                            {unsubBusyId === msg.id ? 'Working...' : 'Unsubscribe'}
                          </Text>
                        </Pressable>
                        <Pressable
                          onPress={() =>
                            setDismissedUnsubIds((prev) => new Set(prev).add(msg.id))
                          }
                          hitSlop={8}
                        >
                          <SfMailIcon name="close-circle" size={18} color={theme.textTertiary} />
                        </Pressable>
                      </Animated.View>
                    )}

                    {/* Real Non-Image File Attachments Strip ONLY (PDF, Excel, Word, ZIP) */}
                    {fileAttachments.length > 0 && (
                      <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={styles.attStrip}
                      >
                        {fileAttachments.map((att) => {
                          const busy = downloadingAttId === att.id;
                          return (
                            <Pressable
                              key={att.id}
                              onPress={() => void handleTapAttachment(att)}
                              style={[
                                styles.attChip,
                                {
                                  backgroundColor: useDarkInversion ? '#1C1C1E' : '#F2F2F7',
                                },
                              ]}
                            >
                              {busy ? (
                                <ActivityIndicator size="small" color={theme.accentBlue} />
                              ) : (
                                <SfMailIcon
                                  name={att.downloaded ? 'document-text' : 'download-outline'}
                                  size={19}
                                  color={att.downloaded ? theme.successGreen : theme.accentBlue}
                                />
                              )}
                              <View style={{ maxWidth: 185 }}>
                                <Text
                                  numberOfLines={1}
                                  style={[styles.attName, { color: primaryInk, fontFamily: SF_FONT.semibold }]}
                                >
                                  {att.fileName}
                                </Text>
                                <Text style={[styles.attSize, { color: secondaryInk }]}>
                                  {formatBytes(att.sizeBytes)}
                                </Text>
                              </View>
                            </Pressable>
                          );
                        })}
                      </ScrollView>
                    )}

                    {/* Email HTML / Plain Body (Unlimited Height + Smooth Single Page Scroll!) */}
                    {isLoading ? (
                      <View style={styles.bodyLoader}>
                        <ActivityIndicator size="small" color={theme.accentBlue} />
                      </View>
                    ) : (
                      <MemoMailWebView
                        msg={msg}
                        useDarkInversion={useDarkInversion}
                        stripTrackers={blockRemoteDefault}
                        readerBg={readerBg}
                        height={webHeight}
                        onHeight={handleWebHeight}
                      />
                    )}

                    {/* Auto-Rendered Inline Image Banners (KYC Flyers, Infographics, Photos) */}
                    {inlineImageBanners.length > 0 && (
                      <Animated.View entering={FadeIn.duration(200)} style={styles.inlineBannersWrap}>
                        {inlineImageBanners.map((att) => {
                          const localUri = inlineBannerUris[att.id];
                          const aspect = inlineBannerAspects[att.id] ?? 1.25;
                          return (
                            <Pressable
                              key={att.id}
                              onPress={() => void handleTapAttachment(att)}
                              style={[
                                styles.inlineBannerCard,
                                {
                                  backgroundColor: useDarkInversion ? '#141416' : '#F2F2F7',
                                },
                              ]}
                            >
                              {localUri ? (
                                <Image
                                  source={{ uri: localUri }}
                                  style={{
                                    width: '100%',
                                    aspectRatio: Math.max(0.45, Math.min(2.8, aspect)),
                                  }}
                                  resizeMode="contain"
                                />
                              ) : (
                                <View style={styles.bannerPlaceholder}>
                                  {failedInlineIds.has(att.id) ? (
                                    <>
                                      <SfMailIcon name="cloud-download-outline" size={18} color={theme.accentBlue} />
                                      <Text
                                        numberOfLines={1}
                                        style={{
                                          color: theme.accentBlue,
                                          fontSize: 13,
                                          fontFamily: SF_FONT.semibold,
                                        }}
                                      >
                                        Tap to download {att.fileName}
                                      </Text>
                                    </>
                                  ) : (
                                    <>
                                      <ActivityIndicator size="small" color={theme.accentBlue} />
                                      <Text
                                        numberOfLines={1}
                                        style={{
                                          color: secondaryInk,
                                          fontSize: 12.5,
                                          fontFamily: SF_FONT.medium,
                                        }}
                                      >
                                        Loading {att.fileName}...
                                      </Text>
                                    </>
                                  )}
                                </View>
                              )}
                            </Pressable>
                          );
                        })}
                      </Animated.View>
                    )}
                  </Animated.View>
                )}
              </View>
            );
          })}
        </Animated.ScrollView>
      </LiquidGlassBackdrop>

      {/* Real Multi-Band Hardware Progressive Blur Top & Bottom (adapts when Light View toggled!) */}
      <ProgressiveEdgeScrim
        theme={readerTheme}
        edge="top"
        height={insets.top + 88}
        surfaceColor={readerBg}
        groupId="mail_reader"
      />
      <ProgressiveEdgeScrim
        theme={readerTheme}
        edge="bottom"
        height={insets.bottom + 84}
        surfaceColor={readerBg}
        groupId="mail_reader"
      />

      {/* 3D Liquid Glass Top Bar: `<` circle + Compact Subject + `^ | v` Capsule */}
      <View
        pointerEvents="box-none"
        style={[styles.floatingTopBar, { paddingTop: insets.top + 6 }]}
      >
        <AppleGlassCircleButton
          theme={readerTheme}
          groupId="mail_reader"
          size={40}
          onPress={onClose}
        >
          <SfMailIcon name="chevron-back" size={22.5} color={glassInk} />
        </AppleGlassCircleButton>

        <Animated.View
          pointerEvents="none"
          style={[
            styles.compactReaderSubjectSlot,
            compactSubjectStyle,
          ]}
        >
          <Text
            numberOfLines={1}
            ellipsizeMode="tail"
            style={[
              styles.compactReaderSubject,
              { color: glassInk, fontFamily: SF_FONT.semibold },
            ]}
          >
            {subjectTitle}
          </Text>
        </Animated.View>

        <AppleGlassCapsule
          theme={readerTheme}
          groupId="mail_reader"
          borderRadius={20}
          style={{ height: 40, paddingHorizontal: 6 }}
          contentStyle={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}
        >
          <Pressable
            disabled={!hasPrevMessage}
            onPress={() => {
              void Haptics.selectionAsync();
              onNavigatePrev();
            }}
            style={{ paddingHorizontal: 10, paddingVertical: 6 }}
          >
            <SfMailIcon
              name="chevron-up"
              size={20.5}
              color={hasPrevMessage ? glassInk : readerTheme.textTertiary}
            />
          </Pressable>
          <Pressable
            disabled={!hasNextMessage}
            onPress={() => {
              void Haptics.selectionAsync();
              onNavigateNext();
            }}
            style={{ paddingHorizontal: 10, paddingVertical: 6 }}
          >
            <SfMailIcon
              name="chevron-down"
              size={20.5}
              color={hasNextMessage ? glassInk : readerTheme.textTertiary}
            />
          </Pressable>
        </AppleGlassCapsule>
      </View>

      {/* Compact iOS 26 3-Icon Liquid Glass Bottom Dock: [Red Trash | Move | Reply] + Compose Circle */}
      {activeLatest && (
        <View
          pointerEvents="box-none"
          style={[
            styles.bottomDockWrap,
            {
              paddingBottom: insets.bottom + 10,
              justifyContent: 'space-between',
              alignItems: 'center',
            },
          ]}
        >
          <ReaderLiquidBridgeDock
            theme={readerTheme}
            groupId="mail_reader"
            glassInk={glassInk}
            trashArmed={trashBridgeArmed}
            onToggleTrashArm={() => setTrashBridgeArmed((v) => !v)}
            onConfirmTrash={() => {
              setTrashBridgeArmed(false);
              handleTrashRequest(activeLatest);
            }}
            onMovePress={() => {
              setTrashBridgeArmed(false);
              setShowMoveSheet(true);
            }}
            onReplyPress={() => {
              setTrashBridgeArmed(false);
              setShowReplyQuickMenu(true);
            }}
            onReplyLongPress={() => {
              setTrashBridgeArmed(false);
              setShowReplyMenu(true);
            }}
          />

          <AppleGlassCircleButton
            theme={readerTheme}
            groupId="mail_reader"
            size={46}
            onPress={() => {
              onClose();
              onComposeNew();
            }}
          >
            <SfMailIcon name="compose" size={22.5} color={glassInk} />
          </AppleGlassCircleButton>
        </View>
      )}

      {/* Option C Liquid Glass Reply Morph Menu (Reply / Reply All / Forward / More Actions) */}
      <IosGlassPopover
        visible={showReplyQuickMenu && activeLatest !== null}
        theme={readerTheme}
        groupId="mail_reader"
        anchorBottom={insets.bottom + 66}
        anchorLeft={16}
        compactWidth={210}
        alignLeft
        onClose={() => setShowReplyQuickMenu(false)}
        items={[
          {
            id: 'reply',
            label: 'Reply',
            icon: 'return-up-back-outline',
            onPress: () => {
              if (activeLatest) onReplyAction(activeLatest, 'reply', attachmentsByMsg[activeLatest.id] ?? []);
            },
          },
          {
            id: 'reply_all',
            label: 'Reply All',
            icon: 'people-outline',
            onPress: () => {
              if (activeLatest) onReplyAction(activeLatest, 'reply_all', attachmentsByMsg[activeLatest.id] ?? []);
            },
          },
          {
            id: 'forward',
            label: 'Forward',
            icon: 'arrow-redo-outline',
            onPress: () => {
              if (activeLatest) onReplyAction(activeLatest, 'forward', attachmentsByMsg[activeLatest.id] ?? []);
            },
          },
          {
            id: 'more_actions',
            label: 'More Actions...',
            icon: 'ellipsis-horizontal-circle-outline',
            onPress: () => setShowReplyMenu(true),
          },
        ]}
      />

      {/* Real Move-to-Folder Card Sheet */}
      <IosCardSheet
        visible={showMoveSheet}
        theme={theme}
        backgroundColor={theme.sheetGrouped}
        topOffsetExtra={180}
        useModalLayer
        onDismiss={() => setShowMoveSheet(false)}
      >
        <View style={[styles.root, { backgroundColor: theme.sheetGrouped }]}>
          <LiquidGlassBackdrop
            groupId="mail_reader_move"
            style={[styles.root, { backgroundColor: theme.sheetGrouped }]}
          >
          <View style={styles.root}>
          <View style={[styles.inspectorHeader, { borderBottomColor: theme.separator }]}>
            <Text style={[styles.inspectorTitle, { color: theme.textPrimary, fontFamily: SF_FONT.semibold }]}>
              Move Message
            </Text>
            <AppleGlassCircleButton
            useNativeBackdrop={false}
              theme={theme}
              groupId="mail_reader_move"
              size={36}
              onPress={() => setShowMoveSheet(false)}
            >
              <SfMailIcon name="close" size={18} color={theme.textPrimary} />
            </AppleGlassCircleButton>
          </View>
          <ScrollView overScrollMode="never" contentContainerStyle={{ padding: 16, paddingBottom: 48 }}>
            <View style={{ backgroundColor: theme.sheetCard, borderRadius: 18, overflow: 'hidden' }}>
              {accountFolders.map((folder, idx) => (
                <View key={folder.id}>
                  <Pressable
                    onPress={() => {
                      void Haptics.selectionAsync();
                      setShowMoveSheet(false);
                      if (activeLatest) {
                        onMoveToFolder(activeLatest, folder.fullName);
                        onClose();
                      }
                    }}
                    style={({ pressed }) => [
                      styles.replyRow,
                      pressed && { backgroundColor: theme.sheetCardPressed },
                    ]}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 11 }}>
                      <SfMailIcon name="folder" size={18} color={theme.accentBlue} />
                      <Text style={[styles.replyRowText, { color: theme.textPrimary, fontFamily: SF_FONT.regular }]}>
                        {folder.name}
                      </Text>
                    </View>
                    {activeLatest?.folderName === folder.fullName && (
                      <SfMailIcon name="checkmark" size={19} color={theme.accentBlue} />
                    )}
                  </Pressable>
                  {idx < accountFolders.length - 1 && (
                    <View style={{ height: StyleSheet.hairlineWidth, marginLeft: 44, backgroundColor: theme.separator }} />
                  )}
                </View>
              ))}
            </View>
          </ScrollView>
          </View>
          </LiquidGlassBackdrop>
          <ProgressiveEdgeScrim theme={theme} edge="bottom" height={46} surfaceColor={theme.sheetGrouped} groupId="mail_reader_move" />
        </View>
      </IosCardSheet>

      {/* Full Mail Actions Card Sheet (Reply / Reply All / Forward / Archive / Flag / Unread / More) */}
      <IosCardSheet
        visible={showReplyMenu}
        theme={theme}
        backgroundColor={theme.sheetGrouped}
        topOffsetExtra={120}
        useModalLayer
        onDismiss={() => setShowReplyMenu(false)}
      >
        <View style={[styles.root, { backgroundColor: theme.sheetGrouped }]}>
          <LiquidGlassBackdrop
            groupId="mail_reader_actions"
            style={[styles.root, { backgroundColor: theme.sheetGrouped }]}
          >
          <View style={styles.root}>
          {activeLatest && (
            <View style={[styles.replyRow, { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.separator }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                <SenderAvatar
                  email={activeLatest.fromEmail}
                  name={formatSenderDisplayName(activeLatest.fromName, activeLatest.fromEmail)}
                  phoneHints={extractPhoneNumbersFromText(`${activeLatest.snippet || ''} ${(activeLatest.textPlain || '').slice(0, 500)}`)}
                  size={38}
                />
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={{ color: theme.textPrimary, fontSize: 15.5, fontWeight: '700', fontFamily: SF_FONT.semibold }}>
                    {formatSenderDisplayName(activeLatest.fromName, activeLatest.fromEmail)}
                  </Text>
                  <Text numberOfLines={1} style={{ color: theme.textSecondary, fontSize: 12.5 }}>
                    {activeLatest.subject}
                  </Text>
                </View>
              </View>
              <AppleGlassCircleButton
            useNativeBackdrop={false}
                theme={theme}
                groupId="mail_reader_actions"
                size={36}
                onPress={() => setShowReplyMenu(false)}
              >
                <SfMailIcon name="close" size={18} color={theme.textPrimary} />
              </AppleGlassCircleButton>
            </View>
          )}

          <ScrollView overScrollMode="never" contentContainerStyle={{ padding: 14, gap: 12 }}>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {(
                [
                  { key: 'reply', label: 'Reply', icon: 'return-up-back' },
                  { key: 'reply_all', label: 'Reply All', icon: 'people' },
                  { key: 'forward', label: 'Forward', icon: 'arrow-redo' },
                  { key: 'archive', label: 'Archive', icon: 'archive' },
                ] as const
              ).map((tile) => (
                <Pressable
                  key={tile.key}
                  onPress={() => {
                    setShowReplyMenu(false);
                    if (!activeLatest) return;
                    if (tile.key === 'archive') {
                      onArchive(activeLatest);
                      onClose();
                    } else {
                      onReplyAction(activeLatest, tile.key, attachmentsByMsg[activeLatest.id] ?? []);
                    }
                  }}
                  style={{
                    flex: 1,
                    backgroundColor: theme.sheetCard,
                    borderRadius: 14,
                    paddingVertical: 12,
                    alignItems: 'center',
                    gap: 5,
                  }}
                >
                  <SfMailIcon name={tile.icon} size={20} color={theme.textPrimary} />
                  <Text style={{ color: theme.textPrimary, fontSize: 11.5, fontWeight: '600', fontFamily: SF_FONT.semibold }}>
                    {tile.label}
                  </Text>
                </Pressable>
              ))}
            </View>

            <View style={{ backgroundColor: theme.sheetCard, borderRadius: 16, overflow: 'hidden' }}>
              <Pressable
                onPress={() => {
                  setShowReplyMenu(false);
                  if (activeLatest) onToggleFlag(activeLatest);
                }}
                style={[styles.replyRow, { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.separator }]}
              >
                <Text style={[styles.replyRowText, { color: theme.textPrimary }]}>
                  {activeLatest?.isFlagged ? 'Unflag' : 'Flag'}
                </Text>
                <SfMailIcon name="flag-outline" size={19} color={flagHex} />
              </Pressable>
              <Pressable
                onPress={() => {
                  setShowReplyMenu(false);
                  if (activeLatest) {
                    onToggleSeen(activeLatest);
                    onClose();
                  }
                }}
                style={[styles.replyRow, { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.separator }]}
              >
                <Text style={[styles.replyRowText, { color: theme.textPrimary }]}>
                  Mark as Unread
                </Text>
                <SfMailIcon name="mail-unread-outline" size={19} color={theme.textPrimary} />
              </Pressable>
              <Pressable
                onPress={() => {
                  setShowReplyMenu(false);
                  setShowMoveSheet(true);
                }}
                style={[styles.replyRow, { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.separator }]}
              >
                <Text style={[styles.replyRowText, { color: theme.textPrimary }]}>
                  Move to Folder
                </Text>
                <SfMailIcon name="folder-outline" size={19} color={theme.textPrimary} />
              </Pressable>
              <Pressable
                onPress={() => {
                  setShowReplyMenu(false);
                  setShowCategorizeSheet(true);
                }}
                style={styles.replyRow}
              >
                <Text style={[styles.replyRowText, { color: theme.textPrimary }]}>
                  Categorize Sender
                </Text>
                <SfMailIcon name="layers-outline" size={19} color={theme.textPrimary} />
              </Pressable>
            </View>

            <View style={{ backgroundColor: theme.sheetCard, borderRadius: 16, overflow: 'hidden' }}>
              {isDark && (
                <Pressable
                  onPress={() => {
                    setShowReplyMenu(false);
                    setForceOriginalLight((v) => !v);
                  }}
                  style={[styles.replyRow, { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.separator }]}
                >
                  <Text style={[styles.replyRowText, { color: theme.textPrimary }]}>
                    {forceOriginalLight ? 'View in Dark Mode' : 'View with Light Background'}
                  </Text>
                  <SfMailIcon name={forceOriginalLight ? 'moon-outline' : 'sunny-outline'} size={19} color={theme.textPrimary} />
                </Pressable>
              )}
              <Pressable
                onPress={() => {
                  setShowReplyMenu(false);
                  void handlePrintToPdf();
                }}
                style={[styles.replyRow, { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.separator }]}
              >
                <Text style={[styles.replyRowText, { color: theme.textPrimary }]}>Print</Text>
                <SfMailIcon name="print-outline" size={19} color={theme.textPrimary} />
              </Pressable>
              <Pressable
                onPress={() => {
                  setShowReplyMenu(false);
                  if (activeLatest) {
                    setRawSource(null);
                    setInspectorMsg(activeLatest);
                  }
                }}
                style={[styles.replyRow, { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.separator }]}
              >
                <Text style={[styles.replyRowText, { color: theme.textPrimary }]}>
                  Message Details & Raw Source
                </Text>
                <SfMailIcon name="code-slash-outline" size={19} color={theme.textPrimary} />
              </Pressable>
              <Pressable
                onPress={() => {
                  setShowReplyMenu(false);
                  if (activeLatest) {
                    setConfirmBlockMsg(activeLatest);
                  }
                }}
                style={styles.replyRow}
              >
                <Text style={[styles.replyRowText, { color: theme.destructiveRed }]}>
                  Block Contact
                </Text>
                <SfMailIcon name="ban-outline" size={19} color={theme.destructiveRed} />
              </Pressable>
            </View>
          </ScrollView>
          </View>
          </LiquidGlassBackdrop>
          <ProgressiveEdgeScrim theme={theme} edge="bottom" height={46} surfaceColor={theme.sheetGrouped} groupId="mail_reader_actions" />
        </View>
      </IosCardSheet>

      {/* Categorize Sender Card Sheet */}
      <IosCardSheet
        visible={showCategorizeSheet}
        theme={theme}
        backgroundColor={theme.sheetGrouped}
        topOffsetExtra={340}
        useModalLayer
        onDismiss={() => setShowCategorizeSheet(false)}
      >
        <View style={{ flex: 1, backgroundColor: theme.sheetGrouped, padding: 16, gap: 10 }}>
          <Text style={{ color: theme.textSecondary, fontSize: 12, fontWeight: '700', marginLeft: 8, fontFamily: SF_FONT.semibold }}>
            MANUALLY CATEGORIZE SENDER
          </Text>
          <View style={{ backgroundColor: theme.sheetCard, borderRadius: 16, overflow: 'hidden' }}>
            {(
              [
                { id: 'primary', label: 'Primary', icon: 'person', color: '#0A84FF' },
                { id: 'transactions', label: 'Transactions', icon: 'cart', color: '#30D158' },
                { id: 'updates', label: 'Updates', icon: 'chatbubble-ellipses', color: '#5E5CE6' },
                { id: 'promotions', label: 'Promotions', icon: 'megaphone', color: '#FF375F' },
              ] as const
            ).map((cat, idx, arr) => (
              <Pressable
                key={cat.id}
                onPress={() => {
                  setShowCategorizeSheet(false);
                  if (activeLatest) {
                    setConfirmRecat({ msg: activeLatest, cat: cat.id, label: cat.label });
                  }
                }}
                style={[
                  styles.replyRow,
                  idx < arr.length - 1 && {
                    borderBottomWidth: StyleSheet.hairlineWidth,
                    borderBottomColor: theme.separator,
                  },
                ]}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <View style={{ width: 26, height: 26, borderRadius: 7, backgroundColor: cat.color, alignItems: 'center', justifyContent: 'center' }}>
                    <SfMailIcon name={cat.icon} size={14} color="#FFFFFF" />
                  </View>
                  <Text style={[styles.replyRowText, { color: theme.textPrimary }]}>{cat.label}</Text>
                </View>
                {activeLatest?.category === cat.id && (
                  <SfMailIcon name="checkmark" size={19} color={theme.accentBlue} />
                )}
              </Pressable>
            ))}
          </View>
        </View>
      </IosCardSheet>

      {/* Message Details & Raw Source Card Sheet */}
      <IosCardSheet
        visible={inspectorMsg !== null}
        theme={theme}
        backgroundColor={theme.sheetGrouped}
        useModalLayer
        onDismiss={() => setInspectorMsg(null)}
      >
        <View style={[styles.root, { backgroundColor: theme.sheetGrouped }]}>
          <LiquidGlassBackdrop
            groupId="mail_reader_details"
            style={[styles.root, { backgroundColor: theme.sheetGrouped }]}
          >
          <View style={styles.root}>
          <View style={[styles.inspectorHeader, { borderBottomColor: theme.separator }]}>
            <AppleGlassCapsule
            useNativeBackdrop={false}
              theme={theme}
              groupId="mail_reader_details"
              borderRadius={18}
              interactive
              onPress={() => setInspectorMsg(null)}
              style={{ height: 36, paddingHorizontal: 14 }}
              contentStyle={{ alignItems: 'center', justifyContent: 'center' }}
            >
              <Text style={[styles.navText, { color: theme.accentBlue, fontFamily: SF_FONT.semibold }]}>
                Done
              </Text>
            </AppleGlassCapsule>
            <View pointerEvents="none" style={styles.inspectorCenterAbs}>
              <Text
                numberOfLines={1}
                style={[styles.inspectorTitle, { color: theme.textPrimary, fontFamily: SF_FONT.semibold }]}
              >
                Message Details
              </Text>
            </View>
            <AppleGlassCircleButton
            useNativeBackdrop={false}
              theme={theme}
              groupId="mail_reader_details"
              size={36}
              onPress={() => {
                if (rawSource) {
                  void Clipboard.setStringAsync(rawSource);
                  setReaderNotice({ title: 'Copied', subtitle: 'Raw message source copied to clipboard.' });
                }
              }}
            >
              <SfMailIcon
                name="copy-outline"
                size={17}
                color={rawSource ? theme.accentBlue : theme.textTertiary}
              />
            </AppleGlassCircleButton>
          </View>

          {inspectorMsg && (
            <ScrollView overScrollMode="never" contentContainerStyle={{ padding: 16, gap: 14 }}>
              <View style={[styles.inspectorCard, { backgroundColor: theme.sheetCard }]}>
                <Text style={[styles.inspLabel, { color: theme.textSecondary }]}>FROM</Text>
                <Text selectable style={[styles.inspVal, { color: theme.textPrimary }]}>
                  {formatSenderDisplayName(inspectorMsg.fromName, inspectorMsg.fromEmail)} &lt;{inspectorMsg.fromEmail}&gt;
                </Text>

                <Text style={[styles.inspLabel, { color: theme.textSecondary, marginTop: 10 }]}>
                  TO
                </Text>
                <Text selectable style={[styles.inspVal, { color: theme.textPrimary }]}>
                  {inspectorMsg.toList.map((p) => `${formatRecipientClean(p.name, p.email)} <${p.email}>`).join('\n') || '—'}
                </Text>

                {inspectorMsg.ccList.length > 0 && (
                  <>
                    <Text style={[styles.inspLabel, { color: theme.textSecondary, marginTop: 10 }]}>
                      CC
                    </Text>
                    <Text selectable style={[styles.inspVal, { color: theme.textPrimary }]}>
                      {inspectorMsg.ccList.map((p) => `${formatRecipientClean(p.name, p.email)} <${p.email}>`).join('\n')}
                    </Text>
                  </>
                )}

                <Text style={[styles.inspLabel, { color: theme.textSecondary, marginTop: 10 }]}>
                  SECURITY & PRIVACY
                </Text>
                <View style={styles.tlsBadge}>
                  <SfMailIcon name="shield-checkmark-outline" size={16} color={theme.successGreen} />
                  <Text style={[styles.inspVal, { color: theme.successGreen, flex: 1 }]}>
                    {inspectorMsg.headers['Authentication-Results']
                      ? inspectorMsg.headers['Authentication-Results'].slice(0, 110)
                      : 'Encrypted TLS · Tracking Pixels Blocked'}
                  </Text>
                </View>
              </View>

              <Pressable
                onPress={() => void handleOpenRawSource(inspectorMsg)}
                style={[styles.rawBtn, { backgroundColor: theme.sheetCard }]}
              >
                <SfMailIcon name="code-slash-outline" size={18} color={theme.accentBlue} />
                <Text style={[styles.navText, { color: theme.accentBlue }]}>
                  {loadingRaw ? 'Loading Raw Source...' : 'View Raw RFC 822 Source'}
                </Text>
              </Pressable>

              {rawSource && (
                <View style={[styles.inspectorCard, { backgroundColor: theme.sheetCard }]}>
                  <Text selectable style={[styles.rawCode, { color: theme.textSecondary }]}>
                    {rawSource.slice(0, 25_000)}
                  </Text>
                </View>
              )}
            </ScrollView>
          )}
          </View>
          </LiquidGlassBackdrop>
          <ProgressiveEdgeScrim theme={theme} edge="bottom" height={46} surfaceColor={theme.sheetGrouped} groupId="mail_reader_details" />
        </View>
      </IosCardSheet>

      {/* Ask Before Deleting Confirmation Popover */}
      <IosGlassPopover
        visible={confirmTrashMsg !== null}
        theme={theme}
        groupId="mail_reader"
        title={
          confirmTrashMsg &&
          /^(?:trash|bin|deleted(?:\s+(?:items|messages))?|\[gmail\]\/(?:trash|bin))$/i.test(
            confirmTrashMsg.folderName.trim()
          )
            ? 'Delete Permanently?'
            : 'Trash Message?'
        }
        subtitle={
          confirmTrashMsg &&
          /^(?:trash|bin|deleted(?:\s+(?:items|messages))?|\[gmail\]\/(?:trash|bin))$/i.test(
            confirmTrashMsg.folderName.trim()
          )
            ? 'This action cannot be undone.'
            : 'Moved messages can be recovered from Trash.'
        }
        centered
        pillLayout
        onClose={() => setConfirmTrashMsg(null)}
        items={[
          {
            id: 'confirm_trash',
            label:
              confirmTrashMsg &&
              /^(?:trash|bin|deleted(?:\s+(?:items|messages))?|\[gmail\]\/(?:trash|bin))$/i.test(
                confirmTrashMsg.folderName.trim()
              )
                ? 'Delete Permanently'
                : 'Trash Message',
            destructive: true,
            onPress: () => {
              if (confirmTrashMsg) {
                onTrash(confirmTrashMsg);
                onClose();
              }
            },
          },
          { id: 'cancel', label: 'Cancel', primary: true, onPress: () => {} },
        ]}
      />

      <IosGlassPopover
        visible={confirmUnsubMsg !== null}
        theme={theme}
        groupId="mail_reader"
        title="Unsubscribe from Mailing List?"
        subtitle="Mail will unsubscribe from the email list using information provided by the sender."
        centered
        pillLayout
        onClose={() => setConfirmUnsubMsg(null)}
        items={[
          { id: 'cancel', label: 'Cancel', onPress: () => {} },
          {
            id: 'unsub',
            label: 'Unsubscribe',
            destructive: true,
            onPress: () => {
              if (confirmUnsubMsg) void performUnsubscribe(confirmUnsubMsg);
            },
          },
        ]}
      />

      <IosGlassPopover
        visible={confirmBlockMsg !== null}
        theme={theme}
        groupId="mail_reader"
        title={`Block ${confirmBlockMsg ? formatSenderDisplayName(confirmBlockMsg.fromName, confirmBlockMsg.fromEmail) : 'Contact'}?`}
        subtitle="You will no longer see messages from blocked contacts in your Inbox."
        centered
        pillLayout
        onClose={() => setConfirmBlockMsg(null)}
        items={[
          { id: 'cancel', label: 'Cancel', onPress: () => {} },
          {
            id: 'block',
            label: 'Block Contact',
            destructive: true,
            onPress: () => {
              if (confirmBlockMsg) {
                onBlockSender(confirmBlockMsg.fromEmail);
                onClose();
              }
            },
          },
        ]}
      />

      <IosGlassPopover
        visible={confirmRecat !== null}
        theme={theme}
        groupId="mail_reader"
        title={
          confirmRecat
            ? `Recategorize "${formatSenderDisplayName(confirmRecat.msg.fromName, confirmRecat.msg.fromEmail)}" to ${confirmRecat.label}?`
            : ''
        }
        subtitle="All current and future messages from this sender will appear in the selected category."
        centered
        pillLayout
        onClose={() => setConfirmRecat(null)}
        items={[
          {
            id: 'continue',
            label: 'Continue',
            primary: true,
            onPress: () => {
              if (confirmRecat) {
                onCategorizeSender(confirmRecat.msg.fromEmail, confirmRecat.cat);
              }
            },
          },
          { id: 'cancel', label: 'Cancel', onPress: () => {} },
        ]}
      />

      <IosGlassPopover
        visible={readerNotice !== null}
        theme={theme}
        groupId="mail_reader"
        title={readerNotice?.title}
        subtitle={readerNotice?.subtitle}
        centered
        pillLayout
        onClose={() => setReaderNotice(null)}
        items={[{ id: 'ok', label: 'OK', primary: true, onPress: () => {} }]}
      />

      {contactCardTarget !== null && (
      <ContactCardSheetModal
        visible={contactCardTarget !== null}
        contact={contactCardTarget}
        theme={theme}
        isVip={
          contactCardTarget
            ? vipEmails.includes(contactCardTarget.email.toLowerCase())
            : false
        }
        onComposeTo={(toEm) => {
          onClose();
          onComposeNew(toEm);
        }}
        onToggleVip={(em, nm) => {
          void toggleVipSender(em, nm).then((added) => {
            setReaderNotice({
              title: added ? 'Added to VIP' : 'Removed from VIP',
              subtitle: nm,
            });
          });
        }}
        onBlockSender={(em) => {
          onBlockSender(em);
          onClose();
        }}
        onClose={() => setContactCardTarget(null)}
      />
      )}

      {viewerAtt !== null && viewerUri !== null && (
      <AttachmentViewerModal
        visible={viewerAtt !== null && viewerUri !== null}
        attachment={viewerAtt}
        localUri={viewerUri}
        theme={theme}
        onClose={() => {
          setViewerAtt(null);
          setViewerUri(null);
        }}
      />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  floatingTopBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  navText: { fontSize: 15, fontWeight: '600', includeFontPadding: false },
  foundInRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 16,
    paddingBottom: 2,
  },
  foundInText: { fontSize: 12, fontWeight: '500' },
  inlineSubjectWrap: {
    paddingHorizontal: 16,
    paddingBottom: 10,
  },
  compactReaderSubjectSlot: {
    flex: 1,
    minWidth: 0,
    height: 40,
    marginLeft: 12,
    marginRight: 14,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  compactReaderSubject: {
    fontSize: 15.5,
    fontWeight: '600',
    textAlign: 'left',
    includeFontPadding: false,
  },
  subjectText: { fontSize: 22, fontWeight: '700', letterSpacing: -0.3 },
  msgSection: { paddingTop: 4 },
  msgHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 11,
  },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarLetter: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  senderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  senderName: { fontSize: 16, fontWeight: '700', flex: 1 },
  timeText: { fontSize: 12.5, flexShrink: 0 },
  detailsTap: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
    gap: 8,
  },
  toLine: { fontSize: 13.5, flex: 1 },
  detailsLink: { fontSize: 13.5, fontWeight: '600' },
  collapsedSnippet: { fontSize: 13.5, marginTop: 3, lineHeight: 18 },
  bannerBar: {
    marginHorizontal: 16,
    marginBottom: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  bannerText: { flex: 1, fontSize: 12.5, fontWeight: '500' },
  bannerAction: { fontSize: 13, fontWeight: '700' },
  attStrip: { paddingHorizontal: 16, paddingBottom: 10, gap: 8 },
  attChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderRadius: 14,
  },
  attName: { fontSize: 13.5, fontWeight: '600' },
  attSize: { fontSize: 11.5, marginTop: 1 },
  bodyLoader: { padding: 28, alignItems: 'center' },
  inlineBannersWrap: {
    paddingHorizontal: 12,
    paddingTop: 6,
    paddingBottom: 16,
    gap: 10,
  },
  inlineBannerCard: {
    borderRadius: 12,
    overflow: 'hidden',
  },
  bannerPlaceholder: {
    height: 120,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: 16,
  },
  bottomDockWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 16,
    flexDirection: 'row',
  },
  dockBtn: { paddingHorizontal: 11, paddingVertical: 8 },
  replyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  replyRowText: { fontSize: 15.5, fontWeight: '500' },
  inspectorHeader: {
    height: 54,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: StyleSheet.hairlineWidth,
    position: 'relative',
  },
  inspectorCenterAbs: {
    position: 'absolute',
    left: 84,
    right: 84,
    top: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inspectorTitle: { fontSize: 16.5, fontWeight: '700', includeFontPadding: false },
  inspectorCard: { borderRadius: 16, padding: 14 },
  inspLabel: { fontSize: 11, fontWeight: '700', letterSpacing: 0.4, includeFontPadding: false },
  inspVal: { fontSize: 14, marginTop: 3, lineHeight: 20 },
  tlsBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
  rawBtn: {
    borderRadius: 14,
    paddingVertical: 13,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  rawCode: { fontFamily: 'monospace', fontSize: 11.5, lineHeight: 16 },
});




