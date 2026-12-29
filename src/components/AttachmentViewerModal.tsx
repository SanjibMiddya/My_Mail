import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SfMailIcon } from './SfMailIcons';
import * as FileSystem from 'expo-file-system/legacy';
import * as Haptics from 'expo-haptics';
import { Image as ExpoImage } from 'expo-image';
import * as Sharing from 'expo-sharing';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import {
  getPdfPageCount,
  LiquidGlassBackdrop,
  openMediaInDefaultViewer,
  renderPdfPage,
  type PdfRenderedPage,
} from '../../modules/liquid-glass';
import { AppleGlassCapsule, AppleGlassCircleButton } from './AppleMailGlass';
import { ProgressiveEdgeScrim } from './ProgressiveEdgeScrim';
import { IosCardSheet } from './IosCardSheet';
import { IosGlassPopover } from './IosGlassPopover';
import { SF_FONT, type MailThemeTokens } from '../theme/tokens';
import type { MailAttachment } from '../types/mail';
import { formatBytes, readFileAsUtf8 } from '../utils/fsBridge';

interface Props {
  visible: boolean;
  attachment: MailAttachment | null;
  localUri: string | null;
  theme: MailThemeTokens;
  onClose: () => void;
}

const ATT_VIEWER_GROUP = 'mail_att_viewer';
const ZOOM_EASE = Easing.bezier(0.22, 1, 0.36, 1);

function normalizeFileUri(uri: string | null): string | null {
  if (!uri) return null;
  const trimmed = uri.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/')) return `file://${trimmed}`;
  return trimmed;
}

