import { useEffect } from "react";
import { Image } from "react-native";
import Animated, { cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";

/** Forge işareti. `busy` iken kor gibi parlayıp söner. */
export function Mark({ size = 20, busy }: { size?: number; busy?: boolean }) {
  const still = useReducedMotion();
  const glow = useSharedValue(1);
  useEffect(() => {
    if (busy && !still) glow.value = withRepeat(withTiming(0.35, { duration: 850 }), -1, true);
    return () => {
      cancelAnimation(glow);
      glow.value = 1;
    };
  }, [busy, still, glow]);
  const style = useAnimatedStyle(() => ({ opacity: glow.value }));
  return (
    <Animated.View style={style}>
      <Image source={require("../assets/images/mark.png")} style={{ width: size * 1.04, height: size }} resizeMode="contain" />
    </Animated.View>
  );
}
