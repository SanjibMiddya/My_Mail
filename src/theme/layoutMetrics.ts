import type { EdgeInsets } from 'react-native-safe-area-context';

export interface MailLayoutMetrics {
  screenW: number;
  screenH: number;
  scaleFactor: number;
  horizontalGutter: number;
  topBarPaddingTop: number;
  topControlSize: number;
  topBarHeight: number;
  listPaddingTop: number;
  topEdgeBlurHeight: number;
  dockCircleSize: number;
  dockPillHeight: number;
  draftBarHeight: number;
  dockBottomOffset: number;
  listPaddingBottom: number;
  bottomEdgeBlurHeight: number;
  cardSheetTop: number;
  cardSheetRadius: number;
  recedeScale: number;
  recedeTranslateY: number;
  recedeRadius: number;
  morphMenuWidth: number;
  morphMenuCompactWidth: number;
  morphMenuRowHeight: number;
  morphMenuListPadV: number;
  mailboxSeparatorIndent: number;
  inboxSeparatorIndentWithAvatar: number;
  inboxSeparatorIndentNoAvatar: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/**
 * Deterministic iOS 26/27 geometry engine.
 * Computes exact safe-area, top/bottom bar clearances, scroll bounds, card sheet
 * recession, and morph-menu dimensions from real screen dimensions + insets.
 */
export function computeMailLayoutMetrics(
  screenW: number,
  screenH: number,
  insets: EdgeInsets,
  hasMinimizedDrafts = false
): MailLayoutMetrics {
  const safeW = Math.max(320, screenW);
  const safeH = Math.max(568, screenH);
  const scaleFactor = clamp(safeW / 390, 0.92, 1.12);

  const horizontalGutter = Math.round(16 * scaleFactor);
  const topControlSize = 40;
  const topBarPaddingTop = Math.max(insets.top + 6, 14);
  const topBarHeight = topBarPaddingTop + topControlSize + 8;
  const listPaddingTop = topBarHeight + 6;
  const topEdgeBlurHeight = topBarHeight + 36;

  const dockCircleSize = 46;
  const dockPillHeight = 46;
  const safeBottom = Math.max(insets.bottom, 10);
  const draftBarHeight = hasMinimizedDrafts ? safeBottom + 44 : 0;
  // `recedeStage` itself smoothly lifts above the minimized Compose card (`4311.webp`),
  // so keep bottom dock snug at the bottom edge of the lifted stage (zero double offset!).
  const dockBottomOffset = hasMinimizedDrafts ? 12 : safeBottom + 10;

  // Generous bottom clearance so the last row (e.g. Mailboxes `Archive` or last email)
  // scrolls completely above the floating Compose & Search dock with breathing room.
  const listPaddingBottom = dockBottomOffset + dockPillHeight + 42;
  const bottomEdgeBlurHeight = dockBottomOffset + dockPillHeight + 24;

  const cardSheetTop = Math.max(insets.top + 14, 46);
  const cardSheetRadius = 32;
  const recedeScale = 0.925;
  const recedeTranslateY = Math.max(Math.round(insets.top * 0.44), 12);
  const recedeRadius = 26;

  const morphMenuWidth = Math.round(clamp(safeW * 0.56, 206, 224));
  const morphMenuCompactWidth = Math.round(clamp(safeW * 0.50, 186, 204));

  return {
    screenW: safeW,
    screenH: safeH,
    scaleFactor,
    horizontalGutter,
    topBarPaddingTop,
    topControlSize,
    topBarHeight,
    listPaddingTop,
    topEdgeBlurHeight,
    dockCircleSize,
    dockPillHeight,
    draftBarHeight,
    dockBottomOffset,
    listPaddingBottom,
    bottomEdgeBlurHeight,
    cardSheetTop,
    cardSheetRadius,
    recedeScale,
    recedeTranslateY,
    recedeRadius,
    morphMenuWidth,
    morphMenuCompactWidth,
    morphMenuRowHeight: 40,
    morphMenuListPadV: 6,
    mailboxSeparatorIndent: 52,
    inboxSeparatorIndentWithAvatar: 70,
    inboxSeparatorIndentNoAvatar: 22,
  };
}


