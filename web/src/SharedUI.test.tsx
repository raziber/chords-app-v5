import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { BackButton, CloseButton, ErrorMessage, SearchField } from './SharedUI';

const noop = () => undefined;
describe('shared interface controls', () => {
  it('labels search and its clear action', () => {
    const markup = renderToStaticMarkup(<SearchField className="search" label="Search songs" placeholder="Find songs" value="Song" onChange={noop} clearLabel="Clear search" />);
    expect(markup).toContain('aria-label="Search songs"');
    expect(markup).toContain('aria-label="Clear search"');
    expect(markup).toContain('value="Song"');
  });
  it('labels navigation and exposes retryable errors as alerts', () => {
    expect(renderToStaticMarkup(<BackButton onClick={noop}>Library</BackButton>)).toContain('Library');
    expect(renderToStaticMarkup(<CloseButton onClick={noop} label="Close editor" />)).toContain('aria-label="Close editor"');
    const markup = renderToStaticMarkup(<ErrorMessage message="Could not load" onRetry={noop} />);
    expect(markup).toContain('role="alert"');
    expect(markup).toContain('>Retry</button>');
  });
});
