import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { BackButton, CloseButton, ErrorMessage, recentSearchMenuVisible, SearchField } from './SharedUI';

const noop = () => undefined;
describe('shared interface controls', () => {
  it('labels search and its clear action', () => {
    const markup = renderToStaticMarkup(<SearchField className="search" label="Search songs" placeholder="Find songs" value="Song" onChange={noop} clearLabel="Clear search" />);
    expect(markup).toContain('aria-label="Search songs"');
    expect(markup).toContain('aria-label="Clear search"');
    expect(markup).toContain('value="Song"');
    expect(markup).not.toContain('search-shortcut');
  });
  it('shows a shortcut hint in an empty search field', () => {
    const markup = renderToStaticMarkup(<SearchField className="search" label="Search songs" placeholder="Search songs" value="" onChange={noop} shortcut="/" />);
    expect(markup).toContain('placeholder="Search songs"');
    expect(markup).toContain('class="search-shortcut"');
    expect(markup).toContain('>/</kbd>');
  });
  it('shows recent searches only while an empty field is focused', () => {
    expect(recentSearchMenuVisible(true, '', 2)).toBe(true);
    expect(recentSearchMenuVisible(true, 'song', 2)).toBe(false);
    expect(recentSearchMenuVisible(false, '', 2)).toBe(false);
    expect(recentSearchMenuVisible(true, '', 0)).toBe(false);
  });
  it('labels navigation and exposes retryable errors as alerts', () => {
    expect(renderToStaticMarkup(<BackButton onClick={noop}>Library</BackButton>)).toContain('Library');
    expect(renderToStaticMarkup(<CloseButton onClick={noop} label="Close editor" />)).toContain('aria-label="Close editor"');
    const markup = renderToStaticMarkup(<ErrorMessage message="Could not load" onRetry={noop} />);
    expect(markup).toContain('role="alert"');
    expect(markup).toContain('>Retry</button>');
  });
});
