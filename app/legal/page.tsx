'use client';

import { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image'
import ThemeToggle from '../components/global/ThemeToggle';
import packageJson from '../../package.json';

// TODO: fill in before publishing. GDPR Art. 13 requires the controller's identity and contact details.
const CONTROLLER_NAME = '[Your full legal name or company name]';
const CONTROLLER_ADDRESS = '[Postal address, including country]';
const CONTACT_EMAIL = 'privacy@sprintro.dev';
const GOVERNING_LAW_COUNTRY = '[Country]';

// Update this whenever the policy text changes
const LAST_UPDATED = '27 December 2026';

const H2 = ({ children }: { children: React.ReactNode }) => (
  <h2 className="text-2xl font-semibold text-slate-900 dark:text-[#f1f1f1] mb-4">{children}</h2>
);
const H3 = ({ children }: { children: React.ReactNode }) => (
  <h3 className="text-lg font-medium text-slate-800 dark:text-[#e5e5e5] mb-2 mt-4">{children}</h3>
);
const P = ({ children }: { children: React.ReactNode }) => (
  <p className="text-slate-700 dark:text-[#cccccc] mb-4">{children}</p>
);
const UL = ({ children }: { children: React.ReactNode }) => (
  <ul className="list-disc pl-6 text-slate-700 dark:text-[#cccccc] mb-4 space-y-1">{children}</ul>
);
const Section = ({ children }: { children: React.ReactNode }) => <section className="mb-8">{children}</section>;
const Mail = () => (
  <a href={`mailto:${CONTACT_EMAIL}`} className="text-[#2563eb] dark:text-[#60a5fa] hover:underline">
    {CONTACT_EMAIL}
  </a>
);
const ContactBox = () => (
  <div className="bg-slate-50 dark:bg-[#212121] border border-slate-200 dark:border-[#303030] p-4 rounded-xl">
    <p className="text-slate-700 dark:text-[#cccccc]">
      <strong>{CONTROLLER_NAME}</strong>
      <br />
      {CONTROLLER_ADDRESS}
      <br />
      <strong>Email:</strong> <Mail />
    </p>
  </div>
);

const TABLE_CELL = 'border border-slate-200 dark:border-[#303030] px-3 py-2 align-top';

export default function LegalPage() {
  const [activeTab, setActiveTab] = useState<'privacy' | 'terms'>('privacy');

  const PrivacyPolicyContent = () => (
    <div className="max-w-none">
      <Section>
        <H2>1. Who we are</H2>
        <P>
          This privacy policy explains how Sprintro (&quot;we&quot;, &quot;us&quot;) processes personal data when you use our
          planning poker tool, in line with the EU General Data Protection Regulation (GDPR), the UK GDPR and the
          ePrivacy Directive. The controller responsible for your personal data is:
        </P>
        <ContactBox />
        <p className="text-slate-700 dark:text-[#cccccc] mt-4">
          We have not appointed a Data Protection Officer, as we are not required to. Please send any privacy
          question or request to the email address above.
        </p>
      </Section>

      <Section>
        <H2>2. What data we process, why, and on what legal basis</H2>
        <P>
          Sprintro has no accounts and no signup. We collect only what is needed to run a live estimation session.
        </P>
        <div className="overflow-x-auto mb-4">
          <table className="w-full text-sm text-left text-slate-700 dark:text-[#cccccc] border-collapse">
            <thead className="bg-slate-50 dark:bg-[#212121] text-slate-900 dark:text-[#f1f1f1]">
              <tr>
                <th className={TABLE_CELL}>Data</th>
                <th className={TABLE_CELL}>Purpose</th>
                <th className={TABLE_CELL}>Legal basis (GDPR)</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className={TABLE_CELL}>Display name you enter</td>
                <td className={TABLE_CELL}>Show you to other participants in your room</td>
                <td className={TABLE_CELL}>Art. 6(1)(b): providing the service you asked for</td>
              </tr>
              <tr>
                <td className={TABLE_CELL}>Votes, tickets, backlog items, room settings and chat messages</td>
                <td className={TABLE_CELL}>Run the estimation session in real time</td>
                <td className={TABLE_CELL}>Art. 6(1)(b)</td>
              </tr>
              <tr>
                <td className={TABLE_CELL}>A random anonymous user ID (Firebase Anonymous Authentication)</td>
                <td className={TABLE_CELL}>Recognise you within a room and protect it from misuse</td>
                <td className={TABLE_CELL}>Art. 6(1)(b)</td>
              </tr>
              <tr>
                <td className={TABLE_CELL}>Room password, stored only as a salted scrypt hash</td>
                <td className={TABLE_CELL}>Restrict access to rooms you protect</td>
                <td className={TABLE_CELL}>Art. 6(1)(b)</td>
              </tr>
              <tr>
                <td className={TABLE_CELL}>IP address and technical request data (browser type, time of request)</td>
                <td className={TABLE_CELL}>Deliver the website, prevent abuse (rate limiting) and keep the service secure</td>
                <td className={TABLE_CELL}>Art. 6(1)(f): our legitimate interest in a secure, working service</td>
              </tr>
              <tr>
                <td className={TABLE_CELL}>
                  Page view statistics (page address without the room code, referring site, approximate location,
                  browser, operating system and device type)
                </td>
                <td className={TABLE_CELL}>Understand how the website is used, with Vercel Web Analytics</td>
                <td className={TABLE_CELL}>Art. 6(1)(f): our legitimate interest in improving the service</td>
              </tr>
            </tbody>
          </table>
        </div>
        <P>
          Vercel Web Analytics does not use cookies. It tells visits apart using a hash created from the incoming
          request, not your name or user ID, and it never receives room codes, votes, tickets or chat messages. We do
          not use advertising or cross-site tracking tools, we do not profile you, and we make no automated
          decisions that have legal or similarly significant effects on you. Please don&apos;t enter sensitive personal
          data (such as health information) in names, tickets or chat.
        </P>
      </Section>

      <Section>
        <H2>3. Cookies and local storage</H2>
        <P>
          We do not use tracking or advertising cookies, so we do not show a cookie banner. We store only the
          following on your device. All of it is strictly necessary for the service you request, so under Art. 5(3)
          of the ePrivacy Directive it needs no consent:
        </P>
        <UL>
          <li><strong>Theme</strong> (local storage): remembers light or dark mode.</li>
          <li><strong>User ID and display name</strong> (local storage): keep you as the same participant when you reload, and fill in your name next time. They stay on your device after you leave a room, until you clear them.</li>
          <li><strong>Firebase sign-in token</strong> (IndexedDB): keeps your anonymous session signed in.</li>
        </UL>
        <P>You can clear all of this at any time in your browser settings.</P>
      </Section>

      <Section>
        <H2>4. How long we keep data</H2>
        <UL>
          <li>When the last participant leaves a room, the room and all of its data (votes, tickets, chat) are deleted.</li>
          <li>Rooms with no activity are deleted automatically after 3 days.</li>
          <li>
            When you leave a room, or a host or co-host removes you, your name, votes and chat messages in that room
            are deleted. Votes already revealed in a room with anonymous voting stay, because they no longer say whose
            they are and removing one would show everyone which was yours.
          </li>
          <li>IP addresses used for rate limiting are held in memory only, for about 10 minutes.</li>
          <li>The visitor sessions used for page view statistics are discarded after 24 hours. The statistics themselves do not identify you.</li>
          <li>Our hosting provider keeps server logs for a short period, normally no more than 30 days.</li>
        </UL>
      </Section>

      <Section>
        <H2>5. Who receives your data</H2>
        <P>
          We do not sell or rent your personal data. The other participants in your room see your name, your votes
          (after they are revealed, or never if the room uses anonymous voting) and your chat messages. We also use
          these processors, under data processing agreements as required by Art. 28 GDPR:
        </P>
        <UL>
          <li><strong>Google Ireland Ltd / Google LLC (Firebase, Cloud Firestore)</strong>: database and anonymous authentication.</li>
          <li><strong>Vercel Inc.</strong>: website hosting and delivery, and page view statistics (Vercel Web Analytics).</li>
        </UL>
        <P>We may also disclose data where we are required to by law, for example under a valid court order.</P>
      </Section>

      <Section>
        <H2>6. Transfers outside the EU/EEA</H2>
        <P>
          Our providers may process data in the United States. Both Google LLC and Vercel Inc. are certified under
          the EU-U.S. Data Privacy Framework, which the European Commission has found provides adequate protection
          (Art. 45 GDPR). Where a transfer is not covered by that framework, it relies on the European Commission&apos;s
          Standard Contractual Clauses (Art. 46 GDPR). You can ask us for a copy of the relevant safeguards.
        </P>
      </Section>

      <Section>
        <H2>7. Your rights</H2>
        <P>Under the GDPR you have the right to:</P>
        <UL>
          <li>access the personal data we hold about you (Art. 15)</li>
          <li>have inaccurate data corrected (Art. 16)</li>
          <li>have your data deleted (Art. 17)</li>
          <li>restrict how we process your data (Art. 18)</li>
          <li>receive your data in a portable format (Art. 20)</li>
          <li>
            <strong>object at any time</strong> to processing based on our legitimate interests (Art. 21)
          </li>
        </UL>
        <P>
          To use any of these rights, email <Mail />. We will reply within one month, as Art. 12 GDPR requires.
          Because we do not hold accounts, we may ask for your room code and display name to find your data. You can
          also delete your own data straight away by leaving the room.
        </P>
        <P>
          You also have the right to lodge a complaint with a data protection supervisory authority, in particular
          in the EU member state where you live or work, or where you believe an infringement took place. A list of
          EU authorities is available from the{' '}
          <a
            href="https://www.edpb.europa.eu/about-edpb/about-edpb/members_en"
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#2563eb] dark:text-[#60a5fa] hover:underline"
          >
            European Data Protection Board
          </a>
          . In the UK, this is the Information Commissioner&apos;s Office (ico.org.uk).
        </P>
      </Section>

      <Section>
        <H2>8. Do you have to give us data?</H2>
        <P>
          You don&apos;t have to by law or contract. However, you can&apos;t join a room without a display name, and we can&apos;t
          deliver the website without processing your IP address. You may use a nickname or pseudonym instead of
          your real name.
        </P>
      </Section>

      <Section>
        <H2>9. Children</H2>
        <P>
          Sprintro is a workplace tool and is not directed at children. Do not use it if you are under 16, or under
          the lower age of digital consent set in your country under Art. 8 GDPR, unless a parent or guardian
          agrees. If you think a child has given us personal data, please contact us and we will delete it.
        </P>
      </Section>

      <Section>
        <H2>10. Security</H2>
        <P>
          All traffic is encrypted with HTTPS. Database access is restricted by security rules, room passwords are
          stored only as salted hashes, and we keep as little data as possible and delete it automatically.
        </P>
      </Section>

      <Section>
        <H2>11. Changes to this policy</H2>
        <P>
          When we change this policy, we will update the date at the top of this page. If a change materially
          affects how we use your data, we will make it clearly visible in the service.
        </P>
      </Section>
    </div>
  );

  const TermsOfServiceContent = () => (
    <div className="max-w-none">
      <Section>
        <H2>1. Scope and provider</H2>
        <P>
          These terms apply to your use of Sprintro (&quot;the Service&quot;), which is provided by the provider named
          below. By using the Service you agree to these terms. Nothing in them limits any rights you have under
          mandatory consumer protection law in your country of residence.
        </P>
        <ContactBox />
      </Section>

      <Section>
        <H2>2. The Service</H2>
        <P>
          Sprintro is a free, web-based planning poker tool that lets teams estimate work together in real time.
          You don&apos;t need an account to use it. We may add, change or remove features in order to improve the
          Service, as long as the changes are reasonable for you.
        </P>
        <P>
          The Service is free of charge and you do not pay for it with personal data: we do not use your data for
          advertising or sell it. Our Privacy Policy (in the other tab) explains how we process personal data.
        </P>
      </Section>

      <Section>
        <H2>3. Acceptable use</H2>
        <P>You agree not to:</P>
        <UL>
          <li>use the Service for anything unlawful, or post illegal content in names, tickets or chat</li>
          <li>harass, threaten or abuse other participants</li>
          <li>post other people&apos;s personal data without a lawful basis for doing so</li>
          <li>try to access rooms or data you have not been invited to, or get around room passwords or bans</li>
          <li>disrupt or overload the Service, or send it automated requests in large volumes</li>
          <li>reverse engineer the Service, except where the law allows this</li>
        </UL>
        <P>
          Room hosts and co-hosts can remove participants from their rooms. If you seriously or repeatedly break these terms, we
          may restrict your access to the Service. We will explain our reasons unless the law prevents us from doing so.
        </P>
      </Section>

      <Section>
        <H2>4. Your content</H2>
        <P>
          Anything you enter (names, tickets, chat messages) remains yours. You give us a limited, non-exclusive
          right to store it and show it to the participants of your room, for as long as needed to provide the
          Service. It is deleted as described in our Privacy Policy. You are responsible for making sure you are
          allowed to share the content you enter.
        </P>
      </Section>

      <Section>
        <H2>5. Reporting illegal content (EU Digital Services Act)</H2>
        <P>
          Our single point of contact for users and for authorities under Articles 11 and 12 of the Digital Services
          Act (Regulation (EU) 2022/2065) is <Mail />. We accept communications in English.
        </P>
        <P>
          To report content you believe is illegal, email us with: the room code; where the content appears; why
          you believe it is illegal; your name and email address (unless you are reporting certain child sexual
          abuse offences); and a statement that you are making the report in good faith. We will handle reports
          promptly, carefully and objectively, and will tell you what we decided. If we remove or restrict content,
          we will tell the affected user why, where we can contact them.
        </P>
      </Section>

      <Section>
        <H2>6. Availability</H2>
        <P>
          We aim to keep the Service running reliably, but because it is free we cannot promise that it will always
          be available or free of errors. We may need to interrupt it for maintenance or security reasons. We may
          stop offering the Service altogether. If we do, we will give reasonable notice where we can. Sessions are
          temporary by design, so don&apos;t rely on Sprintro as your only record of estimates.
        </P>
      </Section>

      <Section>
        <H2>7. Liability</H2>
        <P>
          We are fully liable for damage we cause intentionally or through gross negligence, for injury to life, body
          or health, under product liability law, and wherever liability cannot be limited by law.
        </P>
        <P>
          Where we slightly negligently breach an essential obligation (one that has to be met for the Service to
          work at all, and that you can reasonably rely on), our liability is limited to damage that was foreseeable
          and typical for a contract of this kind. Otherwise, as the Service is provided free of charge, we are not
          liable for slight negligence.
        </P>
      </Section>

      <Section>
        <H2>8. Intellectual property</H2>
        <P>
          The Service&apos;s software, design and branding are protected by copyright and other intellectual property
          rights. These terms give you the right to use the Service, but not to copy, modify or distribute it,
          except where the law allows this.
        </P>
      </Section>

      <Section>
        <H2>9. Ending your use</H2>
        <P>
          You can stop using the Service at any time by leaving your room. We will then delete your data as
          described in our Privacy Policy.
        </P>
      </Section>

      <Section>
        <H2>10. Changes to these terms</H2>
        <P>
          We may change these terms, for example when the law changes or when we add features. We will update the
          date at the top of this page, and we will make material changes clearly visible in the Service. If you
          don&apos;t agree with the changes, you can stop using the Service.
        </P>
      </Section>

      <Section>
        <H2>11. Governing law and disputes</H2>
        <P>
          The laws of {GOVERNING_LAW_COUNTRY} apply to these terms. If you are a consumer living in the EU or the UK,
          you also keep the protection of the mandatory laws of your country of residence, and you may bring
          proceedings in the courts of that country (Art. 6 Rome I Regulation; Art. 18 Brussels I bis Regulation).
        </P>
        <P>
          We are not obliged, and not willing, to take part in dispute resolution proceedings before a consumer
          arbitration board. If you have a problem, please email <Mail /> first. We will try to resolve it.
        </P>
        <P>If any part of these terms is invalid, the rest remains in effect.</P>
      </Section>
    </div>
  );

  const tabClass = (tab: 'privacy' | 'terms') =>
    `flex-1 py-4 px-6 text-center font-medium text-sm transition-colors border-b-2 focus-ring ${
      activeTab === tab
        ? 'border-[#3b82f6] text-[#2563eb] dark:text-[#60a5fa] bg-blue-50/60 dark:bg-[#3b82f6]/10'
        : 'border-transparent text-slate-600 dark:text-[#aaaaaa] hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-[#212121]'
    }`;

  return (
    <div className="min-h-dvh flex flex-col bg-slate-50 dark:bg-[#0f0f0f] relative overflow-hidden">
      {/* Soft background glow, matching the homepage */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <div className="blob-drift absolute -top-24 right-[8%] h-96 w-96 rounded-full bg-indigo-500/20 dark:bg-indigo-500/15 blur-3xl" />
        <div className="blob-drift absolute bottom-[-6rem] left-[5%] h-80 w-80 rounded-full bg-sky-400/20 dark:bg-sky-500/10 blur-3xl [animation-delay:-7s]" />
        <div className="absolute inset-0 bg-[radial-gradient(circle,rgba(100,116,139,0.18)_1px,transparent_1px)] [background-size:24px_24px] [mask-image:radial-gradient(ellipse_70%_60%_at_50%_45%,#000,transparent)]" />
      </div>

      {/* Header */}
      <header className="relative z-10 flex items-center justify-between px-5 sm:px-8 py-4">
        <Link href="/" className="flex items-center gap-2.5 rounded-lg focus-ring">
          <span className="relative w-8 h-8">
            <Image src="/logo-dark.png" alt="Sprintro logo" width={32} height={32} className="rounded-lg block dark:hidden" priority />
            <Image src="/logo.png" alt="Sprintro logo" width={32} height={32} className="rounded-lg hidden dark:block" priority />
          </span>
          <span className="font-semibold text-lg text-slate-900 dark:text-white">Sprintro</span>
        </Link>
        <ThemeToggle />
      </header>

      {/* Legal Content */}
      <main className="relative z-10 flex-1 px-5 sm:px-8 pt-4 pb-10">
        <div className="max-w-4xl mx-auto bg-white/90 dark:bg-[#181818]/95 backdrop-blur border border-slate-200 dark:border-[#303030] rounded-3xl shadow-xl shadow-slate-900/5 overflow-hidden">
          {/* Tab Navigation */}
          <nav className="flex border-b border-slate-200 dark:border-[#303030]">
            <button onClick={() => setActiveTab('privacy')} className={tabClass('privacy')}>
              Privacy Policy
            </button>
            <button onClick={() => setActiveTab('terms')} className={tabClass('terms')}>
              Terms of Service
            </button>
          </nav>

          {/* Tab Content */}
          <div className="p-6 sm:p-8">
            <div className="mb-8">
              <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-slate-900 dark:text-[#f1f1f1] mb-2">
                {activeTab === 'privacy' ? 'Privacy Policy' : 'Terms of Service'}
              </h1>
              <p className="text-slate-600 dark:text-[#aaaaaa]">Last updated: {LAST_UPDATED}</p>
            </div>

            {/* Content Area */}
            <div className="max-h-[60vh] overflow-y-auto pr-2">
              {activeTab === 'privacy' ? <PrivacyPolicyContent /> : <TermsOfServiceContent />}
            </div>
          </div>

          {/* Footer */}
          <div className="border-t border-slate-200 dark:border-[#303030] px-6 sm:px-8 py-5">
            <div className="flex items-center justify-between text-sm text-slate-500 dark:text-[#888888]">
              <p>Sprintro v{packageJson.version}</p>
              <Link href="/" className="hover:text-slate-900 dark:hover:text-white transition-colors">
                Back to Home
              </Link>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
