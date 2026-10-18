import { PROPERTY_COLORS } from '@stayledger/contracts';

/**
 * Default calendar colour for a new property: the first palette colour that no
 * active property uses yet. Once every colour is taken, the least-used one
 * (palette order breaks ties), so colours keep cycling evenly.
 */
export function pickPropertyColor(usedColors: readonly string[]): string {
  const used = usedColors.map((color) => color.toUpperCase());
  const counts = PROPERTY_COLORS.map((color) => used.filter((u) => u === color).length);
  return PROPERTY_COLORS[counts.indexOf(Math.min(...counts))] ?? PROPERTY_COLORS[0];
}
