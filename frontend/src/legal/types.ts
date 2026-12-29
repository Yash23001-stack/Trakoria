import type { NavIconName } from '../components/ui/NavIcon';

/**
 * Plain data for the policy pages, so tests can read every word.
 */
export type Link = { label: string; href: string };
export type Provider = {
  name: string;
  purpose: string;
  receives: string;
  stores: string;
  location: string;
  retention: string;
  role: string;
  policy: Link;
};
export type Block =
  | string
  | { list: readonly string[] }
  | { links: readonly Link[] }
  | { providers: readonly Provider[] };
export type Section = { title: string; body: readonly Block[] };
export type LegalDocument = {
  path: string;
  icon: NavIconName;
  title: string;
  summary: string;
  updated: string;
  /** The points a reader must not miss. Each one is explained in a section. */
  highlights: readonly { title: string; text: string }[];
  sections: readonly Section[];
};