const AttachmentViewerModalInner: React.FC<Props> = ({
  visible,
  attachment,
  localUri,
  theme,
  onClose,
}) => {
  const { width: winW, height: winH } = useWindowDimensions();
  const safeUri = useMemo(() => normalizeFileUri(localUri), [localUri]);

  const [loading, setLoading] = useState(false);
  const [pdfPageCount, setPdfPageCount] = useState(0);
  const [pdfPageIdx, setPdfPageIdx] = useState(0);
  const [notice, setNotice] = useState<{ title: string; subtitle: string } | null>(null);
  const [renderedPdf, setRenderedPdf] = useState<PdfRenderedPage | null>(null);
  const [textContent, setTextContent] = useState<string | null>(null);
  const [imgAspect, setImgAspect] = useState<number | null>(null);
  const [imgLoadFailed, setImgLoadFailed] = useState(false);
  const [fileMissing, setFileMissing] = useState(false);

  // Real Android + iOS hardware-accelerated Pinch + Double-Tap + Pan zoom for images!
  const zoomScale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const panX = useSharedValue(0);
  const panY = useSharedValue(0);
  const savedPanX = useSharedValue(0);
  const savedPanY = useSharedValue(0);

  const resetZoom = () => {
    zoomScale.value = 1;
    savedScale.value = 1;
    panX.value = 0;
    panY.value = 0;
    savedPanX.value = 0;
    savedPanY.value = 0;
  };

  const mime = (attachment?.mimeType ?? '').toLowerCase();
  const fileName = attachment?.fileName ?? 'Attachment';
  const isImage = mime.startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp|heic)$/i.test(fileName);
  const isPdf = mime === 'application/pdf' || /\.pdf$/i.test(fileName);
  const isText =
    mime.startsWith('text/') ||
    mime === 'application/json' ||
    /\.(txt|csv|json|xml|md|log|ics|eml)$/i.test(fileName);

  useEffect(() => {
    if (!visible || !safeUri) return;
    let active = true;
    resetZoom();

    const loadPreview = async () => {
      setLoading(isPdf || isText);
      setRenderedPdf(null);
      setTextContent(null);
      setPdfPageCount(0);
      setPdfPageIdx(0);
      setFileMissing(false);
      setImgLoadFailed(false);
      setImgAspect(null);

      try {
        if (!safeUri.startsWith('content://')) {
          const info = await FileSystem.getInfoAsync(safeUri).catch(() => ({ exists: false, size: 0 }));
          if (!active) return;
          if (!info.exists || (info.size ?? 0) === 0) {
            setFileMissing(true);
            return;
          }
        }
        if (isPdf) {
          const cnt = await getPdfPageCount(safeUri).catch(() => 0);
          if (!active) return;
          setPdfPageCount(cnt);
          if (cnt > 0) {
            const page = await renderPdfPage(safeUri, 0, Math.min(1600, Math.round(winW * 3))).catch(() => null);
            if (active) setRenderedPdf(page);
          }
        } else if (isText) {
          const txt = await readFileAsUtf8(safeUri, 80_000).catch(() => null);
          if (active) setTextContent(txt);
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadPreview();
    return () => {
      active = false;
    };
  }, [visible, safeUri, isPdf, isText, winW]);

  const imageGesture = useMemo(() => {
    const pinch = Gesture.Pinch()
      .onStart(() => {
        savedScale.value = zoomScale.value;
      })
      .onUpdate((ev) => {
        const next = Math.max(1, Math.min(4, savedScale.value * ev.scale));
        zoomScale.value = next;
        if (next <= 1.02) {
          panX.value = 0;
          panY.value = 0;
        }
      })
      .onEnd(() => {
        if (zoomScale.value < 1.05) {
          zoomScale.value = withTiming(1, { duration: 200, easing: ZOOM_EASE });
          panX.value = withTiming(0, { duration: 200, easing: ZOOM_EASE });
          panY.value = withTiming(0, { duration: 200, easing: ZOOM_EASE });
          savedScale.value = 1;
          savedPanX.value = 0;
          savedPanY.value = 0;
        } else {
          savedScale.value = zoomScale.value;
        }
      });

    const pan = Gesture.Pan()
      .minDistance(4)
      .onStart(() => {
        savedPanX.value = panX.value;
        savedPanY.value = panY.value;
      })
      .onUpdate((ev) => {
        if (zoomScale.value <= 1.04) return;
        const maxX = (winW * (zoomScale.value - 1)) * 0.55;
        const maxY = (winH * 0.65 * (zoomScale.value - 1)) * 0.55;
        panX.value = Math.max(-maxX, Math.min(maxX, savedPanX.value + ev.translationX));
        panY.value = Math.max(-maxY, Math.min(maxY, savedPanY.value + ev.translationY));
      })
      .onEnd(() => {
        savedPanX.value = panX.value;
        savedPanY.value = panY.value;
      });

    const doubleTap = Gesture.Tap()
      .numberOfTaps(2)
      .onEnd(() => {
        if (zoomScale.value > 1.2) {
          zoomScale.value = withTiming(1, { duration: 220, easing: ZOOM_EASE });
          panX.value = withTiming(0, { duration: 220, easing: ZOOM_EASE });
          panY.value = withTiming(0, { duration: 220, easing: ZOOM_EASE });
          savedScale.value = 1;
          savedPanX.value = 0;
          savedPanY.value = 0;
        } else {
          zoomScale.value = withTiming(2.5, { duration: 240, easing: ZOOM_EASE });
          savedScale.value = 2.5;
        }
      });

    return Gesture.Simultaneous(pinch, pan, doubleTap);
  }, [panX, panY, savedPanX, savedPanY, savedScale, winH, winW, zoomScale]);

  const zoomAnimStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: panX.value },
      { translateY: panY.value },
      { scale: zoomScale.value },
    ],
  }));

  const goPdfPage = async (nextIdx: number) => {
    if (!safeUri || nextIdx < 0 || nextIdx >= pdfPageCount) return;
    void Haptics.selectionAsync();
    setLoading(true);
    setPdfPageIdx(nextIdx);
    try {
      const page = await renderPdfPage(safeUri, nextIdx, Math.min(1600, Math.round(winW * 3)));
      setRenderedPdf(page);
    } catch {
      setNotice({ title: 'Page Error', subtitle: 'Could not render this PDF page.' });
    } finally {
      setLoading(false);
    }
  };

  const handleShare = async () => {
    if (!safeUri) return;
    void Haptics.selectionAsync();
    const avail = await Sharing.isAvailableAsync();
    if (!avail) {
      setNotice({ title: 'Unavailable', subtitle: 'Android sharing is unavailable on this device.' });
      return;
    }
    await Sharing.shareAsync(safeUri, {
      mimeType: attachment?.mimeType || '*/*',
      dialogTitle: `Save or Share ${fileName}`,
    });
  };

  const handleOpenExternal = () => {
    if (!safeUri) return;
    void Haptics.selectionAsync();
    const ok = openMediaInDefaultViewer(safeUri, attachment?.mimeType || '*/*');
    if (!ok) {
      void handleShare();
    }
  };

  const maxImgW = Math.max(240, winW - 24);
  const maxImgH = Math.max(260, winH * 0.72);
  const computedImgBox = useMemo(() => {
    if (!imgAspect) return { width: maxImgW, height: Math.min(maxImgW, maxImgH) };
    const safeRatio = Math.max(0.25, Math.min(4.0, imgAspect));
    let w = maxImgW;
    let h = w / safeRatio;
    if (h > maxImgH) {
      h = maxImgH;
      w = h * safeRatio;
    }
    return { width: Math.round(w), height: Math.round(h) };
  }, [imgAspect, maxImgH, maxImgW]);

  return (
    <IosCardSheet
      visible={visible}
      theme={theme}
      backgroundColor={theme.sheetSurface}
      useModalLayer
      onDismiss={onClose}
    >
      <GestureHandlerRootView style={[styles.root, { backgroundColor: theme.sheetSurface }]}>
        <LiquidGlassBackdrop
          groupId={ATT_VIEWER_GROUP}
          style={[styles.root, { backgroundColor: theme.sheetSurface }]}
        >
          <View style={styles.root}>
            <View style={[styles.topBar, { borderBottomColor: theme.separator }]}>
              <AppleGlassCapsule
                useNativeBackdrop={false}
                theme={theme}
                groupId={ATT_VIEWER_GROUP}
                borderRadius={18}
                interactive
                onPress={onClose}
                style={{ height: 36, paddingHorizontal: 14 }}
                contentStyle={{ alignItems: 'center', justifyContent: 'center' }}
              >
                <Text style={[styles.navText, { color: theme.accentBlue, fontFamily: SF_FONT.semibold }]}>
                  Done
                </Text>
              </AppleGlassCapsule>

              <View pointerEvents="none" style={styles.titleWrap}>
                <Text numberOfLines={1} style={[styles.title, { color: theme.textPrimary, fontFamily: SF_FONT.semibold }]}>
                  {fileName}
                </Text>
                <Text style={[styles.subtitle, { color: theme.textSecondary, fontFamily: SF_FONT.regular }]}>
                  {formatBytes(attachment?.sizeBytes ?? 0)}
                  {isPdf && pdfPageCount > 0 ? ` · Page ${pdfPageIdx + 1} / ${pdfPageCount}` : ''}
                </Text>
              </View>

              <View style={styles.topRight}>
                <AppleGlassCircleButton
                  useNativeBackdrop={false}
                  theme={theme}
                  groupId={ATT_VIEWER_GROUP}
                  size={36}
                  onPress={handleOpenExternal}
                >
                  <SfMailIcon name="open-outline" size={17} color={theme.accentBlue} />
                </AppleGlassCircleButton>
                <AppleGlassCircleButton
                  useNativeBackdrop={false}
                  theme={theme}
                  groupId={ATT_VIEWER_GROUP}
                  size={36}
                  onPress={() => void handleShare()}
                >
                  <SfMailIcon name="share-outline" size={17} color={theme.accentBlue} />
                </AppleGlassCircleButton>
              </View>
            </View>

            <View style={styles.body}>
              {loading ? (
                <Animated.View entering={FadeIn.duration(160)} style={styles.center}>
                  <ActivityIndicator size="large" color={theme.accentBlue} />
                  <Text style={[styles.hint, { color: theme.textSecondary }]}>
                    Rendering preview...
                  </Text>
                </Animated.View>
              ) : fileMissing ? (
                <View style={styles.center}>
                  <SfMailIcon name="alert-circle-outline" size={44} color={theme.destructiveRed} />
                  <Text style={[styles.title, { color: theme.textPrimary, marginTop: 6 }]}>
                    File unavailable offline
                  </Text>
                  <Text style={[styles.hint, { color: theme.textSecondary }]}>
                    Close and tap the attachment again to re-download it.
                  </Text>
                </View>
              ) : isImage && safeUri && !imgLoadFailed ? (
                <View style={styles.zoomStage}>
                  <GestureDetector gesture={imageGesture}>
                    <Animated.View style={[styles.zoomTarget, zoomAnimStyle]}>
                      <ExpoImage
                        source={{ uri: safeUri }}
                        cachePolicy="memory-disk"
                        contentFit="contain"
                        onLoad={(ev) => {
                          const w = ev.source?.width ?? 0;
                          const h = ev.source?.height ?? 0;
                          if (w > 0 && h > 0) setImgAspect(w / h);
                        }}
                        onError={() => setImgLoadFailed(true)}
                        style={{
                          width: computedImgBox.width,
                          height: computedImgBox.height,
                          borderRadius: 10,
                        }}
                      />
                    </Animated.View>
                  </GestureDetector>
                  <Text
                    pointerEvents="none"
                    style={[styles.zoomHint, { color: theme.textTertiary, fontFamily: SF_FONT.regular }]}
                  >
                    Pinch or double-tap to zoom
                  </Text>
                </View>
              ) : isPdf && renderedPdf ? (
                <View style={styles.root}>
                  <ScrollView overScrollMode="never" contentContainerStyle={styles.pdfScroll}>
                    <ExpoImage
                      source={{ uri: normalizeFileUri(renderedPdf.uri) ?? renderedPdf.uri }}
                      cachePolicy="memory-disk"
                      contentFit="contain"
                      style={{
                        width: '100%',
                        aspectRatio: renderedPdf.width / Math.max(1, renderedPdf.height),
                        backgroundColor: '#FFFFFF',
                        borderRadius: 8,
                      }}
                    />
                  </ScrollView>
                  {pdfPageCount > 1 && (
                    <Animated.View entering={FadeInDown.duration(200)} style={[styles.pdfPager, { backgroundColor: theme.sheetCard, borderTopColor: theme.separator }]}>
                      <Pressable
                        onPress={() => void goPdfPage(pdfPageIdx - 1)}
                        disabled={pdfPageIdx <= 0}
                        style={styles.pagerBtn}
                      >
                        <SfMailIcon
                          name="chevron-back"
                          size={20}
                          color={pdfPageIdx > 0 ? theme.accentBlue : theme.textTertiary}
                        />
                        <Text
                          style={{
                            color: pdfPageIdx > 0 ? theme.accentBlue : theme.textTertiary,
                            fontWeight: '600',
                          }}
                        >
                          Prev
                        </Text>
                      </Pressable>
                      <Text style={{ color: theme.textSecondary, fontWeight: '600' }}>
                        {pdfPageIdx + 1} of {pdfPageCount}
                      </Text>
                      <Pressable
                        onPress={() => void goPdfPage(pdfPageIdx + 1)}
                        disabled={pdfPageIdx >= pdfPageCount - 1}
                        style={styles.pagerBtn}
                      >
                        <Text
                          style={{
                            color: pdfPageIdx < pdfPageCount - 1 ? theme.accentBlue : theme.textTertiary,
                            fontWeight: '600',
                          }}
                        >
                          Next
                        </Text>
                        <SfMailIcon
                          name="chevron-forward"
                          size={20}
                          color={pdfPageIdx < pdfPageCount - 1 ? theme.accentBlue : theme.textTertiary}
                        />
                      </Pressable>
                    </Animated.View>
                  )}
                </View>
              ) : isText && textContent !== null ? (
                <ScrollView overScrollMode="never" contentContainerStyle={{ padding: 16 }}>
                  <Text selectable style={[styles.textDoc, { color: theme.textPrimary }]}>
                    {textContent}
                  </Text>
                </ScrollView>
              ) : (
                <View style={styles.center}>
                  <SfMailIcon name="document-text-outline" size={48} color={theme.accentBlue} />
                  <Text style={[styles.title, { color: theme.textPrimary, marginTop: 8 }]}>
                    {fileName}
                  </Text>
                  <Text style={[styles.hint, { color: theme.textSecondary }]}>
                    {attachment?.mimeType || 'File'} · {formatBytes(attachment?.sizeBytes ?? 0)}
                  </Text>
                  <Pressable
                    onPress={handleOpenExternal}
                    style={[styles.openCta, { backgroundColor: theme.accentBlue }]}
                  >
                    <Text style={styles.openCtaText}>Open in Android App</Text>
                  </Pressable>
                </View>
              )}
            </View>
          </View>
        </LiquidGlassBackdrop>
        <ProgressiveEdgeScrim theme={theme} edge="bottom" height={40} surfaceColor={theme.sheetSurface} groupId={ATT_VIEWER_GROUP} />

        <IosGlassPopover
          visible={notice !== null}
          theme={theme}
          groupId={ATT_VIEWER_GROUP}
          title={notice?.title}
          subtitle={notice?.subtitle}
          centered
          pillLayout
          onClose={() => setNotice(null)}
          items={[{ id: 'ok', label: 'OK', primary: true, onPress: () => {} }]}
        />
      </GestureHandlerRootView>
    </IosCardSheet>
  );
};

