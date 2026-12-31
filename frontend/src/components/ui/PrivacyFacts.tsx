import type { ReactNode } from 'react';
import { OPERATOR } from '../../legal/operator';
import { SUPPORT_EMAIL, SUPPORT_RETENTION } from '../../utils/support';

function Fact({ title, children }: { title: string; children: ReactNode }) {
  return <li className="py-3 first:pt-0 last:pb-0"><strong className="block text-ink">{title}</strong>{children}</li>;
}

/** Plain facts about stored data. Keep in step with docs/PROJECT_CHARTER.md, section 7. */
export default function PrivacyFacts() {
  return (
    <ul className="flex flex-col divide-y divide-line leading-6">
      <Fact title="Where your entries are">Your entries are stored online in a database run by Supabase, not on your phone. Vercel and Cloudflare run the app, with Render as a backup.</Fact>
      <Fact title="Who can see them">Other users cannot see your entries. The operator, {OPERATOR}, manages the database and could technically read it. Entries are not end-to-end encrypted.</Fact>
      <Fact title="No bank link, no ads">Trakoria never connects to your bank, and shows no ads or tracking.</Fact>
      <Fact title="When you contact support">
        Support requests sent in the app go through a service called Web3Forms to our Gmail inbox, {SUPPORT_EMAIL}. Web3Forms may process them on servers outside India and record your IP address.
      </Fact>
      <Fact title="How long support requests stay">
        Web3Forms is set to delete its copy after {SUPPORT_RETENTION}; this can take a few days longer. The email stays in our inbox until we delete it. Please leave out passwords, financial details and other sensitive information.
      </Fact>
      <Fact title="See, correct or delete">To see, correct or delete your data, or to delete your account, email {SUPPORT_EMAIL} from the address you sign in with. We do this by hand.</Fact>
    </ul>
  );
}
