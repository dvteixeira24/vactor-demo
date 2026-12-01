import type { Metadata } from "next";
import Link from "next/link";
import { LegalDocument } from "@/components/layout/LegalDocument";

export const metadata: Metadata = { title: "Privacy Policy" };

export default function PrivacyPage() {
  return (
    <LegalDocument title="Privacy Policy">
      <section>
        <h2>Who we are</h2>
        <p>
          Vactor is a voice-acting marketplace established and hosted in South Africa. Vactor is the
          responsible party under South Africa’s Protection of Personal Information Act (POPIA) and
          the controller where the EU or UK GDPR applies. Contact us at{" "}
          <a href="mailto:admin@d99.xyz">admin@d99.xyz</a> for privacy questions or requests.
        </p>
      </section>

      <section>
        <h2>What we collect and why</h2>
        <ul>
          <li><strong>Account and email:</strong> We use the name, email address and password you provide to create and authenticate your account. We store a password hash, account identifiers, verification status and timestamps. We send verification and password-reset links to confirm your address or restore access. An account requires these details and a verified email address; you can browse public pages without an account.</li>
          <li><strong>Sessions and security:</strong> We store a session token, account identifier, session timestamps and expiry, and, when available, your IP address and browser user agent. We use this information to keep you signed in and protect accounts. Authentication rate limits record request keys based on IP address and route, counts and last-request times to limit abuse.</li>
          <li><strong>Profiles:</strong> We store your profile handle, display name, tagline, biography, location, avatar and cover images, languages, accent, voice tags, website, experience and publication setting when you use the portfolio features. These details let you build a portfolio and help people find voice talent when you publish it.</li>
          <li><strong>Audio and plays:</strong> We process uploaded recordings to create Ogg Opus audio for streaming. We store the encoded clip, the title, description, category and tags you enter, and technical details such as duration, size, format, processing status and waveform data. Upload-attempt records support limits, retries and cleanup. We record a clip ID, account ID and timestamp when a signed-in play is first counted, so repeats do not inflate the public count. We do not show who played a clip; signed-out plays do not count.</li>
          <li><strong>Jobs and offers:</strong> We store job details you submit, including client name, description, category, tags, rates or budget, currency, work setting, deadline and posting status. We store offers linked to the sender and job, with the rate, currency, optional note and submission and read information. We use these records to show open roles, deliver offers to job owners and let both parties manage their activity. We send job owners a notice for new offers.</li>
          <li><strong>Contact:</strong> If you email us, we use your address, message and any information you include to respond, investigate reports and handle requests.</li>
        </ul>
      </section>

      <section>
        <h2>Our grounds for processing under POPIA</h2>
        <p>
          We process account details, sign-in sessions, verification and recovery email, draft portfolios,
          uploads, jobs and offers as needed to provide the services you request and perform our agreement with you.
          We rely on your choice to publish for consent to make your profile and its media public. You can
          unpublish it in your dashboard. Posting a job or submitting an offer directs us to share it as described below.
        </p>
        <p>
          We rely on legitimate interests to keep the site secure, limit abuse, count unique plays,
          maintain recovery backups and handle reports or disputes. We also process information when
          necessary to comply with a legal obligation, including responding to applicable privacy requests.
        </p>
      </section>

      <section>
        <h2>What other people can see</h2>
        <p>
          <strong>Published profiles, their images and ready demo clips are public.</strong> Anyone can
          view the profile and listen to its ready clips without signing in, including clips that become ready
          while the profile is published. Draft profiles, their images and ready clips are otherwise available
          through the site only to the owner. Unpublishing stops public access through Vactor, but does not
          recall previously cached, downloaded or shared copies. Only publish material you want others to see or hear.
        </p>
        <p>
          Open job posts are public, including the client name and other details you put in the listing.
          Closed or expired jobs leave public view. Offers are not public: the sender can see their own offer,
          and the job owner can see the offer and the sender’s identity even if the sender’s profile is unpublished.
          The new-offer email to the job owner includes the sender’s account name, job title, rate and a link to the inbox.
          Account email addresses, password hashes and session records are not displayed on public pages.
          Avoid putting private contact details or other sensitive information in public fields or recordings.
        </p>
      </section>

      <section>
        <h2>Service providers and international transfers</h2>
        <ul>
          <li><strong>Hosting:</strong> Our South African VPS hosts the application, live database, media files and local backups.</li>
          <li><strong>Cloudflare:</strong> Its proxy handles requests to the site, including IP addresses and web traffic. Cloudflare R2 stores off-site copies of the database and media for recovery.</li>
          <li><strong>Resend:</strong> Our email delivery provider receives recipient addresses and the contents of verification, password-reset and new-offer emails to deliver them.</li>
        </ul>
        <p>
          Information may be processed outside South Africa through these providers. A transfer to a foreign
          recipient must meet POPIA section 72. The safeguard under section 72(1)(a) is adequate protection
          under a law, binding corporate rules or a binding agreement, including protection for onward
          transfers. Where that safeguard does not apply, a transfer must have another basis permitted by
          section 72, such as specific consent or necessity to perform a contract with you where the statutory
          conditions are met. Contact us for details about a transfer or its safeguards. We may also disclose
          information when the law requires it.
        </p>
      </section>

      <section>
        <h2>Retention and account deletion</h2>
        <ul>
          <li><strong>Accounts, profiles and media:</strong> We keep account and profile records while your account exists. Unpublishing hides your portfolio rather than deleting it. Clips stay on the live service until deleted, replaced or removed with your account. Original audio is processed in temporary files; the encoded version is what we keep for playback. Failed upload attempts can be removed by routine cleanup after seven days; queued file removals may be retried later.</li>
          <li><strong>Jobs, offers and plays:</strong> Closing a job or passing its deadline does not delete it or its offers. Job and offer records remain until removed with the relevant account or job. Individual play records are removed with the clip or listener’s account; the aggregate count on a surviving clip may still include past plays.</li>
          <li><strong>Sessions, verification and security:</strong> Sign-in sessions normally expire after seven days and can renew with use. Verification links expire after one hour and password-reset links after 30 minutes. Link or session expiry ends its use; it does not necessarily delete the underlying record immediately. Standalone verification and rate-limit records are outside the account-deletion process.</li>
          <li><strong>Email:</strong> Link expiry does not remove delivered emails. Copies may remain in recipients’ mailboxes and in email delivery records. We keep correspondence as needed to handle the issue and meet applicable legal obligations.</li>
          <li><strong>Backups:</strong> The database and media are backed up daily. The daily retention schedule is seven days for local and Cloudflare R2 backups; R2 also keeps Monday weekly backups on a 28-day schedule. Data deleted from the live service can remain in snapshots until rotation, and failed backup or cleanup runs can delay removal.</li>
        </ul>
        <p>
          Signed-in users can delete their account in <Link href="/dashboard/settings">Settings</Link>.
          This removes the live account, credentials, sessions, profile, demo clips, linked upload attempts,
          jobs you posted, offers on those jobs, offers you sent and your individual play records. Vactor
          also attempts to remove the referenced media files. Deletion does not erase already-delivered emails,
          backup copies waiting to rotate, or copies held outside Vactor.
        </p>
      </section>

      <section>
        <h2>Security and cookies</h2>
        <p>
          We use HTTPS, password hashing, email verification, access checks for private areas and backups
          to protect the service and its data. No online service can guarantee absolute security.
        </p>
        <p>
          Vactor uses an essential sign-in session cookie to keep you signed in. Vactor does not use
          advertising, analytics or tracking cookies, so there is no cookie consent banner for the application.
          If you block the session cookie, sign-in will not work.
        </p>
      </section>

      <section>
        <h2>Your rights under POPIA</h2>
        <p>
          You can ask whether we hold personal information about you and request access to it. You can
          ask us to correct or delete information and object to processing where POPIA permits. You can
          withdraw consent for future processing based on consent. Email{" "}
          <a href="mailto:admin@d99.xyz">admin@d99.xyz</a> to exercise these rights. We may ask for information
          to verify your identity. You can also complain to the{" "}
          <a href="https://inforegulator.org.za/complaints/">Information Regulator of South Africa</a>.
        </p>
      </section>

      <section>
        <h2>EU and UK visitors</h2>
        <p>
          Where the EU GDPR or UK GDPR applies, the grounds above correspond to performance of a contract
          or steps you request before entering it for the account and marketplace features (Article 6(1)(b)),
          consent for optional publication of your profile and media (Article 6(1)(a)), legitimate interests
          for security, abuse prevention, play counting, backups and handling reports or disputes (Article 6(1)(f)),
          and legal obligation where required (Article 6(1)(c)).
        </p>
        <p>
          The service is hosted in South Africa. Restricted transfers under the EU or UK GDPR must meet
          Chapter V requirements. Where there is no applicable adequacy decision or regulation, appropriate
          safeguards may include EU standard contractual clauses or, for UK transfers, the UK International
          Data Transfer Agreement or UK Addendum. An exception can apply only if its legal conditions are met.
          You can ask us about the basis for a transfer and how to obtain a copy of applicable safeguards.
        </p>
        <p>
          Subject to the conditions in the applicable law, you can request access, correction, erasure,
          restriction or portability, object to processing based on legitimate interests, and withdraw consent
          without affecting processing before withdrawal. Use the email address above. You can complain to your{" "}
          <a href="https://www.edpb.europa.eu/about-edpb/about-edpb/members_en">EU supervisory authority</a>{" "}
          (for example, where you live or work) or, in the UK, the{" "}
          <a href="https://ico.org.uk/make-a-complaint/">Information Commissioner’s Office</a>.
        </p>
      </section>

      <section>
        <h2>Children</h2>
        <p>
          Vactor accounts are for people aged 16 and over. If you are under 18, any permission required
          by applicable law from a parent, guardian or other competent person must be in place before you
          use an account or provide personal information. Contact us if a child’s information has been
          provided without the required permission.
        </p>
      </section>

      <section>
        <h2>Changes to this policy</h2>
        <p>We will post updates on this page with the new effective date and give any notice required by law.</p>
      </section>
    </LegalDocument>
  );
}
