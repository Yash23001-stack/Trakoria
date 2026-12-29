import { setThemeChoice, useTheme, type ThemeChoice } from '../../utils/theme';

const CHOICES: { value: ThemeChoice; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

export default function AppearanceSettings() {
  const { choice, theme } = useTheme();
  const meaning = {
    system: `Follows your device and changes with it. Your device is set to ${theme} now.`,
    light: 'Always light, whatever your device uses.',
    dark: 'Always dark, whatever your device uses.',
  }[choice];
  return (
    <fieldset>
      <legend className="text-sm text-ink">Choose how Trakoria looks.</legend>
      <div className="mt-4 grid max-w-md grid-cols-3 gap-1 rounded-md border border-line-strong p-1">
        {CHOICES.map(({ value, label }) => (
          <label
            key={value}
            className={`relative flex min-h-11 cursor-pointer items-center justify-center rounded text-xs font-bold uppercase tracking-[0.12em] has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent ${choice === value ? 'bg-ink text-panel' : 'text-muted hover:text-bright'}`}
          >
            <input type="radio" name="appearance" value={value} checked={choice === value} onChange={() => setThemeChoice(value)} className="absolute inset-0 cursor-pointer opacity-0" />
            {label}
          </label>
        ))}
      </div>
      <p aria-live="polite" className="mt-3 text-xs text-muted">{meaning}</p>
      <p className="mt-1 text-xs text-muted">Used on every page and kept on this device only.</p>
    </fieldset>
  );
}
