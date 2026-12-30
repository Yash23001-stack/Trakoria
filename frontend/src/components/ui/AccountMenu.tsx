import { useEffect, useRef, useState } from 'react';
import { settingsSections, type SettingsSection } from '../../utils/settingsSections';
import NavIcon from './NavIcon';
import { useEscapeToClose } from './useEscapeToClose';

/** At the bottom of the sidebar: who is signed in, shortcuts into Settings, and Log out. */
export default function AccountMenu({ preview, email, onOpen, onLogout }: {
  /** The preview has no account to leave. */
  preview: boolean;
  email?: string;
  onOpen: (section: SettingsSection) => void;
  onLogout: () => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEscapeToClose(open, () => { setOpen(false); trigger.current?.focus(); });
  useEffect(() => {
    if (!open) return undefined;
    const closeOutside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [open]);

  return (
    <div className="mt-auto flex flex-col gap-1 border-t border-line pt-4">
      <div ref={root} className="relative">
        {open && (
          <ul id="account-menu" aria-label="Account and settings" className="absolute inset-x-0 bottom-[calc(100%+0.5rem)] z-20 rounded-xl border border-line-strong bg-panel p-1.5 shadow-2xl shadow-shade">
            {/* Session only holds Log out, which is always in view here. */}
            {settingsSections(preview).filter(({ id }) => id !== 'session').map(({ id, label, icon }) => (
              <li key={id}>
                <button type="button" onClick={() => { setOpen(false); onOpen(id); }} className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm text-ink hover:bg-raised">
                  <span className="text-muted"><NavIcon name={icon} /></span>{label}
                </button>
              </li>
            ))}
          </ul>
        )}
        <button
          ref={trigger}
          type="button"
          aria-expanded={open}
          aria-controls={open ? 'account-menu' : undefined}
          onClick={() => setOpen((current) => !current)}
          className={`flex min-h-14 w-full items-center gap-3 rounded-lg px-3 text-left transition-colors hover:bg-raised ${open ? 'bg-raised' : ''}`}
        >
          <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-accent-line bg-accent-tint text-xs font-bold text-accent">{(email || 'TR').slice(0, 2).toUpperCase()}</span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-ink">My account</span>
            <span title={email} className="block truncate text-xs text-muted">{email || 'Unknown account'}</span>
          </span>
          <span className={`text-muted transition-transform ${open ? '' : 'rotate-180'}`}><NavIcon name="chevron" /></span>
        </button>
      </div>
      {!preview && (
        <button type="button" onClick={onLogout} className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm text-muted transition-colors hover:bg-danger-tint hover:text-danger">
          <span className="flex w-9 justify-center"><NavIcon name="logout" /></span>Log out
        </button>
      )}
    </div>
  );
}
