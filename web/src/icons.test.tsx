import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { HeartIcon, QueueFilledIcon } from './icons';

describe('HeartIcon', () => {
  it('uses the same heart shape with fill reflecting the liked state', () => {
    const liked = renderToStaticMarkup(<HeartIcon filled />);
    const unliked = renderToStaticMarkup(<HeartIcon filled={false} />);
    expect(liked).toContain('fill:currentColor');
    expect(unliked).toContain('fill:none');
    expect(liked.match(/<path[^>]+/)?.[0]).toEqual(unliked.match(/<path[^>]+/)?.[0]);
    expect(liked).toContain('stroke:currentColor');
    expect(unliked).toContain('stroke:currentColor');
  });
});


describe('QueueFilledIcon', () => {
  it('sets its filled appearance independent of its container', () => {
    const markup = renderToStaticMarkup(<QueueFilledIcon />);
    expect(markup).toContain('fill:currentColor');
    expect(markup).toContain('stroke:none');
  });
});
