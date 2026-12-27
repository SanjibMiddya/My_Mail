import React from 'react';
import Svg, { Circle, Line, Path, Polyline, Rect } from 'react-native-svg';

export type SfMailIconName =
  // Core Navigation & Controls
  | 'chevron-back'
  | 'chevron-forward'
  | 'chevron-up'
  | 'chevron-down'
  | 'chevron-expand'
  | 'close'
  | 'close-circle'
  | 'checkmark'
  | 'checkmark-circle'
  | 'ellipsis'
  | 'ellipsis-horizontal'
  | 'ellipsis-horizontal-circle-outline'
  | 'filter'
  | 'compose'
  | 'search'
  | 'mic'
  // Mailboxes & Folders
  | 'tray'
  | 'tray-stack'
  | 'paperplane'
  | 'doc'
  | 'junk'
  | 'folder'
  | 'folder-outline'
  | 'folder-open'
  | 'archive'
  | 'archive-outline'
  | 'trash'
  | 'trash-outline'
  | 'flag'
  | 'flag-fill'
  | 'flag-outline'
  | 'star'
  | 'star-outline'
  | 'clock'
  | 'time'
  | 'time-outline'
  | 'calendar-outline'
  | 'paperclip'
  | 'attach'
  | 'attach-outline'
  | 'at'
  | 'at-outline'
  | 'unread'
  | 'mail'
  | 'mail-outline'
  | 'mail-unread'
  | 'mail-unread-outline'
  | 'mail-open'
  | 'mail-open-outline'
  // Categories (iOS 26/27 Apple Mail)
  | 'person'
  | 'person-outline'
  | 'person-circle-outline'
  | 'person-add-outline'
  | 'people'
  | 'people-outline'
  | 'cart'
  | 'cart-outline'
  | 'chatbubble-ellipses'
  | 'chatbubble-ellipses-outline'
  | 'chatbubble-outline'
  | 'megaphone'
  | 'megaphone-outline'
  // Reply / Forward / Arrows
  | 'reply'
  | 'return-up-back'
  | 'return-up-back-outline'
  | 'forward'
  | 'arrow-redo'
  | 'arrow-redo-outline'
  | 'arrow-undo'
  | 'arrow-up'
  | 'arrow-down-circle'
  // Media, Files & Formatting
  | 'camera'
  | 'camera-outline'
  | 'images'
  | 'images-outline'
  | 'image-outline'
  | 'document-text'
  | 'document-text-outline'
  | 'grid'
  | 'download-outline'
  | 'cloud-download'
  | 'cloud-download-outline'
  | 'cloud-done-outline'
  | 'share-outline'
  | 'open-outline'
  | 'copy-outline'
  | 'link-outline'
  | 'unlink-outline'
  | 'list-outline'
  | 'list-numbered-outline'
  | 'quote-outline'
  | 'reorder-three-outline'
  | 'menu-outline'
  | 'filter-outline'
  // Contact Card & Comms
  | 'call'
  | 'call-outline'
  | 'logo-whatsapp'
  | 'gift-outline'
  | 'briefcase-outline'
  | 'location-outline'
  | 'globe-outline'
  // System, Alerts, Security, Theme & Updater
  | 'sparkles'
  | 'sparkles-outline'
  | 'sync'
  | 'sync-outline'
  | 'refresh-outline'
  | 'settings-outline'
  | 'sunny-outline'
  | 'moon-outline'
  | 'notifications'
  | 'notifications-outline'
  | 'volume-high-outline'
  | 'volume-mute-outline'
  | 'lock-closed'
  | 'finger-print'
  | 'backspace-outline'
  | 'eye-outline'
  | 'eye-off-outline'
  | 'hardware-chip'
  | 'layers-outline'
  | 'print-outline'
  | 'code-slash-outline'
  | 'shield-checkmark-outline'
  | 'ban-outline'
  | 'alert-circle'
  | 'alert-circle-outline'
  | 'information-circle-outline'
  | 'add-circle-outline';

interface Props {
  name: SfMailIconName;
  size?: number;
  color: string;
  strokeWidth?: number;
}

/**
 * Pure iOS 27 SF Symbols 7 Vector Icon Library for My Mail.
 * Every icon follows Apple SF Symbols geometry: optical 24x24 grid, rounded caps/joins,
 * balanced monochrome/filled hierarchy, and zero legacy Android/Material glyph drift.
 */
