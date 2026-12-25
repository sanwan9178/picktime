import React, { useEffect, useRef } from 'react';
import {
  Animated,
  PanResponder,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme } from '../context/AppThemeContext';

const ACTION_BTN_WIDTH = 68;
const TOTAL_ACTION_WIDTH = ACTION_BTN_WIDTH * 2;
const OPEN_THRESHOLD = 46;

interface SwipeableTaskRowProps {
  id: string;
  isDone: boolean;
  disabled?: boolean;
  isOpen: boolean;
  onOpen: (id: string) => void;
  onClose: () => void;
  onPressRow: () => void;
  onToggleComplete: () => void;
  onDelete: () => void;
  rowBgColor: string;
  children: React.ReactNode;
}

export function SwipeableTaskRow({
  id,
  isDone,
  disabled = false,
  isOpen,
  onOpen,
  onClose,
  onPressRow,
  onToggleComplete,
  onDelete,
  rowBgColor,
  children,
}: SwipeableTaskRowProps) {
  const { colors, fs } = useAppTheme();
  const translateX = useRef(new Animated.Value(0)).current;
  const currentOffset = useRef(0);
  const didSwipeRef = useRef(false);

  const isOpenRef = useRef(isOpen);
  isOpenRef.current = isOpen;
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;
  const onOpenRef = useRef(onOpen);
  onOpenRef.current = onOpen;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const animateTo = (target: number) => {
    currentOffset.current = target;
    Animated.spring(translateX, {
      toValue: target,
      useNativeDriver: false,
      bounciness: 3,
      speed: 22,
    }).start();
  };

  useEffect(() => {
    if (disabled && currentOffset.current !== 0) {
      animateTo(0);
      return;
    }
    const target = isOpen ? -TOTAL_ACTION_WIDTH : 0;
    if (currentOffset.current !== target) {
      animateTo(target);
    }
  }, [isOpen, disabled]);

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_evt, gesture) => {
        if (disabledRef.current) return false;
        const absDx = Math.abs(gesture.dx);
        const absDy = Math.abs(gesture.dy);
        // 明确偏向水平滑动时才接管，避免干扰上下滚动
        return absDx > 10 && absDx > absDy * 1.4;
      },
      onPanResponderGrant: () => {
        didSwipeRef.current = true;
        translateX.stopAnimation((val) => {
          currentOffset.current = val;
        });
      },
      onPanResponderMove: (_evt, gesture) => {
        const start = isOpenRef.current ? -TOTAL_ACTION_WIDTH : 0;
        let next = start + gesture.dx;
        if (next > 0) {
          // 右滑轻阻尼
          next = next * 0.15;
        } else if (next < -TOTAL_ACTION_WIDTH) {
          // 超过操作区宽度后加阻尼
          next = -TOTAL_ACTION_WIDTH + (next + TOTAL_ACTION_WIDTH) * 0.25;
        }
        translateX.setValue(next);
      },
      onPanResponderRelease: (_evt, gesture) => {
        const start = isOpenRef.current ? -TOTAL_ACTION_WIDTH : 0;
        const projected = start + gesture.dx;
        const shouldOpen =
          gesture.vx < -0.35 || projected < -OPEN_THRESHOLD;
        if (shouldOpen && !(isOpenRef.current && gesture.vx > 0.25)) {
          animateTo(-TOTAL_ACTION_WIDTH);
          onOpenRef.current(id);
        } else {
          animateTo(0);
          if (isOpenRef.current) {
            onCloseRef.current();
          }
        }
        setTimeout(() => {
          didSwipeRef.current = false;
        }, 80);
      },
      onPanResponderTerminate: () => {
        const target = isOpenRef.current ? -TOTAL_ACTION_WIDTH : 0;
        animateTo(target);
        setTimeout(() => {
          didSwipeRef.current = false;
        }, 80);
      },
    })
  ).current;

  const handleRowPress = () => {
    if (didSwipeRef.current) return;
    if (isOpen) {
      onClose();
      return;
    }
    onPressRow();
  };

  return (
    <View style={styles.container}>
      {/* 底层右侧操作区：完成/恢复 + 删除 */}
      {!disabled && (
        <View style={styles.actionsWrap}>
          <TouchableOpacity
            style={[
              styles.actionBtn,
              {
                backgroundColor: isDone ? colors.textSecondary : colors.success,
              },
            ]}
            activeOpacity={0.85}
            onPress={() => {
              onClose();
              onToggleComplete();
            }}
          >
            <Ionicons
              name={isDone ? 'refresh-outline' : 'checkmark-outline'}
              size={18}
              color="#FFFFFF"
            />
            <Text style={[styles.actionText, { fontSize: fs(11.5) }]}>
              {isDone ? '恢复' : '完成'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.actionBtn, { backgroundColor: colors.danger }]}
            activeOpacity={0.85}
            onPress={() => {
              onClose();
              onDelete();
            }}
          >
            <Ionicons name="trash-outline" size={17} color="#FFFFFF" />
            <Text style={[styles.actionText, { fontSize: fs(11.5) }]}>
              删除
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {/* 上层可滑动行 */}
      <Animated.View
        style={[
          styles.frontRow,
          {
            backgroundColor: rowBgColor,
            transform: [{ translateX }],
          },
        ]}
        {...panResponder.panHandlers}
      >
        <TouchableOpacity activeOpacity={0.72} onPress={handleRowPress}>
          {children}
        </TouchableOpacity>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'relative',
    overflow: 'hidden',
  },
  actionsWrap: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 0,
    width: TOTAL_ACTION_WIDTH,
    flexDirection: 'row',
  },
  actionBtn: {
    width: ACTION_BTN_WIDTH,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  actionText: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  frontRow: {
    width: '100%',
  },
});
