import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  PermissionsAndroid,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { Image as ExpoImage } from 'expo-image';
import * as Crypto from 'expo-crypto';
import * as DocumentPicker from 'expo-document-picker';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import {
  isNativeDeviceMediaBrowserAvailable,
  LiquidGlassBackdrop,
  listDeviceDocumentsNative,
  listDevicePhotosNative,
  type DeviceDocumentItem,
  type DeviceMediaPhoto,
} from '../../modules/liquid-glass';
import {
  listRecentDownloadedAttachments,
  type RecentMailAttachmentItem,
} from '../db/phase4Db';
import { SF_FONT, type MailThemeTokens } from '../theme/tokens';
import type { ComposeAttachment, ImageResizePreset } from '../types/mail';
import { formatBytes, resizeImageForAttachment } from '../utils/fsBridge';
import { AppleGlassCapsule } from './AppleMailGlass';
import { ProgressiveEdgeScrim } from './ProgressiveEdgeScrim';
import { IosCardSheet } from './IosCardSheet';
import { IosGlassPopover } from './IosGlassPopover';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { SfMailIcon } from './SfMailIcons';
import { SmoothSegmentedControl } from './SmoothSegmentedControl';

export type PickerInitialTab = 'media' | 'documents' | 'recent';

interface Props {
  visible: boolean;
  initialTab?: PickerInitialTab;
  existingBytes: number;
  theme: MailThemeTokens;
  mode?: 'all' | 'image_only' | 'document_only';
  title?: string;
  confirmLabel?: string;
  allowMultiple?: boolean;
  documentMimeTypes?: string | string[];
  onAttach: (items: ComposeAttachment[]) => void;
  onAttachPending?: (items: ComposeAttachment[], preset: ImageResizePreset) => void;
  onClose: () => void;
}

interface StagedItem {
  id: string;
  uri: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  isImage: boolean;
}

const MAX_MAIL_BYTES = 25 * 1024 * 1024;

const RESIZE_OPTIONS: Array<{ id: ImageResizePreset; label: string; sub: string }> = [
  { id: 'small', label: 'Small', sub: '640px' },
  { id: 'medium', label: 'Medium', sub: '1280px' },
  { id: 'large', label: 'Large', sub: '2048px' },
  { id: 'actual', label: 'Actual', sub: 'Original' },
];

async function ensureAndroidMediaReadPermission(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  try {
    const sdk =
      typeof Platform.Version === 'number'
        ? Platform.Version
        : parseInt(String(Platform.Version), 10) || 33;
    const perm =
      sdk >= 33
        ? PermissionsAndroid.PERMISSIONS.READ_MEDIA_IMAGES
        : PermissionsAndroid.PERMISSIONS.READ_EXTERNAL_STORAGE;
    if (!perm) return false;
    const already = await PermissionsAndroid.check(perm);
    if (already) return true;
    const res = await PermissionsAndroid.request(perm);
    return res === PermissionsAndroid.RESULTS.GRANTED;
  } catch {
    return false;
  }
}

