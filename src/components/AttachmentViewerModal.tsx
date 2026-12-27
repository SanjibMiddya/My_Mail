import React, { useEffect, useState } from 'react';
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
import Animated, { FadeIn, FadeInDown, FadeOut } from 'react-native-reanimated';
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

const AttachmentViewerModalInner: React.FC<Props> = ({
  visible,
  attachment,
  localUri,
  theme,
  onClose,
}) => {
  const { width: winW } = useWindowDimensions();
  const [loading, setLoading] = useState(false);
  const [pdfPageCount, setPdfPageCount] = useState(0);
  const [pdfPageIdx, setPdfPageIdx] = useState(0);
  const [notice, setNotice] = useState<{ title: string; subtitle: string } | null>(null);
  const [renderedPdf, setRenderedPdf] = useState<PdfRenderedPage | null>(null);
  const [textContent, setTextContent] = useState<string | null>(null);
  const [imgAspect, setImgAspect] = useState<number>(1.0);
  const [fileMissing, setFileMissing] = useState(false);

  const mime = (attachment?.mimeType ?? '').toLowerCase();
  const fileName = attachment?.fileName ?? 'Attachment';
  const isImage = mime.startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp|heic)$/i.test(fileName);
  const isPdf = mime === 'application/pdf' || /\.pdf$/i.test(fileName);
  const isText =
    mime.startsWith('text/') ||
    mime === 'application/json' ||
    /\.(txt|csv|json|xml|md|log|ics|eml)$/i.test(fileName);

  useEffect(() => {
    if (!visible || !localUri) return;
    let active = true;

    const loadPreview = async () => {
      setLoading(true);
      setRenderedPdf(null);
      setTextContent(null);
      setPdfPageCount(0);
      setPdfPageIdx(0);
      setFileMissing(false);
      setImgAspect(1.0);

      try {
        if (!localUri.startsWith('content://')) {
          const info = await FileSystem.getInfoAsync(localUri).catch(() => ({ exists: false, size: 0 }));
          if (!active) return;
          if (!info.exists || (info.size ?? 0) === 0) {
            setFileMissing(true);
            return;
          }
        }
        if (isPdf) {
          const cnt = await getPdfPageCount(localUri);
          if (!active) return;
          setPdfPageCount(cnt);
          if (cnt > 0) {
            const page = await renderPdfPage(localUri, 0, Math.min(1600, Math.round(winW * 3)));
            if (active) setRenderedPdf(page);
          }
        } else if (isText) {
          const txt = await readFileAsUtf8(localUri, 80_000);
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
  }, [visible, localUri, isPdf, isText, winW]);

  const goPdfPage = async (nextIdx: number) => {
    if (!localUri || nextIdx < 0 || nextIdx >= pdfPageCount) return;
    void Haptics.selectionAsync();
    setLoading(true);
    setPdfPageIdx(nextIdx);
    const page = await renderPdfPage(localUri, nextIdx, Math.min(1600, Math.round(winW * 3)));
    setRenderedPdf(page);
    setLoading(false);
  };

  const handleShare = async () => {
    if (!localUri) return;
    void Haptics.selectionAsync();
    const avail = await Sharing.isAvailableAsync();
    if (!avail) {
      setNotice({ title: 'Unavailable', subtitle: 'Android sharing is unavailable on this device.' });
      return;
    }
    await Sharing.shareAsync(localUri, {
      mimeType: attachment?.mimeType || '*/*',
      dialogTitle: `Save or Share ${fileName}`,
    });
  };

  const handleOpenExternal = () => {
    if (!localUri) return;
    void Haptics.selectionAsync();
    const ok = openMediaInDefaultViewer(localUri, attachment?.mimeType || '*/*');
    if (!ok) {
      void handleShare();
    }
  };

  return (
    <IosCardSheet
      visible={visible}
      theme={theme}
      backgroundColor={theme.sheetSurface}
      onDismiss={onClose}
    >
      <View style={[styles.root, { backgroundColor: theme.sheetSurface }]}>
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
                <Animated.View entering={FadeIn.duration(160)} exiting={FadeOut.duration(140)} style={styles.center}>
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
              ) : isImage && localUri ? (
                <ScrollView
                  overScrollMode="never"
                  contentContainerStyle={styles.mediaCenter}
                  maximumZoomScale={4}
                  minimumZoomScale={1}
                >
                  <ExpoImage
                    source={{ uri: localUri }}
                    cachePolicy="memory-disk"
                    contentFit="contain"
                    onLoad={(ev) => {
                      const w = ev.source?.width ?? 0;
                      const h = ev.source?.height ?? 0;
                      if (w > 0 && h > 0) setImgAspect(w / h);
                    }}
                    style={{
                      width: '100%',
                      aspectRatio: Math.max(0.35, Math.min(3.0, imgAspect)),
                      borderRadius: 8,
                    }}
                  />
                </ScrollView>
              ) : isPdf && renderedPdf ? (
                <View style={styles.root}>
                  <ScrollView overScrollMode="never" contentContainerStyle={styles.pdfScroll}>
                    <ExpoImage
                      source={{ uri: renderedPdf.uri }}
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
                    <Animated.View entering={FadeInDown.springify().damping(24).stiffness(320)} style={[styles.pdfPager, { backgroundColor: theme.sheetCard, borderTopColor: theme.separator }]}>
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
      </View>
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
  mediaCenter: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 12 },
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
