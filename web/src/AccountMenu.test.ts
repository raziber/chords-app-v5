import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
// @ts-expect-error Node types are intentionally not shipped with the browser app.
import { readFileSync } from 'node:fs';
import { AccountMenu } from './AccountMenu';

const emberCss: string = readFileSync(new URL('./ember.css', import.meta.url), 'utf8');
const accountMenuSource: string = readFileSync(new URL('./AccountMenu.tsx', import.meta.url), 'utf8');

describe('AccountMenu', () => {
  it('renders the account trigger button with menu accessibility attributes', () => {
    const markup = renderToStaticMarkup(createElement(AccountMenu, {
      signedIn: false,
      onOptions: () => undefined,
      onSignOut: () => undefined,
    }));

    expect(markup).toContain('class="account-menu nav-account"');
    expect(markup).toContain('class="account-menu-button"');
    expect(markup).toContain('aria-haspopup="menu"');
    expect(markup).toContain('aria-expanded="false"');
    expect(markup).toContain('Account');
  });

  it('highlights all account menu items identically on hover and focus-visible', () => {
    expect(accountMenuSource).toContain('role="menuitem"');
    expect(emberCss).toMatch(
      /\.account-menu-panel button:focus-visible\s*\{\s*background:\s*rgba\(255,\s*255,\s*255,\s*0\.1\);\s*\}/,
    );
    expect(emberCss).toMatch(
      /@media \(hover: hover\) and \(pointer: fine\)\s*\{\s*\.account-menu-panel button:hover\s*\{\s*background:\s*rgba\(255,\s*255,\s*255,\s*0\.1\);\s*\}\s*\}/,
    );
    expect(emberCss).toMatch(/\.account-menu-panel \.account-sign-out\s*\{\s*color:\s*#ff5d5d;\s*\}/);
    expect(emberCss).not.toContain('.account-menu-panel .account-sign-out:hover');
    expect(emberCss).not.toMatch(/\.account-menu-panel button:hover\s*\{\s*background:\s*var\(--surface-hover\)/);
  });
});
