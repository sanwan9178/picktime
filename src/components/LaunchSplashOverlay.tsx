import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Image,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useAppTheme } from '../context/AppThemeContext';

const SPLASH_ICON = require('../../assets/splash-icon.png');

interface LaunchSplashOverlayProps {
  ready: boolean;
}

/**
 * 极简呼吸开屏动画：居中图标微幅弹性定格 + 「拾刻」字标轻缓淡入，约 0.7 秒极速切入首页
 */
export function LaunchSplashOverlay({ ready }: LaunchSplashOverlayProps) {
  const { colors, isDark } = useAppTheme();
  const [visible, setVisible] = useState(true);
  const startedRef = useRef(false);

  const containerOpacity = useRef(new Animated.Value(1)).current;
  const iconScale = useRef(new Animated.Value(0.9)).current;
  const iconOpacity = useRef(new Animated.Value(0)).current;
  const titleOpacity = useRef(new Animated.Value(0)).current;
  const titleTranslateY = useRef(new Animated.Value(6)).current;

  useEffect(() => {
    if (!ready || startedRef.current) return;
    startedRef.current = true;
    const useNative = Platform.OS !== 'web';

    Animated.sequence([
      Animated.parallel([
        Animated.timing(iconOpacity, {
          toValue: 1,
          duration: 240,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: useNative,
        }),
        Animated.spring(iconScale, {
          toValue: 1,
          friction: 7,
          tension: 90,
          useNativeDriver: useNative,
        }),
        Animated.timing(titleOpacity, {
          toValue: 1,
          duration: 240,
          delay: 60,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: useNative,
        }),
        Animated.timing(titleTranslateY, {
          toValue: 0,
          duration: 240,
          delay: 60,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: useNative,
        }),
      ]),
      Animated.delay(220),
      Animated.timing(containerOpacity, {
        toValue: 0,
        duration: 220,
        easing: Easing.inOut(Easing.quad),
        useNativeDriver: useNative,
      }),
    ]).start(({ finished }) => {
      if (finished) {
        setVisible(false);
      }
    });
  }, [
    ready,
    containerOpacity,
    iconScale,
    iconOpacity,
    titleOpacity,
    titleTranslateY,
  ]);

  if (!visible) return null;

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.overlay,
        {
          backgroundColor: isDark ? colors.bg : '#F8FAFC',
          opacity: containerOpacity,
        },
      ]}
    >
      <View style={styles.center}>
        <Animated.View
          style={[
            styles.iconShadow,
            {
              opacity: iconOpacity,
              transform: [{ scale: iconScale }],
            },
          ]}
        >
          <Image source={SPLASH_ICON} style={styles.icon} resizeMode="contain" />
        </Animated.View>

        <Animated.View
          style={{
            opacity: titleOpacity,
            transform: [{ translateY: titleTranslateY }],
            alignItems: 'center',
          }}
        >
          <Text style={[styles.brand, { color: colors.textPrimary }]}>
            拾刻
          </Text>
        </Animated.View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  center: {
    alignItems: 'center',
    gap: 16,
  },
  iconShadow: {
    width: 92,
    height: 92,
    borderRadius: 22,
    shadowColor: '#1E293B',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.12,
    shadowRadius: 20,
    elevation: 10,
  },
  icon: {
    width: 92,
    height: 92,
    borderRadius: 22,
  },
  brand: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: 3,
  },
});
