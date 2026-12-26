import React from 'react';
import Svg, { Circle, Line, Path, Polyline, Rect } from 'react-native-svg';

export type SfMailIconName =
  | 'chevron-back'
  | 'chevron-forward'
  | 'chevron-up'
  | 'chevron-down'
  | 'ellipsis'
  | 'filter'
  | 'compose'
  | 'search'
  | 'mic'
  | 'trash'
  | 'folder'
  | 'reply'
  | 'forward'
  | 'archive'
  | 'tray'
  | 'tray-stack'
  | 'paperplane'
  | 'doc'
  | 'junk'
  | 'flag'
  | 'flag-fill'
  | 'star'
  | 'clock'
  | 'paperclip'
  | 'at'
  | 'unread';

interface Props {
  name: SfMailIconName;
  size?: number;
  color: string;
  strokeWidth?: number;
}

export const SfMailIcon: React.FC<Props> = React.memo(
  ({ name, size = 20, color, strokeWidth = 1.75 }) => {
    const common = {
      stroke: color,
      strokeWidth,
      strokeLinecap: 'round' as const,
      strokeLinejoin: 'round' as const,
      fill: 'none',
    };

    return (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        {name === 'chevron-back' && (
          <Polyline points="15 5 8 12 15 19" {...common} strokeWidth={2.05} />
        )}
        {name === 'chevron-forward' && (
          <Polyline points="9 5 16 12 9 19" {...common} strokeWidth={1.9} />
        )}
        {name === 'chevron-up' && (
          <Polyline points="5 15 12 8 19 15" {...common} strokeWidth={2.0} />
        )}
        {name === 'chevron-down' && (
          <Polyline points="5 9 12 16 19 9" {...common} strokeWidth={2.0} />
        )}
        {name === 'ellipsis' && (
          <>
            <Circle cx={5.5} cy={12} r={1.6} fill={color} />
            <Circle cx={12} cy={12} r={1.6} fill={color} />
            <Circle cx={18.5} cy={12} r={1.6} fill={color} />
          </>
        )}
        {/* Exact SF Symbol `line.3.horizontal.decrease` (NOT a funnel!) */}
        {name === 'filter' && (
          <>
            <Line x1={4} y1={7} x2={20} y2={7} {...common} strokeWidth={1.9} />
            <Line x1={7} y1={12} x2={17} y2={12} {...common} strokeWidth={1.9} />
            <Line x1={10} y1={17} x2={14} y2={17} {...common} strokeWidth={1.9} />
          </>
        )}
        {/* Exact SF Symbol `square.and.pencil` */}
        {name === 'compose' && (
          <>
            <Path
              d="M11 4.5H6.8C5.25 4.5 4.5 5.25 4.5 6.8v10.4c0 1.55.75 2.3 2.3 2.3h10.4c1.55 0 2.3-.75 2.3-2.3V13"
              {...common}
            />
            <Path
              d="M18.6 3.7a1.75 1.75 0 0 1 2.48 2.48L12.6 14.65l-3.4.95.95-3.4L18.6 3.7z"
              {...common}
            />
          </>
        )}
        {name === 'search' && (
          <>
            <Circle cx={10.8} cy={10.8} r={6.3} {...common} strokeWidth={1.9} />
            <Line x1={15.6} y1={15.6} x2={20} y2={20} {...common} strokeWidth={2.0} />
          </>
        )}
        {name === 'mic' && (
          <>
            <Rect x={9} y={3.5} width={6} height={10.5} rx={3} {...common} />
            <Path d="M6 11.5a6 6 0 0 0 12 0" {...common} />
            <Line x1={12} y1={17.5} x2={12} y2={20.5} {...common} />
            <Line x1={9.2} y1={20.5} x2={14.8} y2={20.5} {...common} />
          </>
        )}
        {name === 'trash' && (
          <>
            <Line x1={4.5} y1={6.5} x2={19.5} y2={6.5} {...common} />
            <Path d="M9 6.5V4.8c0-.7.55-1.3 1.25-1.3h3.5c.7 0 1.25.6 1.25 1.3v1.7" {...common} />
            <Path d="M6.5 6.5l.9 12.2c.08 1 .85 1.8 1.85 1.8h5.5c1 0 1.77-.8 1.85-1.8l.9-12.2" {...common} />
            <Line x1={10} y1={10.5} x2={10.3} y2={17} {...common} strokeWidth={1.55} />
            <Line x1={14} y1={10.5} x2={13.7} y2={17} {...common} strokeWidth={1.55} />
          </>
        )}
        {name === 'folder' && (
          <Path
            d="M3.5 7.2c0-1.15.9-2.05 2.05-2.05h3.9c.65 0 1.25.32 1.62.85l.93 1.35h6.45c1.15 0 2.05.9 2.05 2.05v7.55c0 1.15-.9 2.05-2.05 2.05H5.55c-1.15 0-2.05-.9-2.05-2.05V7.2z"
            {...common}
          />
        )}
        {name === 'reply' && (
          <Path
            d="M9.5 7L4 12l5.5 5v-3.2c4.4 0 7.6 1.35 10 4.4-.7-4.9-3.6-8.7-10-9.3V7z"
            {...common}
          />
        )}
        {name === 'archive' && (
          <>
            <Rect x={3.5} y={4.5} width={17} height={4} rx={1.2} {...common} />
            <Path d="M5 8.5v9.2c0 1 .8 1.8 1.8 1.8h10.4c1 0 1.8-.8 1.8-1.8V8.5" {...common} />
            <Line x1={9.5} y1={12.8} x2={14.5} y2={12.8} {...common} />
          </>
        )}
        {name === 'tray' && (
          <>
            <Path
              d="M4.2 13.5l1.6-7.2c.2-.85.95-1.45 1.82-1.45h8.76c.87 0 1.62.6 1.82 1.45l1.6 7.2"
              {...common}
            />
            <Path
              d="M4.2 13.5h4.3c.45 1.55 1.85 2.65 3.5 2.65s3.05-1.1 3.5-2.65h4.3v4.2c0 1.1-.9 2-2 2H6.2c-1.1 0-2-.9-2-2v-4.2z"
              {...common}
            />
          </>
        )}
        {name === 'tray-stack' && (
          <>
            <Path d="M5.5 7.5l1.1-3.3c.2-.65.8-1.1 1.5-1.1h7.8c.7 0 1.3.45 1.5 1.1l1.1 3.3" {...common} />
            <Path d="M4.2 12.2h4.4c.45 1.4 1.8 2.4 3.4 2.4s2.95-1 3.4-2.4h4.4" {...common} />
            <Rect x={4.2} y={7.5} width={15.6} height={12} rx={2.2} {...common} />
          </>
        )}
        {name === 'paperplane' && (
          <Path d="M20.2 3.8L3.6 10.6l6.4 2.8 2.8 6.4 7.4-16zM10 13.4l10.2-9.6" {...common} />
        )}
        {name === 'doc' && (
          <>
            <Path d="M6.5 3.8h7.2l3.8 3.8v11.6c0 1-.8 1.8-1.8 1.8H6.5c-1 0-1.8-.8-1.8-1.8V5.6c0-1 .8-1.8 1.8-1.8z" {...common} />
            <Line x1={8.5} y1={11.2} x2={14.5} y2={11.2} {...common} strokeWidth={1.5} />
            <Line x1={8.5} y1={14.8} x2={14.5} y2={14.8} {...common} strokeWidth={1.5} />
          </>
        )}
        {name === 'junk' && (
          <>
            <Path d="M4.5 6.5h15l-1.1 12c-.1 1-.9 1.8-1.9 1.8H7.5c-1 0-1.8-.8-1.9-1.8l-1.1-12z" {...common} />
            <Line x1={9.2} y1={10.5} x2={14.8} y2={16.1} {...common} />
            <Line x1={14.8} y1={10.5} x2={9.2} y2={16.1} {...common} />
          </>
        )}
        {name === 'flag' && (
          <>
            <Line x1={5.5} y1={4} x2={5.5} y2={20} {...common} />
            <Path d="M5.5 5h11.5l-2.4 4.2 2.4 4.2H5.5" {...common} />
          </>
        )}
        {name === 'flag-fill' && (
          <>
            <Line x1={5.5} y1={4} x2={5.5} y2={20} {...common} />
            <Path d="M5.5 5h11.5l-2.4 4.2 2.4 4.2H5.5z" fill={color} stroke={color} strokeWidth={1.4} strokeLinejoin="round" />
          </>
        )}
        {name === 'star' && (
          <Path
            d="M12 3.8l2.55 5.15 5.7.83-4.12 4.02.97 5.68L12 16.8l-5.1 2.68.97-5.68-4.12-4.02 5.7-.83L12 3.8z"
            {...common}
          />
        )}
        {name === 'clock' && (
          <>
            <Circle cx={12} cy={12} r={8.2} {...common} />
            <Polyline points="12 7.5 12 12 15.2 13.8" {...common} />
          </>
        )}
        {name === 'paperclip' && (
          <Path
            d="M18.5 11.4l-7.6 7.6a4.2 4.2 0 0 1-5.95-5.95l8.3-8.3a2.8 2.8 0 0 1 3.96 3.96l-8.1 8.1a1.4 1.4 0 0 1-1.98-1.98l7.3-7.3"
            {...common}
          />
        )}
        {name === 'at' && (
          <>
            <Circle cx={12} cy={12} r={3.6} {...common} />
            <Path d="M15.6 12v1.2a2.4 2.4 0 0 0 4.8 0V12a8.4 8.4 0 1 0-3.2 6.6" {...common} />
          </>
        )}
        {name === 'forward' && (
          <>
            <Polyline points="15 7 20 12 15 17" {...common} />
            <Path d="M4 18v-2a4 4 0 0 1 4-4h12" {...common} />
          </>
        )}
        {name === 'unread' && (
          <>
            <Circle cx={12} cy={12} r={8.2} {...common} />
            <Circle cx={12} cy={12} r={3.2} fill={color} />
          </>
        )}
      </Svg>
    );
  }
);
