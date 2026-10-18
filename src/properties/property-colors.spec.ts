import { PROPERTY_COLORS } from '@stayledger/contracts';
import { pickPropertyColor } from './property-colors.js';

describe('pickPropertyColor', () => {
  it('starts with the first palette colour', () => {
    expect(pickPropertyColor([])).toBe(PROPERTY_COLORS[0]);
  });

  it('picks the first colour no active property uses', () => {
    expect(pickPropertyColor([PROPERTY_COLORS[0], PROPERTY_COLORS[2]])).toBe(PROPERTY_COLORS[1]);
  });

  it('compares colours case-insensitively and ignores colours outside the palette', () => {
    expect(pickPropertyColor([PROPERTY_COLORS[0].toLowerCase(), '#123456'])).toBe(
      PROPERTY_COLORS[1],
    );
  });

  it('cycles through the palette once every colour is used', () => {
    expect(pickPropertyColor([...PROPERTY_COLORS])).toBe(PROPERTY_COLORS[0]);
    expect(pickPropertyColor([...PROPERTY_COLORS, PROPERTY_COLORS[0]])).toBe(PROPERTY_COLORS[1]);
  });
});
