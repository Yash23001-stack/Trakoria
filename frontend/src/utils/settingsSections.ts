import type { NavIconName } from '../components/ui/NavIcon';

/** The parts of Settings, in order. The account menu links to them. */
export const SETTINGS_SECTIONS = [
  { id: 'account', label: 'Account', icon: 'person' },
  { id: 'password', label: 'Password', icon: 'lock' },
  { id: 'categories', label: 'Categories', icon: 'tag' },
  { id: 'appearance', label: 'Appearance', icon: 'appearance' },
  { id: 'format', label: 'Currency & format', icon: 'coin' },
  { id: 'privacy', label: 'Your data & privacy', icon: 'shield' },
  { id: 'session', label: 'Session', icon: 'logout' },
] as const satisfies readonly { id: string; label: string; icon: NavIconName }[];

export type SettingsSection = (typeof SETTINGS_SECTIONS)[number]['id'];

/** The rest needs an account. */
const PREVIEW_SECTIONS: readonly SettingsSection[] = ['appearance', 'format'];

export const settingsSections = (preview: boolean) => SETTINGS_SECTIONS.filter(({ id }) => !preview || PREVIEW_SECTIONS.includes(id));
export const firstSection = (preview: boolean): SettingsSection => settingsSections(preview)[0].id;
