import { describe, expect, it } from 'vitest';
import { headerScrollState } from './useMobileHeaderScroll';

describe('mobile header scroll', () => {
  it('hides on a downward scroll and returns after scrolling up', () => {
    expect(headerScrollState(120, 100, false)).toEqual({ anchor: 120, hidden: true });
    expect(headerScrollState(105, 120, true)).toEqual({ anchor: 105, hidden: false });
  });
  it('ignores small movements and always shows near the top', () => {
    expect(headerScrollState(108, 100, false)).toEqual({ anchor: 100, hidden: false });
    expect(headerScrollState(80, 120, true)).toEqual({ anchor: 80, hidden: false });
  });
});
