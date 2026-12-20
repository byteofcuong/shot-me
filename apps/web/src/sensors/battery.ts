export interface BatteryStatus {
  /** 0..1 */
  level: number;
  charging: boolean;
}

/** Below this, unplugged, the game saves power (fewer AI frames). */
export const BATTERY_SAVER_LEVEL = 0.2;

export const batterySaver = (b: BatteryStatus | null): boolean =>
  b !== null && !b.charging && b.level <= BATTERY_SAVER_LEVEL;

interface BatteryManagerLike extends EventTarget {
  level: number;
  charging: boolean;
}

/**
 * Battery Status API: Chrome on Android only. Safari (iOS) and Firefox have none, so `onChange` is never called
 * there and the game simply does not know — the adaptive frame rate (visionBudget) still reacts to a hot, slow
 * phone. Returns a stop function.
 */
export function watchBattery(onChange: (b: BatteryStatus) => void): () => void {
  const getBattery = (navigator as unknown as { getBattery?: () => Promise<BatteryManagerLike> }).getBattery;
  if (typeof getBattery !== "function") return () => {};
  let manager: BatteryManagerLike | null = null;
  let stopped = false;
  const emit = () => manager && onChange({ level: manager.level, charging: manager.charging });
  getBattery.call(navigator).then(
    (m) => {
      if (stopped) return;
      manager = m;
      m.addEventListener("levelchange", emit);
      m.addEventListener("chargingchange", emit);
      emit();
    },
    () => {},
  );
  return () => {
    stopped = true;
    manager?.removeEventListener("levelchange", emit);
    manager?.removeEventListener("chargingchange", emit);
  };
}
