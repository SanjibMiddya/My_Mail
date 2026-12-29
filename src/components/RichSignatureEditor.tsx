import React, { type ComponentRef, useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SfMailIcon } from './SfMailIcons';
import * as Haptics from 'expo-haptics';
import { readFileAsBase64 } from '../utils/fsBridge';
import { escapeHtmlText, isSafeExternalUrl, sanitizeEmailHtml } from '../utils/htmlSanitizer';
import { MailAttachmentPickerSheet } from './MailAttachmentPickerSheet';
import { WebView } from 'react-native-webview';
import { SF_FONT, type MailThemeTokens } from '../theme/tokens';
import { IosGlassPopover } from './IosGlassPopover';
import { SmoothAccordion } from './SmoothAccordion';

interface Props {
  valueHtml: string;
  theme: MailThemeTokens;
  onChangeHtml: (nextHtml: string) => void;
}

const SIG_COLORS = [
  { id: 'auto', hex: '', swatch: '#8E8E93', label: 'Default' },
  { id: 'navy', hex: '#0F2C59', swatch: '#0F2C59', label: 'Navy' },
  { id: 'blue', hex: '#0A84FF', swatch: '#0A84FF', label: 'Blue' },
  { id: 'gold', hex: '#D99B00', swatch: '#F5B800', label: 'Gold' },
  { id: 'green', hex: '#1B8A4B', swatch: '#30D158', label: 'Green' },
  { id: 'red', hex: '#D93025', swatch: '#FF453A', label: 'Red' },
  { id: 'slate', hex: '#5F6368', swatch: '#636366', label: 'Grey' },
] as const;

export function normalizeSignatureToHtml(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/<[a-z][\s\S]*>/i.test(trimmed)) {
    // Strip dead cid: or broken empty img tags automatically
    return trimmed.replace(/<img\b[^>]*src\s*=\s*["']\s*(?:cid:|webkit-fake-url:|about:blank)?[^"']*["'][^>]*>/gi, (tag) => {
      if (/src\s*=\s*["'](?:data:image\/|https?:\/\/)/i.test(tag)) return tag;
      return '';
    });
  }
  return trimmed
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\n/g, '<br/>');
}

function buildSigEditorHtml(initialHtml: string, isDark: boolean): string {
  const safeInitial = JSON.stringify(sanitizeEmailHtml(normalizeSignatureToHtml(initialHtml)));
  const textColor = isDark ? '#FFFFFF' : '#1C1C1E';
  const placeholderColor = isDark ? 'rgba(235,235,245,0.34)' : 'rgba(60,60,67,0.36)';
  const bg = isDark ? '#2C2C2E' : '#FFFFFF';

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: https:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none';" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
<style>
  * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
  html, body {
    margin: 0;
    padding: 0;
    background: ${bg};
    color: ${textColor};
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif !important;
    font-size: 14.5px;
    line-height: 1.48;
  }
  #sig-editor {
    min-height: 120px;
    padding: 12px 14px 16px 14px;
    outline: none;
    word-wrap: break-word;
    overflow-wrap: break-word;
  }
  #sig-editor * {
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif !important;
  }
  #sig-editor:empty:before {
    content: "Type or paste your signature (supports bold, colors & logo images)...";
    color: ${placeholderColor};
    pointer-events: none;
  }
  #sig-editor img {
    max-width: 100%;
    height: auto;
    border-radius: 6px;
    margin-top: 6px;
    display: block;
  }
  #sig-editor a { color: #0A84FF; text-decoration: underline; }
