import { useEffect, type ReactNode } from 'react';

// shortcut: placeholder until the owner creates the dedicated privacy address; replace before launch.
const CONTACT_EMAIL = 'PRIVACY-EMAIL-PENDING';
const UPDATED = '17 December 2026';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-7">
      <h2 className="text-base font-extrabold text-white">{title}</h2>
      <div className="mt-2 space-y-2 text-sm leading-relaxed text-slate-300">{children}</div>
    </section>
  );
}

function Row({ what, items }: { what: string; items: string }) {
  return (
    <tr className="border-t border-white/10 align-top">
      <td className="w-40 py-2 pr-3 font-bold text-slate-200">{what}</td>
      <td className="py-2 text-slate-300">{items}</td>
    </tr>
  );
}

/** Public privacy policy at /privacy (#67). */
export default function PrivacyPage() {
  useEffect(() => {
    document.title = 'Privacy · Pixel Plaza';
  }, []);
  const mail = <a href={`mailto:${CONTACT_EMAIL}`} className="font-bold text-emerald-300 hover:text-emerald-200">{CONTACT_EMAIL}</a>;

  return (
    <div className="h-screen w-full overflow-auto bg-slate-950 px-4 py-8 font-sans text-slate-100 sm:px-6">
      <article className="mx-auto max-w-2xl" data-privacy-page>
        <a href="/" className="text-xs font-bold text-emerald-300 hover:text-emerald-200">← Pixel Plaza</a>
        <h1 className="mt-3 text-2xl font-extrabold">Privacy Policy</h1>
        <p className="mt-1 text-xs text-slate-400">Last updated {UPDATED}</p>

        <Section title="Who we are">
          <p>Pixel Plaza is an online game run by an independent developer (“we”). We decide how your data is used. Contact: {mail}.</p>
        </Section>

        <Section title="Who the game is for">
          <p>Pixel Plaza is for players aged 13 and older. It is not directed to children under 13. If we learn that we hold data from a child under 13, we delete it. Parents can contact us at {mail}.</p>
        </Section>

        <Section title="What we collect">
          <table className="w-full text-sm">
            <tbody>
              <Row what="Account" items="A random guest id, or your Discord user id, display name and avatar link (Discord login asks only for “identify”; we never see your email or password). The name, look, status and name color you choose." />
              <Row what="Game progress" items="Sunbeams, items, quests, combat gear and mastery, codex, loft layout, club, friends list, arcade scores, guestbook notes and museum donations." />
              <Row what="Chat" items="Messages go live to other players. The server keeps the last 50 per room in memory until it restarts. We do not write chat to the database." />
              <Row what="Feedback" items="Your message, category, room, screen size and browser type. It is also posted to a private Discord channel for the developer." />
              <Row what="Gameplay events" items="Your internal id, an event type (for example “entered a dungeon”), a few details such as weapon or dungeon ids, and the time. No chat, names or IP addresses." />
              <Row what="Error reports" items="The error message, code location, browser type and your internal id." />
              <Row what="Server logs" items="Technical request data. Some security logs (rate limits) include your IP address." />
              <Row what="Browser storage" items="A signed session cookie keeps you signed in. A short-lived cookie protects the Discord login. Local storage keeps your mute and zoom settings. No ad or tracking cookies, and no third-party analytics." />
            </tbody>
          </table>
        </Section>

        <Section title="Why we use it">
          <ul className="list-disc space-y-1 pl-5">
            <li>To run the game and your account: sign-in, saved progress, chat, friends, clubs and trades (needed to provide the game).</li>
            <li>To keep the game safe and working: rate limits, abuse prevention, error fixing (our legitimate interest).</li>
            <li>To improve the game with first-party, aggregate statistics such as daily players, retention and dungeon clear rates (our legitimate interest). We do not use them to profile you or show ads.</li>
          </ul>
          <p>We do not sell your data or share it for advertising.</p>
          <p>Persistent ids are used only for internal operations: keeping you signed in, saving progress, security, fixing errors and aggregate statistics.</p>
        </Section>

        <Section title="How long we keep it">
          <ul className="list-disc space-y-1 pl-5">
            <li>Account, progress and feedback: until you ask us to delete them.</li>
            <li>Gameplay events: 13 months, then deleted automatically. Daily totals without ids are kept.</li>
            <li>Server logs and error reports: up to 30 days. Error alerts in our Discord channel hold no ids or names.</li>
            <li>Backups of the database: up to 5 days.</li>
          </ul>
        </Section>

        <Section title="Who processes it for us">
          <ul className="list-disc space-y-1 pl-5">
            <li>Fly.io: hosting and database (servers in the United States).</li>
            <li>Discord: login, and private developer channels for feedback and error alerts.</li>
            <li>Grafana Labs: server metrics and logs for monitoring (logs kept 14 days).</li>
          </ul>
          <p>These providers process data only on our instructions. Data is stored in the United States; transfers from the EU and UK rely on the providers’ standard contractual clauses.</p>
        </Section>

        <Section title="Your rights">
          <p>You can ask us to access, correct, delete or export your data, or object to how we use it. You can change your name and look in the game at any time.</p>
          <p>Email {mail} from any address and include your in-game name. We may ask you to prove the account is yours (for example, a message from the linked Discord account). We answer within 30 days.</p>
          <p>If you are in the EU or UK, you can also complain to your data protection authority. California residents: we do not sell or share personal information.</p>
        </Section>

        <Section title="Security">
          <p>Traffic is encrypted (HTTPS). Session cookies are signed and not readable by scripts. Only the developer can open the admin tools. We collect only the data listed above.</p>
        </Section>

        <Section title="Changes">
          <p>We update this page and its date when our practices change. We announce large changes in the Pixel Plaza Discord.</p>
        </Section>
      </article>
    </div>
  );
}
