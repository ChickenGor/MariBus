import { useEffect, useRef } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';

const LIME = '#C8FF24';

function Glow({ color, id }: { color: string; id: string }) {
  return <Svg width="100%" height="100%" viewBox="0 0 100 100" accessible={false}>
    <Defs><RadialGradient id={id} cx="50%" cy="50%" rx="50%" ry="50%">
      <Stop offset="0" stopColor={color} stopOpacity=".62" />
      <Stop offset=".3" stopColor={color} stopOpacity=".38" />
      <Stop offset=".65" stopColor={color} stopOpacity=".12" />
      <Stop offset="1" stopColor={color} stopOpacity="0" />
    </RadialGradient></Defs>
    <Circle cx="50" cy="50" r="50" fill={`url(#${id})`} />
  </Svg>;
}

export function AnimatedSplash({ onReady, onFinish }: { onReady: () => void; onFinish: () => void }) {
  const { width, height } = useWindowDimensions();
  const drift = useRef(new Animated.Value(0)).current;
  const wordmark = useRef(new Animated.Value(0)).current;
  const opacity = useRef(new Animated.Value(1)).current;
  const finish = useRef(onFinish); finish.current = onFinish;
  const completed = useRef(false);
  const size = Math.max(width * 1.85, height * .95);

  useEffect(() => {
    let disposed = false;
    let animation: Animated.CompositeAnimation | undefined;
    const complete = () => {
      if (!disposed && !completed.current) { completed.current = true; finish.current(); }
    };
    const play = (reduceMotion: boolean) => {
      if (disposed) return;
      wordmark.setValue(reduceMotion ? 1 : 0);
      animation = reduceMotion
        ? Animated.sequence([Animated.delay(350), Animated.timing(opacity, { toValue: 0, duration: 150, useNativeDriver: true })])
        : Animated.parallel([
          Animated.timing(drift, { toValue: 1, duration: 2250, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
          Animated.sequence([Animated.delay(120), Animated.timing(wordmark, { toValue: 1, duration: 650, easing: Easing.out(Easing.cubic), useNativeDriver: true })]),
          Animated.sequence([Animated.delay(1900), Animated.timing(opacity, { toValue: 0, duration: 350, useNativeDriver: true })]),
        ]);
      animation.start(({ finished }) => { if (finished) complete(); });
    };
    void AccessibilityInfo.isReduceMotionEnabled().then(play, () => play(false));
    // A startup flourish must never block entering the app if animation is interrupted.
    const fallback = setTimeout(complete, 3000);
    return () => { disposed = true; animation?.stop(); clearTimeout(fallback); };
  }, [drift, opacity, wordmark]);

  return <Animated.View onLayout={onReady} style={[styles.screen, { opacity }]} accessibilityViewIsModal accessibilityLabel="Maribus is starting">
    <View style={styles.background} accessible={false} importantForAccessibility="no-hide-descendants">
      <Animated.View style={[styles.glow, { width: size, height: size, top: -size * .32, right: -size * .5, opacity: .85,
        transform: [{ translateX: drift.interpolate({ inputRange: [0, 1], outputRange: [30, -65] }) }, { translateY: drift.interpolate({ inputRange: [0, 1], outputRange: [-25, 60] }) }] }]}>
        <Glow id="grey" color="#A6AAA5" />
      </Animated.View>
      <Animated.View style={[styles.glow, { width: size * 1.2, height: size * 1.2, bottom: -size * .57, left: -size * .5,
        opacity: drift.interpolate({ inputRange: [0, .5, 1], outputRange: [.7, .95, .75] }),
        transform: [{ translateX: drift.interpolate({ inputRange: [0, 1], outputRange: [-35, 60] }) }, { translateY: drift.interpolate({ inputRange: [0, 1], outputRange: [35, -45] }) }] }]}>
        <Glow id="lime" color={LIME} />
      </Animated.View>
      <Animated.View style={[styles.glow, { width: size * .8, height: size * .8, top: height * .26, left: -size * .55, opacity: .32,
        transform: [{ translateY: drift.interpolate({ inputRange: [0, 1], outputRange: [-25, 45] }) }] }]}>
        <Glow id="smoke" color="#707570" />
      </Animated.View>
    </View>
    <Animated.View style={[styles.brand, { opacity: wordmark, transform: [{ scale: wordmark.interpolate({ inputRange: [0, 1], outputRange: [.96, 1] }) }] }]}>
      <Text style={[styles.wordmark, { fontSize: Math.min(60, width * .15) }]} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.5}>Maribus</Text>
    </Animated.View>
  </Animated.View>;
}

const styles = StyleSheet.create({
  screen: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, zIndex: 100, backgroundColor: '#080A08', justifyContent: 'center', alignItems: 'center', overflow: 'hidden' },
  background: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }, glow: { position: 'absolute' },
  brand: { width: '100%', paddingHorizontal: 28, alignItems: 'center' },
  wordmark: { color: LIME, fontWeight: '800', letterSpacing: -2.4, textAlign: 'center', lineHeight: 80 },
});
