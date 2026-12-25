import { useNewVersion } from '../../pwa/newVersion';
import { useOnline } from '../../pwa/useOnline';

/** App-wide notices. They stay below open forms and never change what is on screen. */
export default function AppStatus({ onUpdate = () => window.location.reload() }: { onUpdate?: () => void }) {
  const online = useOnline();
  const newVersion = useNewVersion();
  return (
    <div aria-live="polite" className="sticky top-[env(safe-area-inset-top)] z-30 font-mono text-xs">
      {!online && (
        <p className="border-b border-[#5A4A20] bg-[#1A160E] px-4 py-3 text-[#F5C451]">
          You're offline. Figures may be out of date, and changes can't be saved until you reconnect.
        </p>
      )}
      {online && newVersion && (
        <div className="flex items-center justify-between gap-3 border-b border-[#252930] bg-[#111317] px-4 py-2 text-[#ECEAE4]">
          <span>New version available. Finish any open entry first.</span>
          <button type="button" onClick={onUpdate} className="h-11 shrink-0 rounded-md bg-[#4ADE80] px-4 font-bold text-[#06130A]">Update</button>
        </div>
      )}
    </div>
  );
}
