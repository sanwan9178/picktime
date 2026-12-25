import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  Easing,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme } from '../context/AppThemeContext';

export interface DropdownOption<T extends string | number = string> {
  value: T;
  label: string;
  subtitle?: string;
  badgeText?: string;
  dotColor?: string;
}

interface AnchorRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

type MeasurableNode = React.ComponentRef<typeof View> & {
  measureInWindow?: (
    cb: (x: number, y: number, width: number, height: number) => void
  ) => void;
  getBoundingClientRect?: () => {
    left: number;
    top: number;
    width: number;
    height: number;
  };
};

function measureNode(
  node: MeasurableNode | null,
  cb: (rect: AnchorRect) => void
) {
  if (node && typeof node.measureInWindow === 'function') {
    node.measureInWindow((x: number, y: number, width: number, height: number) => {
      cb({ x, y, width, height });
    });
    return;
  }
  if (node && typeof node.getBoundingClientRect === 'function') {
    const r = node.getBoundingClientRect();
    cb({ x: r.left, y: r.top, width: r.width, height: r.height });
    return;
  }
  const win = Dimensions.get('window');
  cb({ x: 20, y: 140, width: win.width - 40, height: 44 });
}

function useAnchoredAnimation() {
  const [mounted, setMounted] = useState(false);
  const [anchor, setAnchor] = useState<AnchorRect | null>(null);
  const anim = useRef(new Animated.Value(0)).current;
  const triggerRef = useRef<React.ComponentRef<typeof View>>(null);

  const openMenu = () => {
    measureNode(triggerRef.current as MeasurableNode | null, (rect) => {
      setAnchor(rect);
      setMounted(true);
    });
  };

  useEffect(() => {
    if (mounted) {
      anim.setValue(0);
      Animated.timing(anim, {
        toValue: 1,
        duration: 190,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: Platform.OS !== 'web',
      }).start();
    }
  }, [mounted, anim]);

  const closeMenu = (afterClose?: () => void) => {
    Animated.timing(anim, {
      toValue: 0,
      duration: 130,
      easing: Easing.in(Easing.quad),
      useNativeDriver: Platform.OS !== 'web',
    }).start(() => {
      setMounted(false);
      afterClose?.();
    });
  };

  return { mounted, anchor, anim, triggerRef, openMenu, closeMenu };
}

function computePopoverStyle(anchor: AnchorRect | null) {
  const win = Dimensions.get('window');
  if (!anchor) {
    return {
      left: 16,
      top: 120,
      width: win.width - 32,
      maxHeight: 280,
      openUpward: false,
    };
  }

  const gap = 4;
  const margin = 12;
  const spaceBelow = win.height - (anchor.y + anchor.height) - margin;
  const spaceAbove = anchor.y - margin;
  const openUpward = spaceBelow < 190 && spaceAbove > spaceBelow;
  const maxHeight = Math.min(
    300,
    Math.max(150, openUpward ? spaceAbove - gap : spaceBelow - gap)
  );

  const clampedWidth = Math.min(anchor.width, win.width - 24);
  const clampedLeft = Math.max(
    12,
    Math.min(anchor.x, win.width - clampedWidth - 12)
  );

  return {
    left: clampedLeft,
    width: clampedWidth,
    maxHeight,
    openUpward,
    top: openUpward ? undefined : anchor.y + anchor.height + gap,
    bottom: openUpward ? win.height - anchor.y + gap : undefined,
  };
}

interface SelectDropdownProps<T extends string | number = string> {
  label?: string;
  placeholder?: string;
  value: T;
  options: DropdownOption<T>[];
  onSelect: (value: T) => void;
  modalTitle?: string;
  rightAction?: React.ReactNode;
}

/**
 * 原位锚定下拉选择器：在原按钮正下方（底部空间不足时在正上方）平滑展开，
 * 浮于主页面上一层，不推挤下方内容，也不脱离原选项位置居中上浮。
 */
