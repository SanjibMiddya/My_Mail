import React, {
  createContext,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Modal, StyleSheet, View } from 'react-native';

export interface GlassPortalAPI {
  mount: (id: string, node: React.ReactNode) => void;
  unmount: (id: string) => void;
  subscribe: (fn: () => void) => () => void;
  getNodes: () => Array<{ id: string; node: React.ReactNode }>;
  hostRef: React.RefObject<React.ComponentRef<typeof View> | null>;
}

const GlassPortalContext = createContext<GlassPortalAPI | null>(null);

export const useGlassPortal = (): GlassPortalAPI | null => useContext(GlassPortalContext);

export const GlassPortalProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const hostRef = useRef<React.ComponentRef<typeof View> | null>(null);
  const mapRef = useRef(new Map<string, React.ReactNode>());
  const subsRef = useRef(new Set<() => void>());

  const api = useMemo<GlassPortalAPI>(
    () => ({
      mount(id, node) {
        mapRef.current.set(id, node);
        for (const cb of subsRef.current) cb();
      },
      unmount(id) {
        if (mapRef.current.delete(id)) {
          for (const cb of subsRef.current) cb();
        }
      },
      subscribe(fn) {
        subsRef.current.add(fn);
        return () => {
          subsRef.current.delete(fn);
        };
      },
      getNodes() {
        const out: Array<{ id: string; node: React.ReactNode }> = [];
        mapRef.current.forEach((node, id) => out.push({ id, node }));
        return out;
      },
      hostRef,
    }),
    []
  );

  return <GlassPortalContext.Provider value={api}>{children}</GlassPortalContext.Provider>;
};

export const GlassPortalHost: React.FC = () => {
  const api = useGlassPortal();
  const [, setTick] = useState(0);

  useEffect(() => {
    if (!api) return undefined;
    return api.subscribe(() => setTick((t) => t + 1));
  }, [api]);

  if (!api) return null;
  const nodes = api.getNodes();

  return (
    <View
      ref={api.hostRef}
      collapsable={false}
      pointerEvents="box-none"
      style={styles.host}
    >
      {nodes.map((entry) => (
        <React.Fragment key={entry.id}>{entry.node}</React.Fragment>
      ))}
    </View>
  );
};

/**
 * Renders an overlay inside the nearest `GlassPortalHost` (same Android Window -> 100% live AGSL refraction,
 * zero nested Modal bugs!), or gracefully falls back to a standard `<Modal>` when outside a portal.
 */
export const GlassOverlayPortal: React.FC<{
  visible: boolean;
  onRequestClose: () => void;
  children: React.ReactNode;
}> = ({ visible, onRequestClose, children }) => {
  const portal = useGlassPortal();
  const id = useId();

  useEffect(() => {
    if (!portal) return undefined;
    if (visible) {
      portal.mount(id, <View style={StyleSheet.absoluteFill}>{children}</View>);
    } else {
      portal.unmount(id);
    }
    return undefined;
  }, [children, id, portal, visible]);

  useEffect(() => {
    if (!portal) return undefined;
    return () => portal.unmount(id);
  }, [id, portal]);

  if (portal) {
    return null;
  }

  return (
    <Modal
      transparent
      visible={visible}
      animationType="none"
      statusBarTranslucent
      onRequestClose={onRequestClose}
    >
      {children}
    </Modal>
  );
};

const styles = StyleSheet.create({
  host: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 880,
  },
});

export default GlassPortalProvider;
