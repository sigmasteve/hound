import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, View } from 'react-native';
import { DotsSixVerticalIcon } from 'phosphor-react-native';
import { withAlpha } from '../theme/tokens';
import { useTheme } from '../theme/ThemeContext';

// Rows you put in your own order by dragging the grip at their left (0356:
// the Your challenges sheet's games on Today; option C of the mock-up row
// "Your games on Today"). Plain React Native: the dragged row follows your
// finger, the others make room, and on letting go `onReorder` gets the ids
// in their new order. `onDragging` tells the sheet to stop scrolling
// meanwhile, so the drag isn't also a scroll.

export function ReorderRows<T extends { id: string }>({
  items,
  render,
  onReorder,
  onDragging,
}: {
  items: T[];
  render: (item: T, grip: React.ReactNode, dragging: boolean) => React.ReactNode;
  onReorder: (ids: string[]) => void;
  onDragging?: (on: boolean) => void;
}) {
  const { colors } = useTheme();
  const [drag, setDrag] = useState<{ id: string; from: number; to: number; dy: number } | null>(null);
  const rowH = useRef(56);
  const ids = useMemo(() => items.map((i) => i.id), [items]);
  const live = useRef(drag);
  live.current = drag;

  // The order shown: while dragging, the dragged row moved to where it would land.
  const shown = useMemo(() => {
    if (!drag) return items;
    const rest = items.filter((i) => i.id !== drag.id);
    const it = items.find((i) => i.id === drag.id);
    if (!it) return items;
    rest.splice(drag.to, 0, it);
    return rest;
  }, [items, drag]);

  const start = (id: string) => {
    const from = ids.indexOf(id);
    if (from < 0) return;
    setDrag({ id, from, to: from, dy: 0 });
    onDragging?.(true);
  };
  const move = (dy: number) => {
    const d = live.current;
    if (!d) return;
    const to = Math.max(0, Math.min(ids.length - 1, d.from + Math.round(dy / rowH.current)));
    setDrag({ ...d, to, dy });
  };
  const end = () => {
    const d = live.current;
    setDrag(null);
    onDragging?.(false);
    if (!d || d.to === d.from) return;
    const next = ids.filter((x) => x !== d.id);
    next.splice(d.to, 0, d.id);
    onReorder(next);
  };

  return (
    <View>
      {shown.map((item, i) => {
        const dragging = drag?.id === item.id;
        const offset = dragging && drag ? drag.dy - (drag.to - drag.from) * rowH.current : 0;
        return (
          <View
            key={item.id}
            onLayout={i === 0 ? (e) => (rowH.current = Math.max(40, e.nativeEvent.layout.height)) : undefined}
            style={
              dragging
                ? {
                    transform: [{ translateY: offset }],
                    zIndex: 10,
                    elevation: 6,
                    backgroundColor: colors.surface,
                    shadowColor: '#000',
                    shadowOpacity: 0.18,
                    shadowRadius: 10,
                    shadowOffset: { width: 0, height: 4 },
                    borderRadius: 12,
                  }
                : undefined
            }
          >
            {render(item, <Grip id={item.id} onStart={start} onMove={move} onEnd={end} color={withAlpha(colors.text, 0.35)} />, dragging)}
          </View>
        );
      })}
    </View>
  );
}

function Grip({ id, onStart, onMove, onEnd, color }: { id: string; onStart: (id: string) => void; onMove: (dy: number) => void; onEnd: () => void; color: string }) {
  // The latest callbacks, for a responder made once.
  const cb = useRef({ onStart, onMove, onEnd });
  useEffect(() => {
    cb.current = { onStart, onMove, onEnd };
  });
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => cb.current.onStart(id),
        onPanResponderMove: (_, g) => cb.current.onMove(g.dy),
        onPanResponderRelease: () => cb.current.onEnd(),
        onPanResponderTerminate: () => cb.current.onEnd(),
      }),
    [id],
  );
  return (
    <View {...pan.panHandlers} hitSlop={8} style={{ width: 28, height: 40, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel="Drag to reorder">
      <DotsSixVerticalIcon size={18} color={color} weight="bold" />
    </View>
  );
}