const MailAttachmentPickerSheetInner: React.FC<Props> = ({
  visible,
  initialTab = 'media',
  existingBytes,
  theme,
  mode = 'all',
  title = 'Attach to Mail',
  confirmLabel = 'Attach',
  allowMultiple = true,
  documentMimeTypes,
  onAttach,
  onAttachPending,
  onClose,
}) => {
  const { width: screenW } = useWindowDimensions();
  const [tab, setTab] = useState<PickerInitialTab>(
    mode === 'image_only' ? 'media' : mode === 'document_only' ? 'documents' : initialTab
  );
  const [staged, setStaged] = useState<StagedItem[]>([]);
  const [resizePreset, setResizePreset] = useState<ImageResizePreset>('large');
  const [recentFiles, setRecentFiles] = useState<RecentMailAttachmentItem[]>([]);
  const [devicePhotos, setDevicePhotos] = useState<DeviceMediaPhoto[]>([]);
  const [deviceDocs, setDeviceDocs] = useState<DeviceDocumentItem[]>([]);
  const [mediaPermGranted, setMediaPermGranted] = useState<boolean | null>(null);
  const [loadingPhotos, setLoadingPhotos] = useState(false);
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [loadingRecent, setLoadingRecent] = useState(false);
  const [attaching, setAttaching] = useState(false);
  const [notice, setNotice] = useState<{ title: string; subtitle: string } | null>(null);

  const isDark = theme.mode === 'dark';
  const hasNativeBrowser = isNativeDeviceMediaBrowserAvailable();
  const gridTileSize = Math.floor((screenW - 32 - 12) / 3);

  const loadNativeMediaAndDocs = async (askPermission: boolean) => {
    if (!hasNativeBrowser) return;
    let granted = false;
    if (askPermission) {
      granted = await ensureAndroidMediaReadPermission();
    } else if (Platform.OS === 'android') {
      const sdk = typeof Platform.Version === 'number' ? Platform.Version : 33;
      const perm =
        sdk >= 33
          ? PermissionsAndroid.PERMISSIONS.READ_MEDIA_IMAGES
          : PermissionsAndroid.PERMISSIONS.READ_EXTERNAL_STORAGE;
      granted = perm ? await PermissionsAndroid.check(perm).catch(() => false) : false;
    }
    setMediaPermGranted(granted);

    if (mode !== 'document_only') {
      setLoadingPhotos(true);
      try {
        const photos = granted ? await listDevicePhotosNative(72) : [];
        setDevicePhotos(photos);
      } finally {
        setLoadingPhotos(false);
      }
    }
    if (mode !== 'image_only') {
      setLoadingDocs(true);
      try {
        const docs = await listDeviceDocumentsNative(45);
        setDeviceDocs(docs);
      } finally {
        setLoadingDocs(false);
      }
    }
  };

  useEffect(() => {
    if (!visible) return;
    setTab(mode === 'image_only' ? 'media' : mode === 'document_only' ? 'documents' : initialTab);
    setStaged([]);
    setLoadingRecent(true);
    void listRecentDownloadedAttachments(24)
      .then((rows) => setRecentFiles(rows))
      .finally(() => setLoadingRecent(false));
    void loadNativeMediaAndDocs(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, initialTab, mode]);

  const stagedBytes = useMemo(
    () => staged.reduce((sum, item) => sum + (item.sizeBytes || 0), 0),
    [staged]
  );
  const totalBytes = existingBytes + stagedBytes;
  const overLimit = totalBytes > MAX_MAIL_BYTES;
  const hasStagedImages = staged.some((s) => s.isImage);

  const finalizeAndAttachNow = async (itemsToSend: StagedItem[]) => {
    if (itemsToSend.length === 0 || attaching) return;

    // Instant Apple Mail flow: close picker IMMEDIATELY and show per-chip loading spinners inside Compose!
    if (onAttachPending) {
      const pending: ComposeAttachment[] = itemsToSend.map((item) => ({
        id: Crypto.randomUUID(),
        uri: item.uri,
        fileName: item.fileName,
        mimeType: item.mimeType,
        sizeBytes: item.sizeBytes,
        isImage: item.isImage,
        isLoading: item.isImage,
      }));
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      onAttachPending(pending, resizePreset);
      onClose();
      return;
    }

    setAttaching(true);
    try {
      const finalized = await Promise.all(
        itemsToSend.map(async (item): Promise<ComposeAttachment> => {
          if (item.isImage) {
            try {
              const resized = await resizeImageForAttachment(item.uri, resizePreset);
              return {
                id: Crypto.randomUUID(),
                uri: resized.uri,
                fileName: item.fileName,
                mimeType: item.mimeType,
                sizeBytes: resized.sizeBytes || item.sizeBytes,
                isImage: true,
              };
            } catch {
              // Fall back to original URI cleanly
            }
          }
          return {
            id: Crypto.randomUUID(),
            uri: item.uri,
            fileName: item.fileName,
            mimeType: item.mimeType,
            sizeBytes: item.sizeBytes,
            isImage: item.isImage,
          };
        })
      );
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      onAttach(finalized);
      onClose();
    } catch {
      setNotice({ title: 'Attachment Error', subtitle: 'Could not prepare selected files.' });
    } finally {
      setAttaching(false);
    }
  };

  const toggleStagedItem = (item: StagedItem) => {
    void Haptics.selectionAsync();
    if (!allowMultiple) {
      const already = staged.some((x) => x.uri === item.uri);
      setStaged(already ? [] : [item]);
      return;
    }
    setStaged((prev) => {
      if (prev.some((x) => x.uri === item.uri)) {
        return prev.filter((x) => x.uri !== item.uri);
      }
      return [...prev, item];
    });
  };

  const pickPhotoLibraryNative = async () => {
    void Haptics.selectionAsync();
    try {
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: mode === 'image_only' ? ['images'] : ['images', 'videos'],
        allowsMultipleSelection: allowMultiple,
        quality: 1,
      });
      if (res.canceled || !res.assets) return;
      const items: StagedItem[] = res.assets.map((a) => {
        const mime = a.mimeType || (a.type === 'video' ? 'video/mp4' : 'image/jpeg');
        const name = a.fileName || `media_${Date.now()}.${a.type === 'video' ? 'mp4' : 'jpg'}`;
        return {
          id: Crypto.randomUUID(),
          uri: a.uri,
          fileName: name,
          mimeType: mime,
          sizeBytes: a.fileSize ?? 0,
          isImage: mime.startsWith('image/'),
        };
      });
      await finalizeAndAttachNow([...staged, ...items]);
    } catch {
      setNotice({ title: 'Photo Library', subtitle: 'Could not open your photo library.' });
    }
  };

  const pickCameraNative = async () => {
    void Haptics.selectionAsync();
    try {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (perm.status !== 'granted') {
        setNotice({ title: 'Camera Permission', subtitle: 'Allow camera access in Settings.' });
        return;
      }
      const res = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        quality: 0.9,
      });
      if (res.canceled || !res.assets?.[0]) return;
      const a = res.assets[0];
      const captured: StagedItem = {
        id: Crypto.randomUUID(),
        uri: a.uri,
        fileName: a.fileName || `photo_${Date.now()}.jpg`,
        mimeType: a.mimeType || 'image/jpeg',
        sizeBytes: a.fileSize ?? 0,
        isImage: true,
      };
      await finalizeAndAttachNow([...staged, captured]);
    } catch {
      setNotice({ title: 'Camera Error', subtitle: 'Could not capture photo.' });
    }
  };

  const pickDocumentsNative = async (mimeTypes: string | string[]) => {
    void Haptics.selectionAsync();
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: documentMimeTypes ?? mimeTypes,
        multiple: allowMultiple,
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets) return;
      const items: StagedItem[] = res.assets.map((a) => {
        const mime = a.mimeType ?? 'application/octet-stream';
        return {
          id: Crypto.randomUUID(),
          uri: a.uri,
          fileName: a.name,
          mimeType: mime,
          sizeBytes: a.size ?? 0,
          isImage: mime.startsWith('image/'),
        };
      });
      await finalizeAndAttachNow([...staged, ...items]);
    } catch {
      setNotice({ title: 'Document Picker', subtitle: 'Could not pick document.' });
    }
  };

  const segBg = isDark ? 'rgba(255,255,255,0.10)' : 'rgba(118,118,128,0.12)';
  const activeSegBg = isDark ? '#2C2C2E' : '#FFFFFF';

  return (
    <IosCardSheet
      visible={visible}
      theme={theme}
      backgroundColor={theme.sheetGrouped}
      topOffsetExtra={96}
      useModalLayer
      onDismiss={onClose}
    >
      <View style={[styles.root, { backgroundColor: theme.sheetGrouped }]}>
        <LiquidGlassBackdrop
          groupId="mail_picker"
          style={[styles.root, { backgroundColor: theme.sheetGrouped }]}
        >
        <View style={styles.root}>
        <View style={styles.headerRow}>
          {/* Cancel Liquid Glass */}
            <AppleGlassCapsule
              theme={theme}
              groupId="mail_picker"
              useNativeBackdrop={false}
              borderRadius={18}
              interactive
              onPress={onClose}
              style={{ height: 34, paddingHorizontal: 14 }}
              contentStyle={{ alignItems: 'center', justifyContent: 'center' }}
            >
              <Text style={{ fontSize: 14.5, fontWeight: '600', color: theme.textPrimary, fontFamily: SF_FONT.semibold }}>
                Cancel
              </Text>
            </AppleGlassCapsule>

          <View pointerEvents="none" style={styles.headerTitleAbs}>
            <Text numberOfLines={1} style={[styles.headerTitle, { color: theme.textPrimary, fontFamily: SF_FONT.semibold }]}>
              {title}
            </Text>
          </View>

          <AppleGlassCapsule
            useNativeBackdrop={false}
            theme={theme}
            groupId="mail_picker"
            borderRadius={18}
            active={staged.length > 0}
            interactive
            disabled={staged.length === 0 || attaching}
            onPress={() => void finalizeAndAttachNow(staged)}
            style={{
              height: 36,
              paddingHorizontal: 14,
              opacity: staged.length > 0 ? 1 : 0.45,
            }}
            contentStyle={{ alignItems: 'center', justifyContent: 'center' }}
          >
            {attaching ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text
                style={[
                  styles.headerBtnText,
                  {
                    color: staged.length > 0 ? '#FFFFFF' : theme.textSecondary,
                    fontFamily: SF_FONT.semibold,
                  },
                ]}
              >
                {staged.length > 0 && allowMultiple ? `${confirmLabel} (${staged.length})` : confirmLabel}
              </Text>
            )}
          </AppleGlassCapsule>
        </View>

        {mode === 'all' && (
          <Animated.View entering={FadeIn.duration(180)} style={{ marginHorizontal: 16, marginBottom: 10 }}>
            <SmoothSegmentedControl
              options={[
                { id: 'media', label: 'Photos', icon: 'images-outline' },
                { id: 'documents', label: 'Documents', icon: 'document-text-outline' },
                { id: 'recent', label: 'Recent Mail', icon: 'time-outline' },
              ]}
              selectedId={tab}
              onSelect={setTab}
              trackBg={segBg}
              activeBg={activeSegBg}
              activeTextColor={theme.textPrimary}
              inactiveTextColor={theme.textSecondary}
              activeIconColor={theme.accentBlue}
              borderRadius={12}
              height={40}
            />
          </Animated.View>
        )}

        <ScrollView
          overScrollMode="never"
          contentContainerStyle={styles.scrollBody}
          showsVerticalScrollIndicator={false}
        >
          {tab === 'media' && (
            <Animated.View key="tab_media" entering={FadeIn.duration(180)} style={{ gap: 12 }}>
              <View style={styles.compactActionRow}>
                <Pressable
                  onPress={() => void pickCameraNative()}
                  style={({ pressed }) => [
                    styles.compactTile,
                    { backgroundColor: pressed ? theme.sheetCardPressed : theme.sheetCard },
                  ]}
                >
                  <SfMailIcon name="camera" size={18} color={theme.successGreen} />
                  <Text style={[styles.compactTileText, { color: theme.textPrimary, fontFamily: SF_FONT.semibold }]}>
                    Camera
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => void pickPhotoLibraryNative()}
                  style={({ pressed }) => [
                    styles.compactTile,
                    { backgroundColor: pressed ? theme.sheetCardPressed : theme.sheetCard },
                  ]}
                >
                  <SfMailIcon name="images" size={18} color={theme.accentBlue} />
                  <Text style={[styles.compactTileText, { color: theme.textPrimary, fontFamily: SF_FONT.semibold }]}>
                    All Albums
                  </Text>
                </Pressable>
              </View>

              {mode !== 'image_only' && (
                <View style={[styles.cardBlock, { backgroundColor: theme.sheetCard, paddingVertical: 10 }]}>
                  <View style={styles.resizeRow}>
                    {RESIZE_OPTIONS.map((opt) => {
                      const active = resizePreset === opt.id;
                      return (
                        <Pressable
                          key={opt.id}
                          onPress={() => {
                            void Haptics.selectionAsync();
                            setResizePreset(opt.id);
                          }}
                          style={[
                            styles.resizeChip,
                            { backgroundColor: active ? theme.accentBlue : segBg },
                          ]}
                        >
                          <Text
                            style={[
                              styles.resizeMain,
                              { color: active ? '#FFFFFF' : theme.textPrimary, fontFamily: SF_FONT.semibold },
                            ]}
                          >
                            {opt.label}
                          </Text>
                          <Text
                            style={[
                              styles.resizeSub,
                              { color: active ? 'rgba(255,255,255,0.82)' : theme.textSecondary },
                            ]}
                          >
                            {opt.sub}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              )}

              {loadingPhotos ? (
                <Animated.View entering={FadeIn.duration(140)} style={styles.centerEmpty}>
                  <ActivityIndicator size="small" color={theme.accentBlue} />
                </Animated.View>
              ) : devicePhotos.length > 0 ? (
                <View style={styles.photoGrid}>
                  {devicePhotos.map((ph) => {
                    const selIdx = staged.findIndex((x) => x.uri === ph.uri);
                    const selected = selIdx >= 0;
                    return (
                      <Pressable
                        key={ph.id}
                        onPress={() =>
                          toggleStagedItem({
                            id: ph.id,
                            uri: ph.uri,
                            fileName: ph.fileName,
                            mimeType: ph.mimeType,
                            sizeBytes: ph.sizeBytes,
                            isImage: true,
                          })
                        }
                        style={[
                          styles.photoCell,
                          {
                            width: gridTileSize,
                            height: gridTileSize,
                            borderColor: selected ? theme.accentBlue : 'transparent',
                            borderWidth: selected ? 2.5 : 0,
                          },
                        ]}
                      >
                        <ExpoImage
                          source={{ uri: ph.uri }}
                          contentFit="cover"
                          cachePolicy="memory-disk"
                          style={StyleSheet.absoluteFill}
                        />
                        {selected && (
                          <Animated.View entering={FadeIn.duration(110)} exiting={FadeOut.duration(85)} style={[styles.gridCheckBadge, { backgroundColor: theme.accentBlue }]}>
                            {allowMultiple ? (
                              <Text style={styles.gridCheckNum}>{selIdx + 1}</Text>
                            ) : (
                              <SfMailIcon name="checkmark" size={13} color="#FFFFFF" />
                            )}
                          </Animated.View>
                        )}
                      </Pressable>
                    );
                  })}
                </View>
              ) : hasNativeBrowser && mediaPermGranted === false ? (
                <Pressable
                  onPress={() => void loadNativeMediaAndDocs(true)}
                  style={[styles.permCard, { backgroundColor: theme.sheetCard }]}
                >
                  <SfMailIcon name="images-outline" size={26} color={theme.accentBlue} />
                  <Text style={[styles.tileTitle, { color: theme.textPrimary, fontFamily: SF_FONT.semibold }]}>
                    Allow Photo Library Access
                  </Text>
                  <Text style={[styles.tileSub, { color: theme.textSecondary, textAlign: 'center' }]}>
                    Tap to browse your recent photos directly inside My Mail, or tap All Albums above.
                  </Text>
                </Pressable>
              ) : (
                <View style={styles.centerEmpty}>
                  <SfMailIcon name="images-outline" size={24} color={theme.textTertiary} />
                  <Text style={[styles.docSub, { color: theme.textSecondary, textAlign: 'center' }]}>
                    {hasNativeBrowser
                      ? 'No recent photos found. Tap All Albums above to browse.'
                      : 'In-app photo grid activates after updating the APK build. Tap All Albums or Camera above to attach in one step.'}
                  </Text>
                </View>
              )}
            </Animated.View>
          )}

          {tab === 'documents' && (
            <Animated.View key="tab_docs" entering={FadeIn.duration(180)} style={{ gap: 12 }}>
              <View style={[styles.cardBlock, { backgroundColor: theme.sheetCard, padding: 0 }]}>
                {(
                  [
                    {
                      label: 'Browse All Device Files',
                      sub: 'Instantly attach any PDF, Word, Excel, ZIP or file',
                      icon: 'folder-open' as const,
                      tint: theme.accentBlue,
                      mime: '*/*',
                    },
                    {
                      label: 'PDF & Office Documents',
                      sub: 'Filter PDF, DOCX, XLSX, PPTX',
                      icon: 'document-text' as const,
                      tint: '#FF453A',
                      mime: [
                        'application/pdf',
                        'application/msword',
                        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                        'application/vnd.ms-excel',
                        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                      ],
                    },
                  ] as const
                ).map((row, idx, arr) => (
                  <View key={row.label}>
                    <Pressable
                      onPress={() => void pickDocumentsNative(row.mime as string | string[])}
                      style={({ pressed }) => [
                        styles.docRow,
                        pressed && { backgroundColor: theme.sheetCardPressed },
                      ]}
                    >
                      <View style={[styles.docIconWrap, { backgroundColor: `${row.tint}22` }]}>
                        <SfMailIcon name={row.icon} size={19} color={row.tint} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.docTitle, { color: theme.textPrimary, fontFamily: SF_FONT.semibold }]}>
                          {row.label}
                        </Text>
                        <Text style={[styles.docSub, { color: theme.textSecondary }]}>
                          {row.sub}
                        </Text>
                      </View>
                      <SfMailIcon name="chevron-forward" size={16} color={theme.textTertiary} />
                    </Pressable>
                    {idx < arr.length - 1 && (
                      <View style={[styles.sep, { backgroundColor: theme.separator }]} />
                    )}
                  </View>
                ))}
              </View>

              {loadingDocs ? (
                <Animated.View entering={FadeIn.duration(140)} style={styles.centerEmpty}>
                  <ActivityIndicator size="small" color={theme.accentBlue} />
                </Animated.View>
              ) : deviceDocs.length > 0 ? (
                <View style={[styles.cardBlock, { backgroundColor: theme.sheetCard, padding: 0 }]}>
                  <Text
                    style={[
                      styles.cardSecTitle,
                      {
                        color: theme.textSecondary,
                        paddingHorizontal: 14,
                        paddingTop: 12,
                        fontFamily: SF_FONT.semibold,
                      },
                    ]}
                  >
                    RECENT DEVICE DOCUMENTS
                  </Text>
                  {deviceDocs.map((doc, idx) => {
                    const selected = staged.some((x) => x.uri === doc.uri);
                    return (
                      <View key={doc.id}>
                        <Pressable
                          onPress={() =>
                            toggleStagedItem({
                              id: doc.id,
                              uri: doc.uri,
                              fileName: doc.fileName,
                              mimeType: doc.mimeType,
                              sizeBytes: doc.sizeBytes,
                              isImage: false,
                            })
                          }
                          style={({ pressed }) => [
                            styles.docRow,
                            pressed && { backgroundColor: theme.sheetCardPressed },
                          ]}
                        >
                          <View style={[styles.docIconWrap, { backgroundColor: 'rgba(10,132,255,0.14)' }]}>
                            <SfMailIcon name="document-text-outline" size={18} color={theme.accentBlue} />
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text numberOfLines={1} style={[styles.docTitle, { color: theme.textPrimary, fontFamily: SF_FONT.medium }]}>
                              {doc.fileName}
                            </Text>
                            <Text style={[styles.docSub, { color: theme.textSecondary }]}>
                              {formatBytes(doc.sizeBytes)}
                            </Text>
                          </View>
                          <SfMailIcon
                            name={selected ? 'checkmark-circle' : 'add-circle-outline'}
                            size={22}
                            color={selected ? theme.successGreen : theme.accentBlue}
                          />
                        </Pressable>
                        {idx < deviceDocs.length - 1 && (
                          <View style={[styles.sep, { backgroundColor: theme.separator }]} />
                        )}
                      </View>
                    );
                  })}
                </View>
              ) : null}
            </Animated.View>
          )}

          {tab === 'recent' && (
            <Animated.View key="tab_recent" entering={FadeIn.duration(180)} style={[styles.cardBlock, { backgroundColor: theme.sheetCard, padding: 0 }]}>
              {loadingRecent ? (
                <Animated.View entering={FadeIn.duration(140)} style={styles.centerEmpty}>
                  <ActivityIndicator size="small" color={theme.accentBlue} />
                </Animated.View>
              ) : recentFiles.length === 0 ? (
                <View style={styles.centerEmpty}>
                  <SfMailIcon name="cloud-done-outline" size={28} color={theme.textTertiary} />
                  <Text style={[styles.emptyRecentText, { color: theme.textSecondary, fontFamily: SF_FONT.medium }]}>
                    No downloaded mail files yet
                  </Text>
                  <Text style={[styles.docSub, { color: theme.textTertiary, textAlign: 'center' }]}>
                    Attachments you open in emails appear here for 1-tap reuse.
                  </Text>
                </View>
              ) : (
                recentFiles.map((att, idx) => {
                  const uri = att.localPath ?? '';
                  const selected = staged.some((s) => s.uri === uri);
                  return (
                    <View key={att.id}>
                      <Pressable
                        onPress={() => {
                          if (!uri) return;
                          toggleStagedItem({
                            id: att.id,
                            uri,
                            fileName: att.fileName,
                            mimeType: att.mimeType,
                            sizeBytes: att.sizeBytes,
                            isImage: att.mimeType.startsWith('image/'),
                          });
                        }}
                        style={({ pressed }) => [
                          styles.docRow,
                          pressed && { backgroundColor: theme.sheetCardPressed },
                        ]}
                      >
                        <View style={[styles.docIconWrap, { backgroundColor: 'rgba(10,132,255,0.14)' }]}>
                          <SfMailIcon name="document-text-outline" size={19} color={theme.accentBlue} />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text numberOfLines={1} style={[styles.docTitle, { color: theme.textPrimary, fontFamily: SF_FONT.semibold }]}>
                            {att.fileName}
                          </Text>
                          <Text style={[styles.docSub, { color: theme.textSecondary }]}>
                            {formatBytes(att.sizeBytes)}
                          </Text>
                        </View>
                        <SfMailIcon
                          name={selected ? 'checkmark-circle' : 'add-circle-outline'}
                          size={22}
                          color={selected ? theme.successGreen : theme.accentBlue}
                        />
                      </Pressable>
                      {idx < recentFiles.length - 1 && (
                        <View style={[styles.sep, { backgroundColor: theme.separator }]} />
                      )}
                    </View>
                  );
                })
              )}
            </Animated.View>
          )}

          {staged.length > 0 && (
            <Animated.View entering={FadeIn.duration(140)} exiting={FadeOut.duration(110)} style={[styles.cardBlock, { backgroundColor: theme.sheetCard, marginTop: 12 }]}>
              <View style={styles.stagedHeader}>
                <Text style={[styles.cardSecTitle, { color: theme.textSecondary, marginBottom: 0, fontFamily: SF_FONT.semibold }]}>
                  SELECTED ({staged.length})
                </Text>
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: '600',
                    color: overLimit ? theme.destructiveRed : theme.textSecondary,
                    fontFamily: SF_FONT.semibold,
                  }}
                >
                  {formatBytes(totalBytes)} / 25 MB
                </Text>
              </View>
              {hasStagedImages && (
                <Text style={{ fontSize: 11.5, color: theme.textTertiary, marginTop: 4 }}>
                  Images will be attached at {RESIZE_OPTIONS.find((r) => r.id === resizePreset)?.label} quality.
                </Text>
              )}
            </Animated.View>
          )}
        </ScrollView>
        </View>
        </LiquidGlassBackdrop>
        <ProgressiveEdgeScrim theme={theme} edge="bottom" height={48} surfaceColor={theme.sheetGrouped} groupId="mail_picker" />

        <IosGlassPopover
          visible={notice !== null}
          theme={theme}
          title={notice?.title}
          subtitle={notice?.subtitle}
          centered
          onClose={() => setNotice(null)}
          items={[{ id: 'ok', label: 'OK', primary: true, onPress: () => {} }]}
        />
      </View>
    </IosCardSheet>
  );
};

