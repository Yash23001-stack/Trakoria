import { SUPPORT_EMAIL, SUPPORT_RETENTION } from '../../utils/support';

/** Plain facts about stored data. Keep in step with docs/PROJECT_CHARTER.md, section 7. */
export default function PrivacyFacts() {
  return (
    <ul className="flex list-disc flex-col gap-2 pl-4">
      <li>Your entries are stored online in a database run by Supabase, not on your phone. Render and Cloudflare run the app.</li>
      <li>Other users cannot see your entries.</li>
      <li>The Trakoria owner manages the database and could technically read it. Entries are not end-to-end encrypted.</li>
      <li>Trakoria never connects to your bank, and shows no ads or tracking.</li>
      <li>
        Support requests sent in the app go through a service called Web3Forms to our Gmail inbox, {SUPPORT_EMAIL}. Web3Forms may process them on servers outside India and record your IP address.
      </li>
      <li>
        Web3Forms is set to delete its copy after {SUPPORT_RETENTION}; this can take a few days longer. The email stays in our inbox until we delete it. Please leave out passwords, financial details and other sensitive information.
      </li>
      <li>To delete your account and all its entries, ask the person who invited you.</li>
    </ul>
  );
}
