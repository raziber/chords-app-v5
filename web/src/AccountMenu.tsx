/** Signed-in account row. The photo and name come from Google, through Cognito user info when the ID token omits them. */
import { useEffect, useRef, useState } from 'react';
import { getToken } from './api';
import { accountIdentity, accountInitial, type AccountIdentity } from './accountIdentity';
import { cognitoEnabled, loadAccountClaims } from './cognitoSession';

export function AccountMenu({ signedIn, onOptions, onSignOut }: { signedIn: boolean; onOptions: () => void; onSignOut: () => void }) {
  const [open, setOpen] = useState(false);
  const [pictureFailed, setPictureFailed] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const [identity, setIdentity] = useState<AccountIdentity>(() => signedIn ? accountIdentity(getToken()) : {});
  useEffect(() => {
    if (!signedIn) { setIdentity({}); return; }
    const token = getToken();
    setIdentity(accountIdentity(token));
    if (!cognitoEnabled) return;
    let cancelled = false;
    void loadAccountClaims().then(claims => {
      if (!cancelled && claims) setIdentity(accountIdentity(token, claims));
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [signedIn]);
  const initial = accountInitial(identity);
  const label = identity.name || identity.email;
  const showPhoto = Boolean(identity.picture) && !pictureFailed;

  useEffect(() => { setPictureFailed(false); }, [identity.picture]);
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('pointerdown', onPointer); document.removeEventListener('keydown', onKey); };
  }, [open]);

  return <div className="account-menu nav-account" ref={root}>
    <button type="button" className="account-menu-button" aria-label={label ? `Account, ${label}` : 'Account'} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(current => !current)}>
      <span className="account-avatar">
        {showPhoto ? <img src={identity.picture} alt="" referrerPolicy="no-referrer" onError={() => setPictureFailed(true)} /> : initial ? <span aria-hidden="true">{initial}</span> : <PersonMark />}
      </span>
      <span className="account-name">{label || 'Account'}</span>
    </button>
    {open && <div className="account-menu-panel" role="menu">
      {(identity.name || identity.email) && <div className="account-menu-identity">{identity.name && <strong>{identity.name}</strong>}{identity.email && <small>{identity.email}</small>}</div>}
      <button type="button" role="menuitem" onClick={() => { setOpen(false); onOptions(); }}>Options</button>
      {signedIn && <button type="button" className="account-sign-out" role="menuitem" onClick={() => { setOpen(false); onSignOut(); }}>Log out</button>}
    </div>}
  </div>;
}

function PersonMark() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8.2" r="3.1" /><path d="M5.6 19.2c1.3-2.7 3.6-4 6.4-4s5.1 1.3 6.4 4" /></svg>;
}
