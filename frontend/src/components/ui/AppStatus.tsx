import { useNewVersion } from '../../pwa/newVersion';
import { useOnline } from '../../pwa/useOnline';
import { PRIMARY_BUTTON } from '../../utils/styles';

/** App-wide notices. They stay below open forms and never change what is on screen. */
export default function AppStatus({ onUpdate = () => window.location.reload() }: { onUpdate?: () => void }) {
  const online = useOnline();
  const newVersion = useNewVersion();
  return (
    <div aria-live="polite" className="sticky top-[env(safe-area-inset-top)] z-30 text-xs">
      {!online && (
        <p className="border-b border-notice-line bg-notice-tint px-4 py-3 text-notice">
          You're offline. Figures may be out of date, and changes can't be saved until you reconnect.
        </p>
      )}
      {online && newVersion && (
        <div className="flex items-center justify-between gap-3 border-b border-line bg-panel px-4 py-2 text-ink">
          <span>New version available. Finish any open entry first.</span>
          <button type="button" onClick={onUpdate} className={`shrink-0 ${PRIMARY_BUTTON}`}>Update</button>
        </div>
      )}
    </div>
  );
}