export function SelectDropdown<T extends string | number = string>({
  label,
  placeholder = '请选择',
  value,
  options,
  onSelect,
  rightAction,
}: SelectDropdownProps<T>) {
  const { colors, fs } = useAppTheme();
  const { mounted, anchor, anim, triggerRef, openMenu, closeMenu } =
    useAnchoredAnimation();

  const selectedOpt = options.find((o) => o.value === value);
  const pos = computePopoverStyle(anchor);

  const translateY = anim.interpolate({
    inputRange: [0, 1],
    outputRange: [pos.openUpward ? 8 : -8, 0],
  });
  const scaleY = anim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.92, 1],
  });

  return (
    <View style={styles.wrapper}>
      {(label || rightAction) && (
        <View style={styles.labelRow}>
          {!!label && (
            <Text
              style={[
                styles.label,
                { color: colors.textSecondary, fontSize: fs(12.5) },
              ]}
            >
              {label}
            </Text>
          )}
          {rightAction}
        </View>
      )}

      <View ref={triggerRef} collapsable={false}>
        <TouchableOpacity
          style={[
            styles.trigger,
            {
              backgroundColor: mounted
                ? colors.primarySoft
                : colors.surfaceMuted,
              borderColor: mounted ? colors.primary : colors.border,
            },
          ]}
          onPress={() => (mounted ? closeMenu() : openMenu())}
          activeOpacity={0.8}
        >
          <View style={styles.triggerLeft}>
            {!!selectedOpt?.dotColor && (
              <View
                style={[styles.dot, { backgroundColor: selectedOpt.dotColor }]}
              />
            )}
            <Text
              style={[
                styles.triggerText,
                {
                  color: selectedOpt ? colors.textPrimary : colors.textMuted,
                  fontSize: fs(14),
                },
              ]}
              numberOfLines={1}
            >
              {selectedOpt ? selectedOpt.label : placeholder}
            </Text>
          </View>
          <Ionicons
            name={mounted ? 'chevron-up' : 'chevron-down'}
            size={17}
            color={mounted ? colors.primary : colors.textSecondary}
          />
        </TouchableOpacity>
      </View>

      <Modal
        visible={mounted}
        transparent
        animationType="none"
        onRequestClose={() => closeMenu()}
      >
        <Pressable style={styles.transparentBackdrop} onPress={() => closeMenu()}>
          <Animated.View
            style={[
              styles.popover,
              {
                left: pos.left,
                width: pos.width,
                top: pos.top,
                bottom: pos.bottom,
                maxHeight: pos.maxHeight,
                backgroundColor: colors.surface,
                borderColor: colors.primary,
                opacity: anim,
                transform: [{ translateY }, { scaleY }],
              },
            ]}
          >
            <Pressable onPress={(e) => e.stopPropagation()}>
              <ScrollView
                style={{ maxHeight: pos.maxHeight - 2 }}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
              >
                {options.map((opt, idx) => {
                  const isSelected = opt.value === value;
                  return (
                    <TouchableOpacity
                      key={String(opt.value)}
                      style={[
                        styles.optionRow,
                        idx < options.length - 1 && {
                          borderBottomWidth: 1,
                          borderBottomColor: colors.border,
                        },
                        isSelected && { backgroundColor: colors.primarySoft },
                      ]}
                      onPress={() => {
                        closeMenu(() => onSelect(opt.value));
                      }}
                      activeOpacity={0.75}
                    >
                      <View style={styles.optionLeft}>
                        {!!opt.dotColor && (
                          <View
                            style={[
                              styles.dot,
                              { backgroundColor: opt.dotColor },
                            ]}
                          />
                        )}
                        <View style={{ flex: 1 }}>
                          <View style={styles.optionTitleRow}>
                            <Text
                              style={{
                                fontSize: fs(13.5),
                                fontWeight: isSelected ? '700' : '600',
                                color: isSelected
                                  ? colors.primaryDark
                                  : colors.textPrimary,
                              }}
                              numberOfLines={1}
                            >
                              {opt.label}
                            </Text>
                            {!!opt.badgeText && (
                              <View
                                style={[
                                  styles.badge,
                                  { backgroundColor: colors.successSoft },
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.badgeText,
                                    {
                                      color: colors.successText,
                                      fontSize: fs(10),
                                    },
                                  ]}
                                >
                                  {opt.badgeText}
                                </Text>
                              </View>
                            )}
                          </View>
                          {!!opt.subtitle && (
                            <Text
                              style={{
                                fontSize: fs(11),
                                color: colors.textMuted,
                                marginTop: 2,
                              }}
                              numberOfLines={1}
                            >
                              {opt.subtitle}
                            </Text>
                          )}
                        </View>
                      </View>
                      {isSelected && (
                        <Ionicons
                          name="checkmark"
                          size={17}
                          color={colors.primary}
                        />
                      )}
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </Pressable>
          </Animated.View>
        </Pressable>
      </Modal>
    </View>
  );
}

interface MultiSelectDropdownProps<T extends string | number = number> {
  label?: string;
  summaryText: string;
  options: Array<{ value: T; label: string; group?: string }>;
  selectedValues: T[];
  onToggle: (value: T) => void;
  modalTitle?: string;
  footerContent?: React.ReactNode;
}

/**
 * 原位锚定多选下拉器：从原按钮边缘平滑展开，不挤压下方内容。
 */
export function MultiSelectDropdown<T extends string | number = number>({
  label,
  summaryText,
  options,
  selectedValues,
  onToggle,
  footerContent,
}: MultiSelectDropdownProps<T>) {
  const { colors, fs } = useAppTheme();
  const { mounted, anchor, anim, triggerRef, openMenu, closeMenu } =
    useAnchoredAnimation();

  const pos = computePopoverStyle(anchor);
  const translateY = anim.interpolate({
    inputRange: [0, 1],
    outputRange: [pos.openUpward ? 8 : -8, 0],
  });
  const scaleY = anim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.92, 1],
  });

  return (
    <View style={styles.wrapper}>
      {!!label && (
        <Text
          style={[
            styles.label,
            { color: colors.textSecondary, fontSize: fs(12.5) },
          ]}
        >
          {label}
        </Text>
      )}
      <View ref={triggerRef} collapsable={false}>
        <TouchableOpacity
          style={[
            styles.trigger,
            {
              backgroundColor: mounted
                ? colors.primarySoft
                : colors.surfaceMuted,
              borderColor: mounted ? colors.primary : colors.border,
            },
          ]}
          onPress={() => (mounted ? closeMenu() : openMenu())}
          activeOpacity={0.8}
        >
          <Text
            style={[
              styles.triggerText,
              { color: colors.textPrimary, fontSize: fs(13.5), flex: 1 },
            ]}
            numberOfLines={1}
          >
            {summaryText}
          </Text>
          <Ionicons
            name={mounted ? 'chevron-up' : 'chevron-down'}
            size={17}
            color={mounted ? colors.primary : colors.textSecondary}
          />
        </TouchableOpacity>
      </View>

      <Modal
        visible={mounted}
        transparent
        animationType="none"
        onRequestClose={() => closeMenu()}
      >
        <Pressable style={styles.transparentBackdrop} onPress={() => closeMenu()}>
          <Animated.View
            style={[
              styles.popover,
              {
                left: pos.left,
                width: pos.width,
                top: pos.top,
                bottom: pos.bottom,
                maxHeight: pos.maxHeight,
                backgroundColor: colors.surface,
                borderColor: colors.primary,
                opacity: anim,
                transform: [{ translateY }, { scaleY }],
              },
            ]}
          >
            <Pressable onPress={(e) => e.stopPropagation()}>
              <ScrollView
                style={{ maxHeight: pos.maxHeight - 2 }}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
              >
                {options.map((opt, idx) => {
                  const isSelected = selectedValues.includes(opt.value);
                  return (
                    <TouchableOpacity
                      key={String(opt.value)}
                      style={[
                        styles.optionRow,
                        idx < options.length - 1 && {
                          borderBottomWidth: 1,
                          borderBottomColor: colors.border,
                        },
                        isSelected && { backgroundColor: colors.primarySoft },
                      ]}
                      onPress={() => onToggle(opt.value)}
                      activeOpacity={0.75}
                    >
                      <View style={styles.optionLeft}>
                        <Ionicons
                          name={isSelected ? 'checkbox' : 'square-outline'}
                          size={18}
                          color={isSelected ? colors.primary : colors.textMuted}
                        />
                        <Text
                          style={{
                            fontSize: fs(13.5),
                            fontWeight: isSelected ? '700' : '500',
                            color: isSelected
                              ? colors.primaryDark
                              : colors.textPrimary,
                          }}
                        >
                          {opt.label}
                        </Text>
                      </View>
                      {!!opt.group && (
                        <Text
                          style={{
                            fontSize: fs(11),
                            color: colors.textMuted,
                            fontWeight: '600',
                          }}
                        >
                          {opt.group}
                        </Text>
                      )}
                    </TouchableOpacity>
                  );
                })}
                {!!footerContent && (
                  <View
                    style={[
                      styles.modalFooter,
                      { borderTopWidth: 1, borderTopColor: colors.border },
                    ]}
                  >
                    {footerContent}
                  </View>
                )}
              </ScrollView>
            </Pressable>
          </Animated.View>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    gap: 7,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  label: {
    fontWeight: '700',
  },
  trigger: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1.2,
    borderRadius: 11,
    paddingHorizontal: 13,
    paddingVertical: 11,
    gap: 8,
  },
  triggerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  triggerText: {
    fontWeight: '600',
    flex: 1,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  transparentBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.06)',
  },
  popover: {
    position: 'absolute',
    borderRadius: 13,
    borderWidth: 1.2,
    overflow: 'hidden',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.14,
    shadowRadius: 18,
    elevation: 14,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 11,
    gap: 10,
  },
  optionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    flex: 1,
  },
  optionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  badge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 99,
  },
  badgeText: {
    fontWeight: '700',
  },
  modalFooter: {
    padding: 12,
  },
});