export const SfMailIcon: React.FC<Props> = React.memo(
  ({ name, size = 20, color, strokeWidth = 1.8 }) => {
    const stroke = {
      stroke: color,
      strokeWidth,
      strokeLinecap: 'round' as const,
      strokeLinejoin: 'round' as const,
      fill: 'none',
    };

    const renderGlyph = () => {
      switch (name) {
        // ── NAVIGATION & CONTROLS ──────────────────────────────────────────
        case 'chevron-back':
          return <Polyline points="15 5 8 12 15 19" {...stroke} strokeWidth={2.05} />;
        case 'chevron-forward':
          return <Polyline points="9 5 16 12 9 19" {...stroke} strokeWidth={1.95} />;
        case 'chevron-up':
          return <Polyline points="5 15 12 8 19 15" {...stroke} strokeWidth={2.0} />;
        case 'chevron-down':
          return <Polyline points="5 9 12 16 19 9" {...stroke} strokeWidth={2.0} />;
        case 'chevron-expand':
          return (
            <>
              <Polyline points="7.5 9.2 12 4.8 16.5 9.2" {...stroke} strokeWidth={1.85} />
              <Polyline points="7.5 14.8 12 19.2 16.5 14.8" {...stroke} strokeWidth={1.85} />
            </>
          );
        case 'close':
          return (
            <>
              <Line x1={6.2} y1={6.2} x2={17.8} y2={17.8} {...stroke} strokeWidth={2.1} />
              <Line x1={17.8} y1={6.2} x2={6.2} y2={17.8} {...stroke} strokeWidth={2.1} />
            </>
          );
        case 'close-circle':
          return (
            <>
              <Circle cx={12} cy={12} r={9.2} fill={color} opacity={0.22} />
              <Circle cx={12} cy={12} r={9.2} {...stroke} strokeWidth={1.55} />
              <Line x1={9.1} y1={9.1} x2={14.9} y2={14.9} {...stroke} strokeWidth={1.9} />
              <Line x1={14.9} y1={9.1} x2={9.1} y2={14.9} {...stroke} strokeWidth={1.9} />
            </>
          );
        case 'checkmark':
          return <Polyline points="5.2 12.6 9.8 17.2 19 7.2" {...stroke} strokeWidth={2.2} />;
        case 'checkmark-circle':
          return (
            <>
              <Circle cx={12} cy={12} r={9.2} fill={color} />
              <Polyline
                points="7.8 12.4 10.6 15.2 16.4 9.2"
                stroke="#FFFFFF"
                strokeWidth={2.1}
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
            </>
          );
        case 'ellipsis':
        case 'ellipsis-horizontal':
          return (
            <>
              <Circle cx={5.5} cy={12} r={1.65} fill={color} />
              <Circle cx={12} cy={12} r={1.65} fill={color} />
              <Circle cx={18.5} cy={12} r={1.65} fill={color} />
            </>
          );
        case 'ellipsis-horizontal-circle-outline':
          return (
            <>
              <Circle cx={12} cy={12} r={9.1} {...stroke} />
              <Circle cx={8.2} cy={12} r={1.15} fill={color} />
              <Circle cx={12} cy={12} r={1.15} fill={color} />
              <Circle cx={15.8} cy={12} r={1.15} fill={color} />
            </>
          );
        case 'filter':
          // SF Symbol: line.3.horizontal.decrease
          return (
            <>
              <Line x1={4} y1={7} x2={20} y2={7} {...stroke} strokeWidth={1.95} />
              <Line x1={7} y1={12} x2={17} y2={12} {...stroke} strokeWidth={1.95} />
              <Line x1={10} y1={17} x2={14} y2={17} {...stroke} strokeWidth={1.95} />
            </>
          );
        case 'compose':
          // SF Symbol: square.and.pencil
          return (
            <>
              <Path
                d="M11 4.5H6.8C5.25 4.5 4.5 5.25 4.5 6.8v10.4c0 1.55.75 2.3 2.3 2.3h10.4c1.55 0 2.3-.75 2.3-2.3V13"
                {...stroke}
              />
              <Path
                d="M18.6 3.7a1.75 1.75 0 0 1 2.48 2.48L12.6 14.65l-3.4.95.95-3.4L18.6 3.7z"
                {...stroke}
              />
            </>
          );
        case 'search':
          return (
            <>
              <Circle cx={10.8} cy={10.8} r={6.3} {...stroke} strokeWidth={1.9} />
              <Line x1={15.6} y1={15.6} x2={20} y2={20} {...stroke} strokeWidth={2.05} />
            </>
          );
        case 'mic':
          return (
            <>
              <Rect x={9} y={3.5} width={6} height={10.5} rx={3} {...stroke} />
              <Path d="M6 11.5a6 6 0 0 0 12 0" {...stroke} />
              <Line x1={12} y1={17.5} x2={12} y2={20.5} {...stroke} />
              <Line x1={9.2} y1={20.5} x2={14.8} y2={20.5} {...stroke} />
            </>
          );

        // ── MAILBOXES, FOLDERS & MAIL STATE ────────────────────────────────
        case 'tray':
          return (
            <>
              <Path
                d="M4.2 13.5l1.6-7.2c.2-.85.95-1.45 1.82-1.45h8.76c.87 0 1.62.6 1.82 1.45l1.6 7.2"
                {...stroke}
              />
              <Path
                d="M4.2 13.5h4.3c.45 1.55 1.85 2.65 3.5 2.65s3.05-1.1 3.5-2.65h4.3v4.2c0 1.1-.9 2-2 2H6.2c-1.1 0-2-.9-2-2v-4.2z"
                {...stroke}
              />
            </>
          );
        case 'tray-stack':
          return (
            <>
              <Path d="M5.5 7.5l1.1-3.3c.2-.65.8-1.1 1.5-1.1h7.8c.7 0 1.3.45 1.5 1.1l1.1 3.3" {...stroke} />
              <Path d="M4.2 12.2h4.4c.45 1.4 1.8 2.4 3.4 2.4s2.95-1 3.4-2.4h4.4" {...stroke} />
              <Rect x={4.2} y={7.5} width={15.6} height={12} rx={2.2} {...stroke} />
            </>
          );
        case 'paperplane':
          return (
            <Path d="M20.2 3.8L3.6 10.6l6.4 2.8 2.8 6.4 7.4-16zM10 13.4l10.2-9.6" {...stroke} />
          );
        case 'doc':
        case 'document-text-outline':
          return (
            <>
              <Path
                d="M6.5 3.6h6.9l4.1 4.1v11.1c0 1.1-.9 2-2 2H6.5c-1.1 0-2-.9-2-2V5.6c0-1.1.9-2 2-2z"
                {...stroke}
              />
              <Polyline points="13.2 3.8 13.2 7.8 17.3 7.8" {...stroke} strokeWidth={1.6} />
              <Line x1={8.2} y1={11.8} x2={14.8} y2={11.8} {...stroke} strokeWidth={1.55} />
              <Line x1={8.2} y1={15.3} x2={13.6} y2={15.3} {...stroke} strokeWidth={1.55} />
            </>
          );
        case 'document-text':
          return (
            <>
              <Path
                d="M6.5 3.5h6.7l4.3 4.3v11c0 1.2-.95 2.2-2.2 2.2H6.5c-1.2 0-2.2-1-2.2-2.2V5.7c0-1.2 1-2.2 2.2-2.2z"
                fill={color}
              />
              <Line x1={8.2} y1={12.2} x2={14.6} y2={12.2} stroke="#FFFFFF" strokeWidth={1.65} strokeLinecap="round" />
              <Line x1={8.2} y1={15.6} x2={13.2} y2={15.6} stroke="#FFFFFF" strokeWidth={1.65} strokeLinecap="round" />
            </>
          );
        case 'junk':
          return (
            <>
              <Path d="M4.5 5.1h15l-1.1 12c-.1 1-.9 1.8-1.9 1.8H7.5c-1 0-1.8-.8-1.9-1.8l-1.1-12z" {...stroke} />
              <Line x1={9.2} y1={9.1} x2={14.8} y2={14.7} {...stroke} />
              <Line x1={14.8} y1={9.1} x2={9.2} y2={14.7} {...stroke} />
            </>
          );
        case 'folder':
        case 'folder-outline':
          return (
            <Path
              d="M3.5 7.2c0-1.15.9-2.05 2.05-2.05h3.9c.65 0 1.25.32 1.62.85l.93 1.35h6.45c1.15 0 2.05.9 2.05 2.05v7.55c0 1.15-.9 2.05-2.05 2.05H5.55c-1.15 0-2.05-.9-2.05-2.05V7.2z"
              {...stroke}
            />
          );
        case 'folder-open':
          return (
            <Path
              d="M3.5 7.2c0-1.15.9-2.05 2.05-2.05h3.9c.65 0 1.25.32 1.62.85l.93 1.35h6.45c1.15 0 2.05.9 2.05 2.05v7.55c0 1.15-.9 2.05-2.05 2.05H5.55c-1.15 0-2.05-.9-2.05-2.05V7.2z"
              fill={color}
            />
          );
        case 'archive':
          // SF Symbol: archivebox.fill
          return (
            <>
              <Rect x={3.2} y={4.2} width={17.6} height={4.2} rx={1.3} fill={color} />
              <Path d="M4.8 9.6h14.4v8.2c0 1.1-.9 2-2 2H6.8c-1.1 0-2-.9-2-2V9.6z" fill={color} />
              <Line x1={9.4} y1={13.5} x2={14.6} y2={13.5} stroke="#FFFFFF" strokeWidth={1.8} strokeLinecap="round" />
            </>
          );
        case 'archive-outline':
          return (
            <>
              <Rect x={3.5} y={4.5} width={17} height={4} rx={1.2} {...stroke} />
              <Path d="M5 8.5v9.2c0 1 .8 1.8 1.8 1.8h10.4c1 0 1.8-.8 1.8-1.8V8.5" {...stroke} />
              <Line x1={9.5} y1={12.8} x2={14.5} y2={12.8} {...stroke} />
            </>
          );
        case 'trash':
        case 'trash-outline':
          return (
            <>
              <Line x1={4.5} y1={6.5} x2={19.5} y2={6.5} {...stroke} />
              <Path d="M9 6.5V4.8c0-.7.55-1.3 1.25-1.3h3.5c.7 0 1.25.6 1.25 1.3v1.7" {...stroke} />
              <Path d="M6.5 6.5l.9 12.2c.08 1 .85 1.8 1.85 1.8h5.5c1 0 1.77-.8 1.85-1.8l.9-12.2" {...stroke} />
              <Line x1={10} y1={10.5} x2={10.3} y2={17} {...stroke} strokeWidth={1.55} />
              <Line x1={14} y1={10.5} x2={13.7} y2={17} {...stroke} strokeWidth={1.55} />
            </>
          );
        case 'flag':
        case 'flag-fill':
          return (
            <>
              <Line x1={5.5} y1={4} x2={5.5} y2={20} {...stroke} strokeWidth={1.9} />
              <Path
                d="M5.5 5h11.5l-2.4 4.2 2.4 4.2H5.5z"
                fill={color}
                stroke={color}
                strokeWidth={1.4}
                strokeLinejoin="round"
              />
            </>
          );
        case 'flag-outline':
          return (
            <>
              <Line x1={5.5} y1={4} x2={5.5} y2={20} {...stroke} />
              <Path d="M5.5 5h11.5l-2.4 4.2 2.4 4.2H5.5" {...stroke} />
            </>
          );
        case 'star':
          return (
            <Path
              d="M12 3.6l2.55 5.18 5.72.83-4.14 4.03.98 5.7L12 16.65l-5.11 2.69.98-5.7-4.14-4.03 5.72-.83L12 3.6z"
              fill={color}
              stroke={color}
              strokeWidth={1.2}
              strokeLinejoin="round"
            />
          );
        case 'star-outline':
          return (
            <Path
              d="M12 3.8l2.55 5.15 5.7.83-4.12 4.02.97 5.68L12 16.8l-5.1 2.68.97-5.68-4.12-4.02 5.7-.83L12 3.8z"
              {...stroke}
            />
          );
        case 'clock':
        case 'time-outline':
          return (
            <>
              <Circle cx={12} cy={12} r={8.4} {...stroke} />
              <Polyline points="12 7.5 12 12 15.2 13.8" {...stroke} />
            </>
          );
        case 'time':
          return (
            <>
              <Circle cx={12} cy={12} r={8.8} fill={color} />
              <Polyline
                points="12 7.4 12 12 15.4 13.9"
                stroke="#FFFFFF"
                strokeWidth={1.9}
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
            </>
          );
        case 'calendar-outline':
          return (
            <>
              <Rect x={3.8} y={5.2} width={16.4} height={15} rx={2.8} {...stroke} />
              <Line x1={3.8} y1={9.8} x2={20.2} y2={9.8} {...stroke} strokeWidth={1.55} />
              <Line x1={8.2} y1={3.4} x2={8.2} y2={6.8} {...stroke} strokeWidth={1.9} />
              <Line x1={15.8} y1={3.4} x2={15.8} y2={6.8} {...stroke} strokeWidth={1.9} />
            </>
          );
        case 'paperclip':
        case 'attach':
        case 'attach-outline':
          return (
            <Path
              d="M18.5 11.4l-7.6 7.6a4.2 4.2 0 0 1-5.95-5.95l8.3-8.3a2.8 2.8 0 0 1 3.96 3.96l-8.1 8.1a1.4 1.4 0 0 1-1.98-1.98l7.3-7.3"
              {...stroke}
            />
          );
        case 'at':
        case 'at-outline':
          return (
            <>
              <Circle cx={12} cy={12} r={3.6} {...stroke} />
              <Path d="M15.6 12v1.2a2.4 2.4 0 0 0 4.8 0V12a8.4 8.4 0 1 0-3.2 6.6" {...stroke} />
            </>
          );
        case 'unread':
          return (
            <>
              <Circle cx={12} cy={12} r={8.2} {...stroke} />
              <Circle cx={12} cy={12} r={3.2} fill={color} />
            </>
          );
        case 'mail': {
          // SF Symbol: envelope.fill (contrasting flap stroke when icon itself is white on blue badge!)
          const isWhiteFill = /^#fff(?:fff)?$/i.test((color || '').trim());
          return (
            <>
              <Rect x={3.2} y={5.4} width={17.6} height={13.2} rx={2.6} fill={color} />
              <Path
                d="M4.2 7.2l7.8 5.6 7.8-5.6"
                stroke={isWhiteFill ? '#0A84FF' : '#FFFFFF'}
                strokeWidth={1.75}
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
                opacity={isWhiteFill ? 0.92 : 0.82}
              />
            </>
          );
        }
        case 'mail-outline':
          return (
            <>
              <Rect x={3.5} y={5.5} width={17} height={13} rx={2.4} {...stroke} />
              <Polyline points="4.4 7.2 12 12.6 19.6 7.2" {...stroke} strokeWidth={1.65} />
            </>
          );
        case 'mail-unread':
        case 'mail-unread-outline':
          // SF Symbol: envelope.badge
          return (
            <>
              <Path
                d="M14.2 5.6H5.8c-1.25 0-2.3 1-2.3 2.25v8.3c0 1.25 1.05 2.25 2.3 2.25h12.4c1.25 0 2.3-1 2.3-2.25V12.2"
                {...stroke}
              />
              <Polyline points="4.5 7.4 11.8 12.5 16 9.6" {...stroke} strokeWidth={1.6} />
              <Circle cx={18.8} cy={6.2} r={2.8} fill={color} />
            </>
          );
        case 'mail-open':
        case 'mail-open-outline':
          // SF Symbol: envelope.open
          return (
            <>
              <Path d="M3.8 10.2L12 4.6l8.2 5.6v7.4c0 1.1-.9 2-2 2H5.8c-1.1 0-2-.9-2-2v-7.4z" {...stroke} />
              <Polyline points="4.2 10.5 12 15.2 19.8 10.5" {...stroke} strokeWidth={1.6} />
            </>
          );

        // ── APPLE MAIL CATEGORIES (iOS 26/27) ──────────────────────────────
        case 'person':
          // SF Symbol: person.fill
          return (
            <>
              <Circle cx={12} cy={7.8} r={3.9} fill={color} />
              <Path d="M4.6 19.6c.4-3.7 3.4-6.1 7.4-6.1s7 2.4 7.4 6.1c.08.7-.45 1.2-1.15 1.2H5.75c-.7 0-1.23-.5-1.15-1.2z" fill={color} />
            </>
          );
        case 'person-outline':
          return (
            <>
              <Circle cx={12} cy={8} r={3.6} {...stroke} />
              <Path d="M5 19.5c.6-3.4 3.4-5.5 7-5.5s6.4 2.1 7 5.5" {...stroke} />
            </>
          );
        case 'person-circle-outline':
          return (
            <>
              <Circle cx={12} cy={12} r={9.1} {...stroke} />
              <Circle cx={12} cy={9.3} r={2.8} {...stroke} strokeWidth={1.65} />
              <Path d="M6.8 18.6c1.1-2.3 3-3.5 5.2-3.5s4.1 1.2 5.2 3.5" {...stroke} strokeWidth={1.65} />
            </>
          );
        case 'person-add-outline':
          return (
            <>
              <Circle cx={9.8} cy={8.2} r={3.3} {...stroke} />
              <Path d="M3.8 19.2c.5-3.1 2.9-5 6-5s5.5 1.9 6 5" {...stroke} />
              <Line x1={18.5} y1={8.5} x2={18.5} y2={14.1} {...stroke} strokeWidth={1.85} />
              <Line x1={15.7} y1={11.3} x2={21.3} y2={11.3} {...stroke} strokeWidth={1.85} />
            </>
          );
        case 'people':
          return (
            <>
              <Circle cx={9.2} cy={8.4} r={3.2} fill={color} />
              <Path d="M3.4 18.8c.4-2.9 2.7-4.8 5.8-4.8s5.4 1.9 5.8 4.8c.05.5-.35.95-.9.95H4.3c-.55 0-.95-.45-.9-.95z" fill={color} />
              <Circle cx={16.5} cy={9.5} r={2.4} fill={color} opacity={0.85} />
              <Path d="M16.2 14.2c2.1.2 3.9 1.6 4.4 3.9.1.5-.25.95-.75.95h-3.4" fill={color} opacity={0.85} />
            </>
          );
        case 'people-outline':
          return (
            <>
              <Circle cx={9.2} cy={8.4} r={3} {...stroke} />
              <Path d="M3.6 19c.5-2.8 2.7-4.6 5.6-4.6s5.1 1.8 5.6 4.6" {...stroke} />
              <Circle cx={16.6} cy={9.6} r={2.2} {...stroke} strokeWidth={1.6} />
              <Path d="M16.2 14.4c2 .2 3.6 1.5 4.2 3.8" {...stroke} strokeWidth={1.6} />
            </>
          );
        case 'cart':
          // SF Symbol: cart.fill
          return (
            <>
              <Path
                d="M3.2 5h2.4l1.9 8.8c.2.9 1 1.5 1.9 1.5h7.8c.9 0 1.65-.6 1.88-1.45l1.32-5.15H7.2"
                fill={color}
                stroke={color}
                strokeWidth={1.6}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <Circle cx={9.6} cy={18.8} r={1.65} fill={color} />
              <Circle cx={17.2} cy={18.8} r={1.65} fill={color} />
            </>
          );
        case 'cart-outline':
          return (
            <>
              <Path d="M3.2 5h2.4l1.9 8.8c.2.9 1 1.5 1.9 1.5h7.8c.9 0 1.65-.6 1.88-1.45l1.32-5.15H6.8" {...stroke} />
              <Circle cx={9.6} cy={18.8} r={1.4} fill={color} />
              <Circle cx={17.2} cy={18.8} r={1.4} fill={color} />
            </>
          );
        case 'chatbubble-ellipses':
          // SF Symbol: ellipsis.bubble.fill
          return (
            <>
              <Path
                d="M12 4.2c-4.85 0-8.6 3.25-8.6 7.35 0 1.85.75 3.55 2 4.85L4.1 20.1l4.05-1.15c1.2.45 2.5.7 3.85.7 4.85 0 8.6-3.25 8.6-7.35S16.85 4.2 12 4.2z"
                fill={color}
              />
              <Circle cx={8.6} cy={11.6} r={1.15} fill="#FFFFFF" opacity={0.92} />
              <Circle cx={12} cy={11.6} r={1.15} fill="#FFFFFF" opacity={0.92} />
              <Circle cx={15.4} cy={11.6} r={1.15} fill="#FFFFFF" opacity={0.92} />
            </>
          );
        case 'chatbubble-ellipses-outline':
          return (
            <>
              <Path
                d="M12 4.5c-4.6 0-8.2 3.1-8.2 7 0 1.75.7 3.35 1.9 4.6L4.5 19.6l3.8-1.1c1.15.42 2.4.65 3.7.65 4.6 0 8.2-3.1 8.2-7s-3.6-7.65-8.2-7.65z"
                {...stroke}
              />
              <Circle cx={8.8} cy={11.7} r={1} fill={color} />
              <Circle cx={12} cy={11.7} r={1} fill={color} />
              <Circle cx={15.2} cy={11.7} r={1} fill={color} />
            </>
          );
        case 'chatbubble-outline':
          return (
            <Path
              d="M12 4.5c-4.6 0-8.2 3.1-8.2 7 0 1.75.7 3.35 1.9 4.6L4.5 19.6l3.8-1.1c1.15.42 2.4.65 3.7.65 4.6 0 8.2-3.1 8.2-7s-3.6-7.65-8.2-7.65z"
              {...stroke}
            />
          );
        case 'megaphone':
          // SF Symbol: megaphone.fill
          return (
            <>
              <Path
                d="M18.6 4.8L8.4 9H5.2c-1.1 0-2 .9-2 2v2c0 1.1.9 2 2 2h3.2l10.2 4.2c.65.25 1.4-.2 1.4-.92V5.72c0-.72-.75-1.17-1.4-.92z"
                fill={color}
              />
              <Path d="M6.8 15l1.2 4.4c.18.65.85 1 1.5.8l1-.3c.6-.2.95-.82.8-1.42L10.3 15" fill={color} />
            </>
          );
        case 'megaphone-outline':
          return (
            <>
              <Path
                d="M18.4 5.2L8.5 9.2H5.4c-1 0-1.8.8-1.8 1.8v2c0 1 .8 1.8 1.8 1.8h3.1l9.9 4c.6.24 1.2-.2 1.2-.84V6.04c0-.64-.6-1.08-1.2-.84z"
                {...stroke}
              />
              <Path d="M7.2 14.8l1.1 4c.15.55.72.88 1.28.72l.82-.24" {...stroke} />
            </>
          );

        // ── REPLY, FORWARD & DIRECTIONAL ARROWS ────────────────────────────
        case 'reply':
        case 'return-up-back':
        case 'return-up-back-outline':
          return (
            <Path
              d="M9.5 7L4 12l5.5 5v-3.2c4.4 0 7.6 1.35 10 4.4-.7-4.9-3.6-8.7-10-9.3V7z"
              fill={name === 'return-up-back' ? color : 'none'}
              stroke={color}
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          );
        case 'forward':
        case 'arrow-redo':
        case 'arrow-redo-outline':
          return (
            <Path
              d="M14.5 7L20 12l-5.5 5v-3.2c-4.4 0-7.6 1.35-10 4.4.7-4.9 3.6-8.7 10-9.3V7z"
              fill={name === 'arrow-redo' ? color : 'none'}
              stroke={color}
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          );
        case 'arrow-undo':
          return (
            <>
              <Polyline points="8.5 4.7 4.2 9 8.5 13.3" {...stroke} strokeWidth={1.95} />
              <Path d="M4.8 9h9.6a5.2 5.2 0 1 1 0 10.4H11" {...stroke} strokeWidth={1.9} />
            </>
          );
        case 'arrow-up':
          return (
            <>
              <Line x1={12} y1={19} x2={12} y2={5.5} {...stroke} strokeWidth={2.2} />
              <Polyline points="6.5 10.8 12 5.2 17.5 10.8" {...stroke} strokeWidth={2.2} />
            </>
          );
        case 'arrow-down-circle':
          return (
            <>
              <Circle cx={12} cy={12} r={9.2} fill={color} />
              <Line x1={12} y1={7.8} x2={12} y2={15.8} stroke="#FFFFFF" strokeWidth={1.95} strokeLinecap="round" />
              <Polyline
                points="8.6 12.8 12 16.2 15.4 12.8"
                stroke="#FFFFFF"
                strokeWidth={1.95}
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
            </>
          );

        // ── MEDIA, ATTACHMENTS & FORMATTING ────────────────────────────────
        case 'camera':
          return (
            <>
              <Path
                d="M4.2 8.2c0-1.1.9-2 2-2h2l1.2-1.8c.3-.45.8-.7 1.35-.7h2.5c.55 0 1.05.25 1.35.7L15.8 6.2h2c1.1 0 2 .9 2 2v9.2c0 1.1-.9 2-2 2H6.2c-1.1 0-2-.9-2-2V8.2z"
                fill={color}
              />
              <Circle cx={12} cy={12.8} r={3.3} fill="#FFFFFF" opacity={0.92} />
              <Circle cx={12} cy={12.8} r={2.1} fill={color} />
            </>
          );
        case 'camera-outline':
          return (
            <>
              <Path
                d="M4.2 8.4c0-1.1.9-2 2-2h2.1l1.1-1.7c.3-.45.8-.7 1.3-.7h2.6c.5 0 1 .25 1.3.7l1.1 1.7h2.1c1.1 0 2 .9 2 2v8.8c0 1.1-.9 2-2 2H6.2c-1.1 0-2-.9-2-2V8.4z"
                {...stroke}
              />
              <Circle cx={12} cy={12.8} r={3.1} {...stroke} strokeWidth={1.7} />
            </>
          );
        case 'images':
          return (
            <>
              <Rect x={3.8} y={5.2} width={16.4} height={13.6} rx={2.8} fill={color} />
              <Circle cx={8.8} cy={9.6} r={1.55} fill="#FFFFFF" opacity={0.92} />
              <Path d="M4.5 17.6l4.4-4.6 3.1 2.9 2.6-2.4 4.9 4.1z" fill="#FFFFFF" opacity={0.86} />
            </>
          );
        case 'images-outline':
        case 'image-outline':
          return (
            <>
              <Rect x={3.8} y={5.2} width={16.4} height={13.6} rx={2.6} {...stroke} />
              <Circle cx={8.8} cy={9.6} r={1.35} fill={color} />
              <Path d="M4.8 17.4l4.4-4.4 3.1 2.8 2.4-2.3 4.5 3.9" {...stroke} strokeWidth={1.65} />
            </>
          );
        case 'grid':
          // SF Symbol: tablecells
          return (
            <>
              <Rect x={3.8} y={4.8} width={16.4} height={14.4} rx={2.4} {...stroke} />
              <Line x1={3.8} y1={9.8} x2={20.2} y2={9.8} {...stroke} strokeWidth={1.55} />
              <Line x1={3.8} y1={14.4} x2={20.2} y2={14.4} {...stroke} strokeWidth={1.55} />
              <Line x1={9.8} y1={4.8} x2={9.8} y2={19.2} {...stroke} strokeWidth={1.55} />
            </>
          );
        case 'download-outline':
          return (
            <>
              <Circle cx={12} cy={12} r={9} {...stroke} />
              <Line x1={12} y1={7.8} x2={12} y2={15.2} {...stroke} strokeWidth={1.85} />
              <Polyline points="8.8 12.2 12 15.5 15.2 12.2" {...stroke} strokeWidth={1.85} />
            </>
          );
        case 'cloud-download':
        case 'cloud-download-outline':
          return (
            <>
              <Path
                d="M7.2 16.5H6.5a3.8 3.8 0 0 1-.4-7.58A5.4 5.4 0 0 1 16.6 7.8a4.2 4.2 0 0 1 .9 8.7h-.7"
                {...stroke}
              />
              <Line x1={12} y1={11.5} x2={12} y2={19.5} {...stroke} strokeWidth={1.85} />
              <Polyline points="9.2 16.8 12 19.6 14.8 16.8" {...stroke} strokeWidth={1.85} />
            </>
          );
        case 'cloud-done-outline':
          return (
            <>
              <Path
                d="M6.8 17.5a3.8 3.8 0 0 1-.4-7.58A5.4 5.4 0 0 1 16.9 8.8a4.2 4.2 0 0 1 .6 8.7H6.8z"
                {...stroke}
              />
              <Polyline points="9.2 13.4 11.2 15.3 15 11.4" {...stroke} strokeWidth={1.75} />
            </>
          );
        case 'share-outline':
          // SF Symbol: square.and.arrow.up
          return (
            <>
              <Line x1={12} y1={14.8} x2={12} y2={3.8} {...stroke} strokeWidth={1.85} />
              <Polyline points="8.4 7.4 12 3.8 15.6 7.4" {...stroke} strokeWidth={1.85} />
              <Path d="M8.5 9.8H6.5c-1.1 0-2 .9-2 2v6.6c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2v-6.6c0-1.1-.9-2-2-2h-2" {...stroke} />
            </>
          );
        case 'open-outline':
          // SF Symbol: arrow.up.forward.app
          return (
            <>
              <Path d="M10.5 5.2H6.5c-1.1 0-2 .9-2 2v10.3c0 1.1.9 2 2 2h10.3c1.1 0 2-.9 2-2v-4" {...stroke} />
              <Polyline points="13.8 4.8 19.2 4.8 19.2 10.2" {...stroke} strokeWidth={1.85} />
              <Line x1={11.5} y1={12.5} x2={19} y2={5} {...stroke} strokeWidth={1.85} />
            </>
          );
        case 'copy-outline':
          // SF Symbol: doc.on.doc
          return (
            <>
              <Rect x={8.5} y={7.5} width={11} height={13} rx={2} {...stroke} />
              <Path d="M15.5 7.5V5.5c0-1.1-.9-2-2-2h-7c-1.1 0-2 .9-2 2v9c0 1.1.9 2 2 2h2" {...stroke} />
            </>
          );
        case 'link-outline':
          return (
            <>
              <Path d="M10.2 13.8a3.8 3.8 0 0 0 5.4 0l2.8-2.8a3.8 3.8 0 0 0-5.4-5.4l-1.5 1.5" {...stroke} />
              <Path d="M13.8 10.2a3.8 3.8 0 0 0-5.4 0l-2.8 2.8a3.8 3.8 0 0 0 5.4 5.4l1.5-1.5" {...stroke} />
            </>
          );
        case 'unlink-outline':
          return (
            <>
              <Path d="M15 9l3.2-3.2a3.4 3.4 0 0 0-4.8-4.8L10.2 4.2" {...stroke} />
              <Path d="M9 15l-3.2 3.2a3.4 3.4 0 0 0 4.8 4.8L13.8 19.8" {...stroke} />
              <Line x1={4.5} y1={4.5} x2={19.5} y2={19.5} {...stroke} strokeWidth={1.9} />
            </>
          );
        case 'list-outline':
          // SF Symbol: list.bullet
          return (
            <>
              <Circle cx={4.8} cy={7} r={1.2} fill={color} />
              <Circle cx={4.8} cy={12} r={1.2} fill={color} />
              <Circle cx={4.8} cy={17} r={1.2} fill={color} />
              <Line x1={8.8} y1={7} x2={19.5} y2={7} {...stroke} />
              <Line x1={8.8} y1={12} x2={19.5} y2={12} {...stroke} />
              <Line x1={8.8} y1={17} x2={19.5} y2={17} {...stroke} />
            </>
          );
        case 'list-numbered-outline':
          // SF Symbol: list.number
          return (
            <>
              <Line x1={4.8} y1={5.2} x2={4.8} y2={8.6} {...stroke} strokeWidth={1.65} />
              <Line x1={3.8} y1={8.6} x2={5.8} y2={8.6} {...stroke} strokeWidth={1.55} />
              <Path d="M3.7 11.4c0-.6.5-1 1.1-1 .6 0 1.1.4 1.1.9 0 .6-.6 1-1.4 1.6L3.6 13.8h2.5" {...stroke} strokeWidth={1.45} />
              <Path d="M3.7 16.3h2.1l-1.1 1.1c.7.1 1.2.5 1.2 1.1 0 .6-.5 1-1.2 1-.5 0-.9-.2-1.1-.5" {...stroke} strokeWidth={1.45} />
              <Line x1={9.2} y1={7} x2={19.5} y2={7} {...stroke} />
              <Line x1={9.2} y1={12} x2={19.5} y2={12} {...stroke} />
              <Line x1={9.2} y1={17} x2={19.5} y2={17} {...stroke} />
            </>
          );
        case 'quote-outline':
          // SF Symbol: text.quote (clean left accent bar + 3 balanced lines)
          return (
            <>
              <Line x1={4.8} y1={6.2} x2={4.8} y2={17.8} {...stroke} strokeWidth={2.3} />
              <Line x1={9.2} y1={7.5} x2={19.5} y2={7.5} {...stroke} />
              <Line x1={9.2} y1={12} x2={17.4} y2={12} {...stroke} />
              <Line x1={9.2} y1={16.5} x2={15.2} y2={16.5} {...stroke} />
            </>
          );
        case 'reorder-three-outline':
          // SF Symbol: text.alignleft (unmistakably left-aligned)
          return (
            <>
              <Line x1={4} y1={6.5} x2={20} y2={6.5} {...stroke} />
              <Line x1={4} y1={10.5} x2={14} y2={10.5} {...stroke} />
              <Line x1={4} y1={14.5} x2={18.2} y2={14.5} {...stroke} />
              <Line x1={4} y1={18.5} x2={12} y2={18.5} {...stroke} />
            </>
          );
        case 'menu-outline':
          // SF Symbol: text.aligncenter (unmistakably centered)
          return (
            <>
              <Line x1={4} y1={6.5} x2={20} y2={6.5} {...stroke} />
              <Line x1={7} y1={10.5} x2={17} y2={10.5} {...stroke} />
              <Line x1={5} y1={14.5} x2={19} y2={14.5} {...stroke} />
              <Line x1={8} y1={18.5} x2={16} y2={18.5} {...stroke} />
            </>
          );
        case 'filter-outline':
          // SF Symbol: text.alignright (unmistakably right-aligned)
          return (
            <>
              <Line x1={4} y1={6.5} x2={20} y2={6.5} {...stroke} />
              <Line x1={10} y1={10.5} x2={20} y2={10.5} {...stroke} />
              <Line x1={5.8} y1={14.5} x2={20} y2={14.5} {...stroke} />
              <Line x1={12} y1={18.5} x2={20} y2={18.5} {...stroke} />
            </>
          );

        // ── CONTACT CARD & COMMUNICATION ───────────────────────────────────
        case 'call':
          // SF Symbol: phone.fill
          return (
            <Path
              d="M6.6 4.2c.6-.5 1.5-.4 2 .2l2.1 2.7c.4.5.35 1.25-.1 1.7L9.3 10.1a11.3 11.3 0 0 0 4.6 4.6l1.3-1.3c.45-.45 1.2-.5 1.7-.1l2.7 2.1c.6.5.7 1.4.2 2l-1.1 1.2c-.9.9-2.25 1.25-3.5.85-4.7-1.5-8.95-5.75-10.45-10.45-.4-1.25-.05-2.6.85-3.5l1-1.3z"
              fill={color}
            />
          );
        case 'call-outline':
          return (
            <Path
              d="M6.8 4.6c.55-.45 1.35-.35 1.8.2l1.9 2.4c.38.48.32 1.16-.1 1.58l-1.2 1.2a10.6 10.6 0 0 0 4.82 4.82l1.2-1.2c.42-.42 1.1-.48 1.58-.1l2.4 1.9c.55.45.65 1.25.2 1.8l-.9 1.05c-.85.85-2.1 1.15-3.25.78-4.4-1.4-8.4-5.4-9.8-9.8-.37-1.15-.07-2.4.78-3.25L6.8 4.6z"
              {...stroke}
            />
          );
        case 'logo-whatsapp':
          return (
            <>
              <Path
                d="M12 3.6a8.35 8.35 0 0 0-7.24 12.52L3.8 20.4l4.42-.94A8.35 8.35 0 1 0 12 3.6z"
                {...stroke}
                strokeWidth={1.85}
              />
              <Path
                d="M9.3 8.8c.25-.25.6-.2.8.1l.9 1.25c.18.25.15.6-.06.8l-.52.52a5.2 5.2 0 0 0 2.1 2.1l.52-.52c.2-.21.55-.24.8-.06l1.25.9c.3.2.35.55.1.8l-.5.55c-.45.45-1.15.6-1.78.38-2.15-.74-4.1-2.69-4.84-4.84-.22-.63-.07-1.33.38-1.78l.85-.2z"
                fill={color}
              />
            </>
          );
        case 'gift-outline':
          return (
            <>
              <Rect x={4.2} y={8.8} width={15.6} height={3.6} rx={1} {...stroke} />
              <Path d="M5.6 12.4v6.4c0 1 .8 1.8 1.8 1.8h9.2c1 0 1.8-.8 1.8-1.8v-6.4" {...stroke} />
              <Line x1={12} y1={8.8} x2={12} y2={20.6} {...stroke} strokeWidth={1.6} />
              <Path d="M12 8.8H9.2a2.1 2.1 0 1 1 0-4.2C11.2 4.6 12 8.8 12 8.8z" {...stroke} strokeWidth={1.6} />
              <Path d="M12 8.8h2.8a2.1 2.1 0 1 0 0-4.2C12.8 4.6 12 8.8 12 8.8z" {...stroke} strokeWidth={1.6} />
            </>
          );
        case 'briefcase-outline':
          return (
            <>
              <Rect x={3.8} y={7.6} width={16.4} height={11.8} rx={2.4} {...stroke} />
              <Path d="M9 7.6V5.8c0-.9.7-1.6 1.6-1.6h2.8c.9 0 1.6.7 1.6 1.6v1.8" {...stroke} />
              <Line x1={3.8} y1={12.8} x2={20.2} y2={12.8} {...stroke} strokeWidth={1.55} />
            </>
          );
        case 'location-outline':
          return (
            <>
              <Path d="M12 20.6s6.4-5.4 6.4-10.3a6.4 6.4 0 1 0-12.8 0c0 4.9 6.4 10.3 6.4 10.3z" {...stroke} />
              <Circle cx={12} cy={10.2} r={2.2} {...stroke} strokeWidth={1.65} />
            </>
          );
        case 'globe-outline':
          return (
            <>
              <Circle cx={12} cy={12} r={8.6} {...stroke} />
              <Path d="M12 3.4c2.4 2.3 3.7 5.3 3.7 8.6s-1.3 6.3-3.7 8.6c-2.4-2.3-3.7-5.3-3.7-8.6S9.6 5.7 12 3.4z" {...stroke} strokeWidth={1.55} />
              <Line x1={3.8} y1={9.4} x2={20.2} y2={9.4} {...stroke} strokeWidth={1.45} />
              <Line x1={3.8} y1={14.6} x2={20.2} y2={14.6} {...stroke} strokeWidth={1.45} />
            </>
          );

        // ── SYSTEM, SECURITY, THEME & UPDATER ──────────────────────────────
        case 'sparkles':
        case 'sparkles-outline':
          // SF Symbol: sparkles (iOS 27 Apple Intelligence star cluster)
          return (
            <>
              <Path
                d="M11 3.4l1.55 4.45 4.45 1.55-4.45 1.55L11 15.4l-1.55-4.45L5 9.4l4.45-1.55L11 3.4z"
                fill={name === 'sparkles' ? color : 'none'}
                stroke={color}
                strokeWidth={1.6}
                strokeLinejoin="round"
              />
              <Path
                d="M17.8 13.6l.85 2.25 2.25.85-2.25.85-.85 2.25-.85-2.25-2.25-.85 2.25-.85.85-2.25z"
                fill={color}
              />
              <Circle cx={6.4} cy={17.2} r={1.1} fill={color} />
            </>
          );
        case 'sync':
        case 'sync-outline':
        case 'refresh-outline':
          // SF Symbol: arrow.trianglehead.2.clockwise
          return (
            <>
              <Path d="M19.2 10.2A7.5 7.5 0 0 0 6.3 6.8" {...stroke} strokeWidth={1.85} />
              <Polyline points="16.2 10.4 19.6 10.6 19.8 7.2" {...stroke} strokeWidth={1.85} />
              <Path d="M4.8 13.8a7.5 7.5 0 0 0 12.9 3.4" {...stroke} strokeWidth={1.85} />
              <Polyline points="7.8 13.6 4.4 13.4 4.2 16.8" {...stroke} strokeWidth={1.85} />
            </>
          );
        case 'settings-outline':
          // SF Symbol: gearshape
          return (
            <>
              <Circle cx={12} cy={12} r={3.1} {...stroke} />
              <Path
                d="M19.4 13.4a7.6 7.6 0 0 0 .06-2.8l1.6-1.25-1.7-2.95-1.95.6a7.7 7.7 0 0 0-2.4-1.4L14.5 3.6h-5l-.5 2a7.7 7.7 0 0 0-2.4 1.4l-1.95-.6-1.7 2.95 1.6 1.25a7.6 7.6 0 0 0 .06 2.8l-1.6 1.25 1.7 2.95 1.95-.6a7.7 7.7 0 0 0 2.4 1.4l.5 2h5l.5-2a7.7 7.7 0 0 0 2.4-1.4l1.95.6 1.7-2.95-1.6-1.25z"
                {...stroke}
                strokeWidth={1.65}
              />
            </>
          );
        case 'sunny-outline':
          // SF Symbol: sun.max
          return (
            <>
              <Circle cx={12} cy={12} r={4.2} {...stroke} />
              <Line x1={12} y1={3.2} x2={12} y2={5.2} {...stroke} />
              <Line x1={12} y1={18.8} x2={12} y2={20.8} {...stroke} />
              <Line x1={3.2} y1={12} x2={5.2} y2={12} {...stroke} />
              <Line x1={18.8} y1={12} x2={20.8} y2={12} {...stroke} />
              <Line x1={5.8} y1={5.8} x2={7.2} y2={7.2} {...stroke} />
              <Line x1={16.8} y1={16.8} x2={18.2} y2={18.2} {...stroke} />
              <Line x1={18.2} y1={5.8} x2={16.8} y2={7.2} {...stroke} />
              <Line x1={7.2} y1={16.8} x2={5.8} y2={18.2} {...stroke} />
            </>
          );
        case 'moon-outline':
          return (
            <Path
              d="M19.4 14.8A7.8 7.8 0 0 1 9.2 4.6a8 8 0 1 0 10.2 10.2z"
              {...stroke}
            />
          );
        case 'notifications':
          return (
            <>
              <Path
                d="M12 3.8a5.4 5.4 0 0 0-5.4 5.4v3.4c0 1.2-.55 2.35-1.5 3.1l-.4.3h14.6l-.4-.3c-.95-.75-1.5-1.9-1.5-3.1V9.2A5.4 5.4 0 0 0 12 3.8z"
                fill={color}
              />
              <Path d="M9.6 18a2.4 2.4 0 0 0 4.8 0" fill={color} />
            </>
          );
        case 'notifications-outline':
        case 'volume-high-outline':
          return (
            <>
              <Path
                d="M12 4a5.2 5.2 0 0 0-5.2 5.2v3.3c0 1.2-.55 2.3-1.5 3.1l-.3.25h14l-.3-.25c-.95-.8-1.5-1.9-1.5-3.1V9.2A5.2 5.2 0 0 0 12 4z"
                {...stroke}
              />
              <Path d="M9.8 18.2a2.2 2.2 0 0 0 4.4 0" {...stroke} />
            </>
          );
        case 'volume-mute-outline':
          // SF Symbol: bell.slash
          return (
            <>
              <Path d="M9.4 4.8A5.2 5.2 0 0 1 17.2 9.2v3.3c0 .7.2 1.35.55 1.9" {...stroke} />
              <Path d="M6.8 10.8v1.7c0 1.2-.55 2.3-1.5 3.1l-.3.25h10.2" {...stroke} />
              <Path d="M9.8 18.2a2.2 2.2 0 0 0 4.1 1" {...stroke} />
              <Line x1={4.5} y1={4.5} x2={19.5} y2={19.5} {...stroke} strokeWidth={1.9} />
            </>
          );
        case 'lock-closed':
          return (
            <>
              <Path d="M8.2 10.2V7.6a3.8 3.8 0 0 1 7.6 0v2.6" {...stroke} strokeWidth={2.0} />
              <Rect x={5.4} y={10.2} width={13.2} height={10} rx={2.8} fill={color} />
            </>
          );
        case 'finger-print':
          // SF Symbol: touchid
          return (
            <>
              <Path d="M7.5 6.4A7.6 7.6 0 0 1 18.6 9.5" {...stroke} strokeWidth={1.65} />
              <Path d="M5.4 10.8A7.2 7.2 0 0 1 12 5.6" {...stroke} strokeWidth={1.65} />
              <Path d="M8.2 15.8v-3.5a3.8 3.8 0 0 1 7.6 0v2.4c0 1.8-.6 3.5-1.6 4.8" {...stroke} strokeWidth={1.65} />
              <Path d="M12 11.4v3.8c0 2-.8 3.8-2.2 5" {...stroke} strokeWidth={1.65} />
              <Path d="M5.8 15.5c.3 1.4.8 2.6 1.6 3.6" {...stroke} strokeWidth={1.65} />
              <Path d="M18.8 13.5c0 2.2-.5 4-1.4 5.5" {...stroke} strokeWidth={1.65} />
            </>
          );
        case 'backspace-outline':
          // SF Symbol: delete.left
          return (
            <>
              <Path d="M9.2 6.2h9.5c1.1 0 2 .9 2 2v7.6c0 1.1-.9 2-2 2H9.2l-5.5-5.8 5.5-5.8z" {...stroke} />
              <Line x1={12.4} y1={9.8} x2={16.8} y2={14.2} {...stroke} strokeWidth={1.85} />
              <Line x1={16.8} y1={9.8} x2={12.4} y2={14.2} {...stroke} strokeWidth={1.85} />
            </>
          );
        case 'eye-outline':
          return (
            <>
              <Path d="M2.8 12s3.4-5.8 9.2-5.8S21.2 12 21.2 12s-3.4 5.8-9.2 5.8S2.8 12 2.8 12z" {...stroke} />
              <Circle cx={12} cy={12} r={2.8} {...stroke} />
            </>
          );
        case 'eye-off-outline':
          return (
            <>
              <Path d="M3.2 12s3.2-5.4 8.8-5.4c1.4 0 2.7.35 3.8.95" {...stroke} />
              <Path d="M20.8 12s-3.2 5.4-8.8 5.4c-1.4 0-2.7-.35-3.8-.95" {...stroke} />
              <Line x1={4.2} y1={4.2} x2={19.8} y2={19.8} {...stroke} strokeWidth={1.9} />
            </>
          );
        case 'hardware-chip':
          // SF Symbol: cpu
          return (
            <>
              <Rect x={6.4} y={6.4} width={11.2} height={11.2} rx={2.2} {...stroke} />
              <Rect x={9.6} y={9.6} width={4.8} height={4.8} rx={0.9} fill={color} />
              <Line x1={9.5} y1={3.4} x2={9.5} y2={6.2} {...stroke} />
              <Line x1={14.5} y1={3.4} x2={14.5} y2={6.2} {...stroke} />
              <Line x1={9.5} y1={17.8} x2={9.5} y2={20.6} {...stroke} />
              <Line x1={14.5} y1={17.8} x2={14.5} y2={20.6} {...stroke} />
              <Line x1={3.4} y1={9.5} x2={6.2} y2={9.5} {...stroke} />
              <Line x1={3.4} y1={14.5} x2={6.2} y2={14.5} {...stroke} />
              <Line x1={17.8} y1={9.5} x2={20.6} y2={9.5} {...stroke} />
              <Line x1={17.8} y1={14.5} x2={20.6} y2={14.5} {...stroke} />
            </>
          );
        case 'layers-outline':
          // SF Symbol: square.stack.3d.up
          return (
            <>
              <Path d="M12 4.2l8.2 4.4-8.2 4.4-8.2-4.4L12 4.2z" {...stroke} />
              <Polyline points="4.2 12.6 12 16.8 19.8 12.6" {...stroke} />
              <Polyline points="4.2 16.2 12 20.4 19.8 16.2" {...stroke} />
            </>
          );
        case 'print-outline':
          return (
            <>
              <Path d="M7.2 8.2V4.8h9.6v3.4" {...stroke} />
              <Rect x={3.8} y={8.2} width={16.4} height={7.6} rx={2} {...stroke} />
              <Rect x={7.2} y={13.4} width={9.6} height={6.2} rx={1.1} {...stroke} />
            </>
          );
        case 'code-slash-outline':
          return (
            <>
              <Polyline points="8.4 7.8 4 12 8.4 16.2" {...stroke} />
              <Polyline points="15.6 7.8 20 12 15.6 16.2" {...stroke} />
              <Line x1={13.4} y1={6.4} x2={10.6} y2={17.6} {...stroke} strokeWidth={1.7} />
            </>
          );
        case 'shield-checkmark-outline':
          return (
            <>
              <Path d="M12 3.6l7.2 2.8v5.2c0 4.5-3.1 7.9-7.2 9.2-4.1-1.3-7.2-4.7-7.2-9.2V6.4L12 3.6z" {...stroke} />
              <Polyline points="8.8 12.2 11 14.4 15.4 9.8" {...stroke} strokeWidth={1.85} />
            </>
          );
        case 'ban-outline':
          // SF Symbol: nosign
          return (
            <>
              <Circle cx={12} cy={12} r={8.6} {...stroke} />
              <Line x1={6} y1={6} x2={18} y2={18} {...stroke} strokeWidth={1.9} />
            </>
          );
        case 'alert-circle':
          return (
            <>
              <Circle cx={12} cy={12} r={9.2} fill={color} />
              <Line x1={12} y1={7.4} x2={12} y2={12.8} stroke="#FFFFFF" strokeWidth={2.05} strokeLinecap="round" />
              <Circle cx={12} cy={16.1} r={1.15} fill="#FFFFFF" />
            </>
          );
        case 'alert-circle-outline':
          return (
            <>
              <Circle cx={12} cy={12} r={8.8} {...stroke} />
              <Line x1={12} y1={7.6} x2={12} y2={12.8} {...stroke} strokeWidth={1.95} />
              <Circle cx={12} cy={16} r={1.05} fill={color} />
            </>
          );
        case 'information-circle-outline':
          return (
            <>
              <Circle cx={12} cy={12} r={8.8} {...stroke} />
              <Circle cx={12} cy={8.1} r={1.05} fill={color} />
              <Line x1={12} y1={11.2} x2={12} y2={16.4} {...stroke} strokeWidth={1.95} />
            </>
          );
        case 'add-circle-outline':
          return (
            <>
              <Circle cx={12} cy={12} r={8.8} {...stroke} />
              <Line x1={12} y1={8.2} x2={12} y2={15.8} {...stroke} strokeWidth={1.9} />
              <Line x1={8.2} y1={12} x2={15.8} y2={12} {...stroke} strokeWidth={1.9} />
            </>
          );
      }
    };

    return (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        {renderGlyph()}
      </Svg>
    );
  }
);
