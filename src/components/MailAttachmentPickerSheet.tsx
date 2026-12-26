import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Crypto from 'expo-crypto';
import * as DocumentPicker from 'expo-document-picker';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import {
  listRecentDownloadedAttachments,
  type RecentMailAttachmentItem,
} from '../db/phase4Db';
import { SF_FONT, type MailThemeTokens } from '../theme/tokens';
import type { ComposeAttachment, ImageResizePreset } from '../types/mail';
import { formatBytes, resizeImageForAttachment } from '../utils/fsBridge';
import { AppleGlassCapsule } from './AppleMailGlass';
import { IosCardSheet } from './IosCardSheet';
import { IosGlassPopover } from './IosGlassPopover';

export type PickerInitialTab = 'media' | 'documents' | 'recent';

interface StagedItem {
  id: string;
  uri: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  isImage: boolean;
}

interface Props {
  visible: boolean;
  initialTab: PickerInitialTab;
  existingBytes: number;
  theme: MailThemeTokens;
  mode?: 'all' | 'image_only' | 'document_only';
  title?: string;
  confirmLabel?: string;
  allowMultiple?: boolean;
  documentMimeTypes?: string | string[];
  onAttach: (items: ComposeAttachment[]) => void;
  onClose: () => void;
}

const MAX_MAIL_BYTES = 25 * 1024 * 1024;

const RESIZE_OPTIONS: Array<{ id: ImageResizePreset; label: string; sub: string }> = [
  { id: 'small', label: 'Small', sub: '640px' },
  { id: 'medium', label: 'Medium', sub: '1280px' },
  { id: 'large', label: 'Large', sub: '2048px' },
  { id: 'actual', label: 'Actual', sub: 'Original' },
];