</style>
</head>
<body>
<div id="sig-editor" contenteditable="true" spellcheck="true"></div>
<script>
  (function() {
    var ed = document.getElementById('sig-editor');
    var savedRange = null;

    function pruneBrokenImages() {
      var imgs = ed.querySelectorAll('img');
      imgs.forEach(function(img) {
        var src = (img.getAttribute('src') || '').trim();
        if (!src || (src.indexOf('data:image/') !== 0 && src.indexOf('http') !== 0)) {
          img.remove();
          return;
        }
        img.onerror = function() { img.remove(); setTimeout(report, 20); };
        if (img.complete && img.naturalWidth === 0) {
          img.remove();
        }
      });
    }

    function saveSel() {
      try {
        var sel = window.getSelection();
        if (sel && sel.rangeCount > 0) {
          var rng = sel.getRangeAt(0);
          if (ed.contains(rng.commonAncestorContainer)) {
            savedRange = rng.cloneRange();
          }
        }
      } catch (e) {}
    }

    function restoreSel() {
      if (!savedRange) return;
      try {
        var sel = window.getSelection();
        if (sel) {
          sel.removeAllRanges();
          sel.addRange(savedRange);
        }
      } catch (e) {}
    }

    ed.innerHTML = ${safeInitial};
    pruneBrokenImages();

    function report() {
      pruneBrokenImages();
      var h = Math.max(ed.scrollHeight || 130, 130);
      if (window.ReactNativeWebView) {
        window.ReactNativeWebView.postMessage(JSON.stringify({
          type: 'change',
          html: ed.innerHTML,
          height: h
        }));
      }
    }

    document.addEventListener('selectionchange', saveSel);
    ed.addEventListener('input', function() { saveSel(); report(); });
    ed.addEventListener('blur', report);
    ed.addEventListener('keyup', function() { saveSel(); report(); });
    ed.addEventListener('paste', function() { setTimeout(report, 60); });

    window.__sigExec = function(cmd, val) {
      ed.focus();
      restoreSel();
      try {
        document.execCommand(cmd, false, val === undefined ? null : val);
        saveSel();
      } catch (e) {}
      setTimeout(report, 30);
    };

    window.__sigInsertHtml = function(snippet) {
      ed.focus();
      restoreSel();
      try {
        if (!document.execCommand('insertHTML', false, snippet)) {
          ed.innerHTML = ed.innerHTML + snippet;
        }
      } catch (e) {
        ed.innerHTML = ed.innerHTML + snippet;
      }
      setTimeout(report, 60);
    };

    window.__sigCleanFormatting = function() {
      var imgsHtml = '';
      ed.querySelectorAll('img').forEach(function(img) {
        var src = img.getAttribute('src') || '';
        if (src.indexOf('data:image/') === 0) {
          imgsHtml += '<br/><img src="' + src + '" alt="Logo" style="max-width:240px;height:auto;display:block;margin-top:6px;" />';
        }
      });
      var plain = (ed.innerText || '').trim()
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/\\n/g, '<br/>');
      ed.innerHTML = plain + imgsHtml;
      setTimeout(report, 40);
    };

    window.__sigRemoveImages = function() {
      var imgs = ed.querySelectorAll('img');
      imgs.forEach(function(img) { img.remove(); });
      setTimeout(report, 30);
    };

    window.__sigSetHtml = function(nextHtml) {
      if (ed.innerHTML !== nextHtml) {
        ed.innerHTML = nextHtml;
        pruneBrokenImages();
        setTimeout(report, 40);
      }
    };

    window.addEventListener('load', report);
    setTimeout(report, 100);
  })();