export const MailAttachmentPickerSheet = React.memo(MailAttachmentPickerSheetInner);

const styles = StyleSheet.create({
  root: { flex: 1 },
  headerRow: {
    height: 50,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    position: 'relative',
  },
  headerTitleAbs: {
    position: 'absolute',
    left: 106,
    right: 106,
    top: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerPlainPill: {
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { textAlign: 'center', fontSize: 17, fontWeight: '600', includeFontPadding: false },
  headerBtnText: { fontSize: 14.5, fontWeight: '600', includeFontPadding: false },
  segBtn: {
    flex: 1,
    height: 34,
    borderRadius: 9,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  segLabel: { fontSize: 13, fontWeight: '600', includeFontPadding: false },
  scrollBody: { paddingHorizontal: 16, paddingBottom: 34 },
  compactActionRow: { flexDirection: 'row', gap: 10 },
  compactTile: {
    flex: 1,
    height: 44,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  compactTileText: { fontSize: 14.5, fontWeight: '600', includeFontPadding: false },
  photoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  photoCell: {
    borderRadius: 12,
    overflow: 'hidden',
    position: 'relative',
  },
  gridCheckBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  gridCheckNum: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '700',
    includeFontPadding: false,
  },
  permCard: {
    borderRadius: 18,
    paddingVertical: 24,
    paddingHorizontal: 18,
    alignItems: 'center',
    gap: 7,
  },
  tileTitle: { fontSize: 15, fontWeight: '600' },
  tileSub: { fontSize: 12.5, lineHeight: 17 },
  cardBlock: {
    borderRadius: 18,
    padding: 14,
    overflow: 'hidden',
  },
  cardSecTitle: {
    fontSize: 11.5,
    fontWeight: '600',
    letterSpacing: 0.4,
    marginBottom: 10,
  },
  resizeRow: { flexDirection: 'row', gap: 8 },
  resizeChip: {
    flex: 1,
    borderRadius: 11,
    paddingVertical: 7,
    alignItems: 'center',
    gap: 1,
  },
  resizeMain: { fontSize: 12.5, fontWeight: '600', includeFontPadding: false },
  resizeSub: { fontSize: 10.5 },
  docRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  docIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  docTitle: { fontSize: 15, fontWeight: '600' },
  docSub: { fontSize: 12, marginTop: 1 },
  sep: { height: StyleSheet.hairlineWidth, marginLeft: 60 },
  centerEmpty: { paddingVertical: 30, paddingHorizontal: 20, alignItems: 'center', gap: 8 },
  emptyRecentText: { fontSize: 15, fontWeight: '600' },
  stagedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
});