export const AttachmentViewerModal = React.memo(AttachmentViewerModalInner);

const styles = StyleSheet.create({
  root: { flex: 1 },
  topBar: {
    height: 54,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: StyleSheet.hairlineWidth,
    position: 'relative',
  },
  navText: { fontSize: 15, fontWeight: '600', includeFontPadding: false },
  titleWrap: {
    position: 'absolute',
    left: 92,
    right: 92,
    top: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 15, fontWeight: '700', includeFontPadding: false },
  subtitle: { fontSize: 11.5, marginTop: 1, includeFontPadding: false },
  topRight: { flexDirection: 'row', gap: 6, justifyContent: 'flex-end' },
  body: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 8 },
  hint: { fontSize: 13.5, textAlign: 'center' },
  zoomStage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    paddingHorizontal: 12,
    paddingBottom: 26,
  },
  zoomTarget: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomHint: {
    position: 'absolute',
    bottom: 14,
    fontSize: 12,
  },
  pdfScroll: { padding: 12 },
  pdfPager: {
    height: 50,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  pagerBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, padding: 6 },
  textDoc: { fontFamily: 'monospace', fontSize: 13, lineHeight: 20 },
  openCta: {
    marginTop: 12,
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: 999,
  },
  openCtaText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700', includeFontPadding: false },
});