export const MailAttachmentPickerSheet: React.FC<Props> = ({
  visible,
  initialTab,
  existingBytes,
  theme,
  mode = 'all',
  title = 'Attach to Mail',
  confirmLabel = 'Attach',
  allowMultiple = true,
  documentMimeTypes,
  onAttach,
  onClose,
}) => {
  const [tab, setTab] = useState<PickerInitialTab>(initialTab);
  const [staged, setStaged] = useState<StagedItem[]>([]);
  const [resizePreset, setResizePreset] = useState<ImageResizePreset>('medium');
  const [recentFiles, setRecentFiles] = useState<RecentMailAttachmentItem[]>([]);
  const [loadingRecent, setLoadingRecent] = useState(false);
  const [attaching, setAttaching] = useState(false);
  const [notice, setNotice] = useState<{ title: string; subtitle: string } | null>(null);

  const isDark = theme.mode === 'dark';

  useEffect(() => {
    if (!visible) {
      setStaged([]);
      return;
    }
    setTab(mode === 'image_only' ? 'media' : mode === 'document_only' ? 'documents' : initialTab);
    setLoadingRecent(true);
    void listRecentDownloadedAttachments(24)
      .then((rows) => setRecentFiles(rows))
      .finally(() => setLoadingRecent(false));
  }, [visible, initialTab]);

  const stagedBytes = useMemo(
    () => staged.reduce((sum, item) => sum + (item.sizeBytes || 0), 0),
    [staged]
  );
  const totalBytes = existingBytes + stagedBytes;
  const overLimit = totalBytes > MAX_MAIL_BYTES;
  const hasStagedImages = staged.some((s) => s.isImage);

  const stageItems = (incoming: StagedItem[]) => {
    if (!allowMultiple) {
      const first = incoming[0];
      if (first) setStaged([first]);
      return;
    }
    setStaged((prev) => {
      const seen = new Set(prev.map((x) => x.uri));
      const next = [...prev];
      for (const item of incoming) {
        if (!seen.has(item.uri)) {
          seen.add(item.uri);
          next.push(item);
        }
      }
      return next;
    });
  };

  const removeStaged = (id: string) => {
    void Haptics.selectionAsync();
    setStaged((prev) => prev.filter((item) => item.id !== id));
  };

  const pickPhotoLibrary = async () => {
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
      stageItems(items);
    } catch {
      setNotice({ title: 'Photo Library', subtitle: 'Could not open your photo library.' });
    }
  };

  const pickCamera = async () => {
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
      stageItems([
        {
          id: Crypto.randomUUID(),
          uri: a.uri,
          fileName: a.fileName || `photo_${Date.now()}.jpg`,
          mimeType: a.mimeType || 'image/jpeg',
          sizeBytes: a.fileSize ?? 0,
          isImage: true,
        },
      ]);
    } catch {
      setNotice({ title: 'Camera Error', subtitle: 'Could not capture photo.' });
    }
  };

  const pickDocuments = async (mimeTypes: string | string[]) => {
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
      stageItems(items);
    } catch {
      setNotice({ title: 'Document Picker', subtitle: 'Could not pick document.' });
    }
  };

  const handleConfirmAttach = async () => {
    if (staged.length === 0 || attaching) return;
    setAttaching(true);
    try {
      const finalized: ComposeAttachment[] = [];
      for (const item of staged) {
        if (item.isImage) {
          const resized = await resizeImageForAttachment(item.uri, resizePreset);
          finalized.push({
            id: Crypto.randomUUID(),
            uri: resized.uri,
            fileName: item.fileName,
            mimeType: item.mimeType,
            sizeBytes: resized.sizeBytes || item.sizeBytes,
            isImage: true,
          });
        } else {
          finalized.push({
            id: Crypto.randomUUID(),
            uri: item.uri,
            fileName: item.fileName,
            mimeType: item.mimeType,
            sizeBytes: item.sizeBytes,
            isImage: false,
          });
        }
      }
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      onAttach(finalized);
      onClose();
    } catch {
      setNotice({ title: 'Attachment Error', subtitle: 'Could not prepare selected files.' });
    } finally {
      setAttaching(false);
    }
  };

  const segBg = isDark ? 'rgba(255,255,255,0.10)' : 'rgba(118,118,128,0.12)';
  const activeSegBg = isDark ? '#2C2C2E' : '#FFFFFF';

  return (
    <IosCardSheet
      visible={visible}
      theme={theme}
      backgroundColor={theme.sheetGrouped}
      topOffsetExtra={72}
      useModalLayer
      onDismiss={onClose}
    >
      <View style={[styles.root, { backgroundColor: theme.sheetGrouped }]}>
        {/* Top 3D Liquid Glass Header */}
        <View style={styles.headerRow}>
          <AppleGlassCapsule
            theme={theme}
            useNativeBackdrop={false}
            borderRadius={18}
            interactive
            onPress={onClose}
            style={{ height: 36, paddingHorizontal: 14 }}
            contentStyle={{ alignItems: 'center', justifyContent: 'center' }}
          >
            <Text style={[styles.headerBtnText, { color: theme.textPrimary, fontFamily: SF_FONT.semibold }]}>
              Cancel
            </Text>
          </AppleGlassCapsule>

          <Text style={[styles.headerTitle, { color: theme.textPrimary, fontFamily: SF_FONT.semibold }]}>
            {title}
          </Text>

          <AppleGlassCapsule
            theme={theme}
            useNativeBackdrop={false}
            borderRadius={18}
            active={staged.length > 0}
            interactive
            disabled={staged.length === 0 || attaching}
            onPress={() => void handleConfirmAttach()}
            style={{ height: 36, paddingHorizontal: 14 }}
            contentStyle={{ alignItems: 'center', justifyContent: 'center' }}
          >
            {attaching ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text
                style={[
                  styles.headerBtnText,
                  {
                    color: staged.length > 0 ? '#FFFFFF' : theme.textTertiary,
                    fontFamily: SF_FONT.semibold,
                  },
                ]}
              >
                {staged.length > 0 && allowMultiple ? `${confirmLabel} (${staged.length})` : confirmLabel}
              </Text>
            )}
          </AppleGlassCapsule>
        </View>

        {/* Segmented Tabs inside Card (shown in multi-mode) */}
        {mode === 'all' && <View style={[styles.segWrap, { backgroundColor: segBg }]}>
          {(
            [
              { id: 'media', label: 'Photos', icon: 'images-outline' },
              { id: 'documents', label: 'Documents', icon: 'document-text-outline' },
              { id: 'recent', label: 'Recent Mail', icon: 'time-outline' },
            ] as const
          ).map((t) => {
            const active = tab === t.id;
            return (
              <Pressable
                key={t.id}
                onPress={() => {
                  void Haptics.selectionAsync();
                  setTab(t.id);
                }}
                style={[styles.segBtn, active && { backgroundColor: activeSegBg }]}
              >
                <Ionicons
                  name={t.icon}
                  size={15}
                  color={active ? theme.accentBlue : theme.textSecondary}
                />
                <Text
                  style={[
                    styles.segLabel,
                    {
                      color: active ? theme.textPrimary : theme.textSecondary,
                      fontFamily: SF_FONT.semibold,
                    },
                  ]}
                >
                  {t.label}
                </Text>
              </Pressable>
            );
          })}
        </View>}

        <ScrollView
          overScrollMode="never"
          contentContainerStyle={styles.scrollBody}
          showsVerticalScrollIndicator={false}
        >
          {/* TAB 1: PHOTOS & MEDIA */}
          {tab === 'media' && (
            <View style={{ gap: 14 }}>
              <View style={styles.actionGrid}>
                <Pressable
                  onPress={() => void pickPhotoLibrary()}
                  style={({ pressed }) => [
                    styles.bigTile,
                    { backgroundColor: pressed ? theme.sheetCardPressed : theme.sheetCard },
                  ]}
                >
                  <View style={[styles.tileBadge, { backgroundColor: 'rgba(10,132,255,0.16)' }]}>
                    <Ionicons name="images" size={24} color={theme.accentBlue} />
                  </View>
                  <Text style={[styles.tileTitle, { color: theme.textPrimary, fontFamily: SF_FONT.semibold }]}>
                    Photo Library
                  </Text>
                  <Text style={[styles.tileSub, { color: theme.textSecondary, fontFamily: SF_FONT.regular }]}>
                    Multi-select photos & videos
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => void pickCamera()}
                  style={({ pressed }) => [
                    styles.bigTile,
                    { backgroundColor: pressed ? theme.sheetCardPressed : theme.sheetCard },
                  ]}
                >
                  <View style={[styles.tileBadge, { backgroundColor: 'rgba(48,209,88,0.16)' }]}>
                    <Ionicons name="camera" size={24} color={theme.successGreen} />
                  </View>
                  <Text style={[styles.tileTitle, { color: theme.textPrimary, fontFamily: SF_FONT.semibold }]}>
                    Take Photo
                  </Text>
                  <Text style={[styles.tileSub, { color: theme.textSecondary, fontFamily: SF_FONT.regular }]}>
                    Capture with camera
                  </Text>
                </Pressable>
              </View>

              {/* Inline Image Quality / Resize Selector */}
              <View style={[styles.cardBlock, { backgroundColor: theme.sheetCard }]}>
                <Text style={[styles.cardSecTitle, { color: theme.textSecondary, fontFamily: SF_FONT.semibold }]}>
                  IMAGE ATTACHMENT SIZE
                </Text>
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
                          {
                            backgroundColor: active ? theme.accentBlue : segBg,
                          },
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
            </View>
          )}

          {/* TAB 2: DOCUMENTS & FILES */}
          {tab === 'documents' && (
            <View style={[styles.cardBlock, { backgroundColor: theme.sheetCard, padding: 0 }]}>
              {(
                [
                  {
                    id: 'pdf',
                    label: 'PDF Documents',
                    sub: 'Invoices, statements, KYC forms',
                    icon: 'document-text' as const,
                    tint: '#FF453A',
                    mime: 'application/pdf',
                  },
                  {
                    id: 'office',
                    label: 'Spreadsheets & Office Files',
                    sub: 'Excel (.xlsx, .csv), Word (.docx), PowerPoint',
                    icon: 'grid' as const,
                    tint: '#30D158',
                    mime: [
                      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                      'application/vnd.ms-excel',
                      'text/csv',
                      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                      'application/msword',
                    ],
                  },
                  {
                    id: 'any',
                    label: 'Browse All Device Files',
                    sub: 'Downloads, ZIP archives, text & any file',
                    icon: 'folder-open' as const,
                    tint: '#0A84FF',
                    mime: '*/*',
                  },
                ] as const
              ).map((row, idx, arr) => (
                <View key={row.id}>
                  <Pressable
                    onPress={() => void pickDocuments(row.mime as string | string[])}
                    style={({ pressed }) => [
                      styles.docRow,
                      pressed && { backgroundColor: theme.sheetCardPressed },
                    ]}
                  >
                    <View style={[styles.docIconBox, { backgroundColor: row.tint + '22' }]}>
                      <Ionicons name={row.icon} size={20} color={row.tint} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.docTitle, { color: theme.textPrimary, fontFamily: SF_FONT.semibold }]}>
                        {row.label}
                      </Text>
                      <Text style={[styles.docSub, { color: theme.textSecondary, fontFamily: SF_FONT.regular }]}>
                        {row.sub}
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={16} color={theme.textTertiary} />
                  </Pressable>
                  {idx < arr.length - 1 && (
                    <View style={[styles.sep, { backgroundColor: theme.separator }]} />
                  )}
                </View>
              ))}
            </View>
          )}

          {/* TAB 3: RECENT MAIL ATTACHMENTS (OFFLINE CACHE — 1 TAP RE-ATTACH) */}
          {tab === 'recent' && (
            <View style={[styles.cardBlock, { backgroundColor: theme.sheetCard, padding: 0 }]}>
              {loadingRecent ? (
                <View style={styles.emptyBox}>
                  <ActivityIndicator size="small" color={theme.accentBlue} />
                </View>
              ) : recentFiles.length === 0 ? (
                <View style={styles.emptyBox}>
                  <Ionicons name="cloud-done-outline" size={28} color={theme.textTertiary} />
                  <Text style={[styles.docSub, { color: theme.textSecondary, textAlign: 'center', marginTop: 6 }]}>
                    Downloaded mail attachments will appear here for 1-tap re-attaching.
                  </Text>
                </View>
              ) : (
                recentFiles.map((item, idx) => {
                  const alreadyPicked = staged.some((s) => s.uri === item.localPath);
                  return (
                    <View key={item.id}>
                      <Pressable
                        onPress={() => {
                          void Haptics.selectionAsync();
                          if (alreadyPicked) {
                            setStaged((prev) => prev.filter((s) => s.uri !== item.localPath));
                          } else {
                            stageItems([
                              {
                                id: Crypto.randomUUID(),
                                uri: item.localPath,
                                fileName: item.fileName,
                                mimeType: item.mimeType,
                                sizeBytes: item.sizeBytes,
                                isImage: item.isImage,
                              },
                            ]);
                          }
                        }}
                        style={({ pressed }) => [
                          styles.docRow,
                          pressed && { backgroundColor: theme.sheetCardPressed },
                        ]}
                      >
                        {item.isImage ? (
                          <Image source={{ uri: item.localPath }} style={styles.recentThumb} />
                        ) : (
                          <View style={[styles.docIconBox, { backgroundColor: 'rgba(10,132,255,0.14)' }]}>
                            <Ionicons name="document-text-outline" size={19} color={theme.accentBlue} />
                          </View>
                        )}
                        <View style={{ flex: 1 }}>
                          <Text numberOfLines={1} style={[styles.docTitle, { color: theme.textPrimary, fontFamily: SF_FONT.medium }]}>
                            {item.fileName}
                          </Text>
                          <Text style={[styles.docSub, { color: theme.textSecondary }]}>
                            {formatBytes(item.sizeBytes)}
                          </Text>
                        </View>
                        <Ionicons
                          name={alreadyPicked ? 'checkmark-circle' : 'add-circle-outline'}
                          size={22}
                          color={alreadyPicked ? theme.accentBlue : theme.textTertiary}
                        />
                      </Pressable>
                      {idx < recentFiles.length - 1 && (
                        <View style={[styles.sep, { backgroundColor: theme.separator }]} />
                      )}
                    </View>
                  );
                })
              )}
            </View>
          )}

          {/* STAGED QUEUE PREVIEW (VISIBLE ACROSS ALL TABS) */}
          {staged.length > 0 && (
            <View style={[styles.cardBlock, { backgroundColor: theme.sheetCard, marginTop: 14 }]}>
              <View style={styles.queueHeader}>
                <Text style={[styles.cardSecTitle, { color: theme.textSecondary, marginBottom: 0, fontFamily: SF_FONT.semibold }]}>
                  READY TO ATTACH ({staged.length})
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

              <View style={styles.stagedGrid}>
                {staged.map((item) => (
                  <View
                    key={item.id}
                    style={[
                      styles.stagedChip,
                      { backgroundColor: segBg },
                    ]}
                  >
                    {item.isImage ? (
                      <Image source={{ uri: item.uri }} style={styles.stagedThumb} />
                    ) : (
                      <Ionicons name="document-text-outline" size={18} color={theme.accentBlue} />
                    )}
                    <View style={{ flex: 1 }}>
                      <Text numberOfLines={1} style={[styles.stagedName, { color: theme.textPrimary, fontFamily: SF_FONT.medium }]}>
                        {item.fileName}
                      </Text>
                      <Text style={{ fontSize: 11, color: theme.textSecondary }}>
                        {item.isImage ? `${resizePreset.toUpperCase()} · ` : ''}
                        {item.sizeBytes > 0 ? formatBytes(item.sizeBytes) : 'Ready'}
                      </Text>
                    </View>
                    <Pressable onPress={() => removeStaged(item.id)} hitSlop={8}>
                      <Ionicons name="close-circle" size={19} color={theme.textTertiary} />
                    </Pressable>
                  </View>
                ))}
              </View>

              {hasStagedImages && (
                <Text style={{ fontSize: 11.5, color: theme.textSecondary, marginTop: 8 }}>
                  Photos will be optimized to {resizePreset} size on attach.
                </Text>
              )}
            </View>
          )}
        </ScrollView>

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
    </IosCardSheet>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  headerRow: {
    height: 52,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerBtnText: { fontSize: 14.5, fontWeight: '600' },
  headerTitle: { fontSize: 17, fontWeight: '600' },
  segWrap: {
    marginHorizontal: 16,
    marginBottom: 12,
    borderRadius: 14,
    padding: 3,
    flexDirection: 'row',
  },
  segBtn: {
    flex: 1,
    height: 34,
    borderRadius: 11,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  segLabel: { fontSize: 13, fontWeight: '600' },
  scrollBody: { paddingHorizontal: 16, paddingBottom: 32 },
  actionGrid: { flexDirection: 'row', gap: 12 },
  bigTile: {
    flex: 1,
    borderRadius: 18,
    padding: 16,
    alignItems: 'center',
    gap: 6,
  },
  tileBadge: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  tileTitle: { fontSize: 15, fontWeight: '600' },
  tileSub: { fontSize: 11.5, textAlign: 'center' },
  cardBlock: {
    borderRadius: 18,
    padding: 14,
    overflow: 'hidden',
  },
  cardSecTitle: { fontSize: 11.5, fontWeight: '600', letterSpacing: 0.4, marginBottom: 10 },
  resizeRow: { flexDirection: 'row', gap: 8 },
  resizeChip: {
    flex: 1,
    borderRadius: 12,
    paddingVertical: 9,
    alignItems: 'center',
  },
  resizeMain: { fontSize: 13, fontWeight: '600' },
  resizeSub: { fontSize: 10.5, marginTop: 1 },
  docRow: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  docIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recentThumb: { width: 36, height: 36, borderRadius: 8 },
  docTitle: { fontSize: 15, fontWeight: '600' },
  docSub: { fontSize: 12, marginTop: 1 },
  sep: { height: StyleSheet.hairlineWidth, marginLeft: 62 },
  emptyBox: { padding: 28, alignItems: 'center', justifyContent: 'center' },
  queueHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  stagedGrid: { gap: 8 },
  stagedChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 12,
  },
  stagedThumb: { width: 34, height: 34, borderRadius: 7 },
  stagedName: { fontSize: 13.5, fontWeight: '500' },
});


