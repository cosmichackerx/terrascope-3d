export interface TickerToken {
  key: string;
  kind: 'digit' | 'static';
  char: string;
  digit: number;
}

/**
 * Splits a formatted telemetry readout (e.g. "+1,240", "-355", "98°C", "1.4")
 * into per-column tokens anchored right-to-left so multi-digit transitions
 * animate smoothly via vertical CSS transform digit strips without column jitter.
 */
export function tokenizeTickerValue(formatted: string): TickerToken[] {
  const chars = Array.from(formatted);
  const len = chars.length;
  return chars.map((ch, idx) => {
    const rightAnchoredIndex = len - 1 - idx;
    if (ch >= '0' && ch <= '9') {
      return {
        key: `d-pos-${rightAnchoredIndex}`,
        kind: 'digit',
        char: ch,
        digit: Number(ch),
      };
    }
    return {
      key: `s-pos-${rightAnchoredIndex}-${ch}`,
      kind: 'static',
      char: ch,
      digit: 0,
    };
  });
}

/**
 * Formats integer cockpit instrument drum values (airspeed, altimeter) cleanly,
 * optionally zero-padding to a minimum digit count for steady drum column width.
 */
export function formatCockpitDrumValue(value: number, minDigits = 0): string {
  const safe = Number.isFinite(value) ? Math.round(value) : 0;
  if (minDigits <= 0) return String(safe);
  const sign = safe < 0 ? '-' : '';
  const digits = String(Math.abs(safe)).padStart(minDigits, '0');
  return `${sign}${digits}`;
}