</script>
</body>
</html>`;
}

const RichSignatureEditorInner: React.FC<Props> = ({
  valueHtml,
  theme,
  onChangeHtml,
}) => {
  const webRef = useRef<ComponentRef<typeof WebView> | null>(null);
  const lastEmittedRef = useRef<string>(normalizeSignatureToHtml(valueHtml));
  const [editorHeight, setEditorHeight] = useState(148);
  const [sigPainted, setSigPainted] = useState(false);
  const [showLinkInput, setShowLinkInput] = useState(false);
  const [showLogoPicker, setShowLogoPicker] = useState(false);
  const [linkText, setLinkText] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [notice, setNotice] = useState<{ title: string; subtitle: string } | null>(null);

  const isDark = theme.mode === 'dark';
  useEffect(() => {
    setSigPainted(false);
    const t = setTimeout(() => setSigPainted(true), 180);
    return () => clearTimeout(t);
  }, [isDark]);

  const initialSourceHtml = useMemo(
    () => buildSigEditorHtml(valueHtml, isDark),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isDark]
  );

  useEffect(() => {
    const norm = normalizeSignatureToHtml(valueHtml);
    if (norm !== lastEmittedRef.current) {
      lastEmittedRef.current = norm;
      webRef.current?.injectJavaScript(
        `window.__sigSetHtml && window.__sigSetHtml(${JSON.stringify(norm)}); true;`
      );
    }
  }, [valueHtml]);

  const execCmd = (cmd: string, val?: string) => {
    void Haptics.selectionAsync();
    const arg = val !== undefined ? JSON.stringify(val) : 'undefined';
    webRef.current?.injectJavaScript(`window.__sigExec && window.__sigExec(${JSON.stringify(cmd)}, ${arg}); true;`);
  };

  const handleInsertLogoImage = () => {
    void Haptics.selectionAsync();
    setShowLogoPicker(true);
  };

  const handlePickedLogoAttachments = async (items: Array<{ uri: string; mimeType: string }>) => {
    const first = items[0];
    if (!first) return;
    try {
      const b64 = await readFileAsBase64(first.uri);
      if (!b64) {
        setNotice({
          title: 'Image Unavailable',
          subtitle: 'Could not read image data. Please pick a PNG or JPEG logo.',
        });
        return;
      }
      const rawMime = (first.mimeType || 'image/png').toLowerCase();
      const mime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
      const cleanB64 = b64.replace(/\s+/g, '');
      const dataUri = `data:${mime};base64,${cleanB64}`;
      const imgTag = `<br/><img src="${dataUri}" alt="Logo" width="220" style="max-width:240px;height:auto;display:block;margin-top:6px;" /><br/>`;
      webRef.current?.injectJavaScript(
        `window.__sigInsertHtml && window.__sigInsertHtml(${JSON.stringify(imgTag)}); true;`
      );
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch {
      setNotice({ title: 'Gallery Error', subtitle: 'Could not embed logo image.' });
    }
  };

  const handleInsertLink = () => {
    const cleanUrl = linkUrl.trim();
    if (!cleanUrl) {
      setShowLinkInput(false);
      return;
    }
    const candidateHref = /^(https?:|mailto:|tel:)/i.test(cleanUrl) ? cleanUrl : `https://${cleanUrl}`;
    if (!isSafeExternalUrl(candidateHref, { allowHttp: true, allowMailtoTel: true })) {
      setNotice({ title: 'Invalid Link', subtitle: 'Only valid https://, http://, mailto:, or tel: links are allowed.' });
      return;
    }
    const href = escapeHtmlText(candidateHref);
    const label = escapeHtmlText(linkText.trim() || cleanUrl);
    const anchor = `<a href="${href}" style="color:#0A84FF;">${label}</a>`;
    webRef.current?.injectJavaScript(
      `window.__sigInsertHtml && window.__sigInsertHtml(${JSON.stringify(anchor)}); true;`
    );
    setLinkText('');
    setLinkUrl('');
    setShowLinkInput(false);
  };

  const chipBg = isDark ? 'rgba(255,255,255,0.09)' : 'rgba(118,118,128,0.11)';

  return (
    <View style={[styles.wrap, { backgroundColor: theme.sheetCard }]}>
      {/* Live WYSIWYG HTML Signature Editor ON TOP (so Android Cut/Copy/Paste NEVER covers toolbar!) */}
      <WebView
        ref={webRef}
        originWhitelist={['about:blank', 'data:*']}
        allowFileAccess={false}
        onShouldStartLoadWithRequest={(req) => !req.url || req.url === 'about:blank' || req.url.startsWith('data:text/html')}
        source={{ html: initialSourceHtml }}
        androidLayerType="hardware"
        scrollEnabled={false}
        nestedScrollEnabled={false}
        javaScriptEnabled
        hideKeyboardAccessoryView
        onLoadEnd={() => setSigPainted(true)}
        style={{
          width: '100%',
          height: Math.min(Math.max(editorHeight, 136), 460),
          backgroundColor: theme.sheetCard,
          opacity: sigPainted ? 1 : 0.01,
        }}
        onMessage={(ev) => {
          try {
            const msg = JSON.parse(ev.nativeEvent.data) as {
              type?: string;
              html?: string;
              height?: number;
            };
            if (msg.type === 'change') {
              if (typeof msg.height === 'number' && msg.height > 80) {
                setEditorHeight(Math.ceil(msg.height) + 12);
              }
              if (typeof msg.html === 'string') {
                lastEmittedRef.current = msg.html;
                onChangeHtml(msg.html);
              }
            }
          } catch {
            // Ignore malformed WebView message
          }
        }}
      />

      <SmoothAccordion expanded={showLinkInput}>
        <View style={[styles.linkBar, { borderTopColor: theme.separator }]}>
          <TextInput
            value={linkText}
            onChangeText={setLinkText}
            placeholder="Label (e.g. +91 9830...)"
            placeholderTextColor={theme.textTertiary}
            style={[styles.linkField, { color: theme.textPrimary, backgroundColor: chipBg }]}
          />
          <TextInput
            value={linkUrl}
            onChangeText={setLinkUrl}
            placeholder="URL / tel: / mailto:"
            placeholderTextColor={theme.textTertiary}
            autoCapitalize="none"
            autoCorrect={false}
            style={[styles.linkField, { color: theme.textPrimary, backgroundColor: chipBg }]}
          />
          <Pressable
            onPress={handleInsertLink}
            style={[styles.linkAddBtn, { backgroundColor: theme.accentBlue }]}
          >
            <Text style={{ color: '#FFFFFF', fontSize: 13, fontWeight: '600', fontFamily: SF_FONT.semibold }}>
              Insert
            </Text>
          </Pressable>
        </View>
      </SmoothAccordion>

      {/* Rich Signature Formatting Toolbar BELOW Editor (always 1-tap reachable!) */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="always"
        contentContainerStyle={[styles.toolbar, { borderTopColor: theme.separator }]}
      >
        <Pressable onPress={() => execCmd('bold')} style={[styles.toolBtn, { backgroundColor: chipBg }]}>
          <Text style={[styles.toolText, { color: theme.textPrimary, fontWeight: '800' }]}>B</Text>
        </Pressable>
        <Pressable onPress={() => execCmd('italic')} style={[styles.toolBtn, { backgroundColor: chipBg }]}>
          <Text style={[styles.toolText, { color: theme.textPrimary, fontStyle: 'italic' }]}>I</Text>
        </Pressable>
        <Pressable onPress={() => execCmd('underline')} style={[styles.toolBtn, { backgroundColor: chipBg }]}>
          <Text style={[styles.toolText, { color: theme.textPrimary, textDecorationLine: 'underline' }]}>U</Text>
        </Pressable>

        <View style={[styles.vDiv, { backgroundColor: theme.separator }]} />

        {SIG_COLORS.map((c) => (
          <Pressable
            key={c.id}
            onPress={() => execCmd('foreColor', c.hex || (isDark ? '#FFFFFF' : '#1C1C1E'))}
            style={[
              styles.colorDot,
              {
                backgroundColor: c.swatch,
                borderColor: theme.separator,
              },
            ]}
          />
        ))}

        <View style={[styles.vDiv, { backgroundColor: theme.separator }]} />

        <Pressable
          onPress={() => {
            void Haptics.selectionAsync();
            setShowLinkInput((v) => !v);
          }}
          style={[styles.toolPill, { backgroundColor: chipBg }]}
        >
          <SfMailIcon name="link-outline" size={15} color={theme.accentBlue} />
          <Text style={[styles.toolPillText, { color: theme.accentBlue, fontFamily: SF_FONT.semibold }]}>
            Link
          </Text>
        </Pressable>

        <Pressable
          onPress={handleInsertLogoImage}
          style={[styles.toolPill, { backgroundColor: 'rgba(10,132,255,0.14)' }]}
        >
          <SfMailIcon name="image-outline" size={15} color={theme.accentBlue} />
          <Text style={[styles.toolPillText, { color: theme.accentBlue, fontFamily: SF_FONT.semibold }]}>
            Add Logo
          </Text>
        </Pressable>

        <Pressable
          onPress={() => {
            void Haptics.selectionAsync();
            webRef.current?.injectJavaScript('window.__sigCleanFormatting && window.__sigCleanFormatting(); true;');
          }}
          style={[styles.toolPill, { backgroundColor: chipBg }]}
        >
          <SfMailIcon name="sparkles-outline" size={14} color={theme.textSecondary} />
          <Text style={[styles.toolPillText, { color: theme.textSecondary, fontFamily: SF_FONT.medium }]}>
            Clean
          </Text>
        </Pressable>

        <Pressable
          onPress={() => {
            void Haptics.selectionAsync();
            webRef.current?.injectJavaScript('window.__sigRemoveImages && window.__sigRemoveImages(); true;');
          }}
          style={[styles.toolBtn, { backgroundColor: chipBg }]}
        >
          <SfMailIcon name="trash-outline" size={15} color={theme.destructiveRed} />
        </Pressable>
      </ScrollView>

      <MailAttachmentPickerSheet
        visible={showLogoPicker}
        initialTab="media"
        existingBytes={0}
        theme={theme}
        mode="image_only"
        title="Insert Signature Logo"
        confirmLabel="Insert"
        allowMultiple={false}
        onAttach={(picked) => void handlePickedLogoAttachments(picked)}
        onClose={() => setShowLogoPicker(false)}
      />

      <IosGlassPopover
        visible={notice !== null}
        theme={theme}
        title={notice?.title}
        subtitle={notice?.subtitle}
        centered
        pillLayout
        onClose={() => setNotice(null)}
        items={[{ id: 'ok', label: 'OK', primary: true, onPress: () => {} }]}
      />
    </View>
  );
};

export const RichSignatureEditor = React.memo(RichSignatureEditorInner);

const styles = StyleSheet.create({
  wrap: {
    borderRadius: 18,
    overflow: 'hidden',
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  toolBtn: {
    width: 32,
    height: 32,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toolText: { fontSize: 14.5, includeFontPadding: false },
  vDiv: { width: StyleSheet.hairlineWidth, height: 18, marginHorizontal: 2 },
  colorDot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: StyleSheet.hairlineWidth,
  },
  toolPill: {
    height: 32,
    paddingHorizontal: 10,
    borderRadius: 999,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  toolPillText: { fontSize: 12.5, fontWeight: '600', includeFontPadding: false },
  linkBar: {
    padding: 10,
    gap: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  linkField: {
    height: 36,
    borderRadius: 10,
    paddingHorizontal: 10,
    fontSize: 13.5,
  },
  linkAddBtn: {
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

