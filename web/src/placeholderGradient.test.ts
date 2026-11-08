import { describe, expect, it } from 'vitest';
import { placeholderGradient } from './placeholderGradient';

describe('placeholder artwork', () => {
  it('is stable for an identity and responds to the shared accent', () => {
    expect(placeholderGradient('artist\nsong')).toBe(placeholderGradient('artist\nsong'));
    expect(placeholderGradient('artist\nsong')).toContain('var(--accent)');
    expect(placeholderGradient('artist\nsong')).not.toBe(placeholderGradient('another artist\nsong'));
  });
  it('offers varied gradient shapes', () => {
    const gradients = Array.from({ length: 50 }, (_, i) => placeholderGradient(`song ${i}`));
    expect(gradients.some(value => value.startsWith('linear-gradient'))).toBe(true);
    expect(gradients.some(value => value.startsWith('radial-gradient'))).toBe(true);
    expect(gradients.some(value => value.startsWith('conic-gradient'))).toBe(true);
  });
});
