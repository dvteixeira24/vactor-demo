import type { Metadata } from "next";
import Link from "next/link";
import { LegalDocument } from "@/components/layout/LegalDocument";

export const metadata: Metadata = { title: "Terms of Service" };

export default function TermsPage() {
  return (
    <LegalDocument title="Terms of Service">
      <section>
        <h2>About Vactor and your account</h2>
        <p>
          Vactor is a South African voice-acting marketplace where actors can publish portfolios and
          demo clips, and members can post jobs and submit offers. By creating an account, you agree
          to these terms. Our <Link href="/privacy">Privacy Policy</Link> explains how we handle personal information.
        </p>
        <p>
          You must be at least 18 to create or use an account. We do not knowingly allow anyone under 18
          to have an account. If you believe someone under 18 has an account, report it to{" "}
          <a href="mailto:admin@d99.xyz">admin@d99.xyz</a>. Give accurate and current information, use an
          email address you control and keep your sign-in details secure. If you act for someone else, you
          must have authority to do so.
        </p>
      </section>

      <section>
        <h2>Acceptable use</h2>
        <p>Use Vactor lawfully and respect other people and their rights. You must not:</p>
        <ul>
          <li>Impersonate anyone, misrepresent your work or authority, post fake jobs or offers, or use Vactor for fraud, spam or phishing.</li>
          <li>Post illegal, threatening, harassing, hateful or exploitative material, or disclose someone’s private information without permission.</li>
          <li>Upload material that infringes copyright, performers’ rights, privacy or other rights, or share recordings you are not authorised to publish.</li>
          <li>Distribute malware, access another person’s account without permission, bypass access or upload limits, scrape personal information without permission, or interfere with the service.</li>
        </ul>
      </section>

      <section>
        <h2>Your content and permission to use it</h2>
        <p>
          You retain ownership of your content. You grant Vactor a non-exclusive, worldwide, royalty-free
          licence to host, store, reproduce as technically necessary, encode audio to Ogg Opus, generate and
          display waveforms, stream audio, display your content and back up uploads. This licence is only
          for operating and protecting the service, including using service providers for those purposes.
          Vactor makes content available to others according to your publication choices and the relevant feature.
        </p>
        <p>
          This licence ends when the content is removed from the live service, except as needed for queued
          deletion, backup rotation or a legal obligation. Published profiles and ready clips can be viewed or
          streamed by anyone; unpublishing does not recall copies others already hold.
        </p>
        <p>
          You warrant that you own or have permission to use and license everything you submit, including
          any script, music, performance and recording in an audio upload. You also warrant that you have the
          consent of each identifiable person in the recording for the use you choose, including public
          streaming if you publish it, and any other permissions required by law.
        </p>
      </section>

      <section>
        <h2>Reports and takedowns</h2>
        <p>
          Email <a href="mailto:admin@d99.xyz">admin@d99.xyz</a> to report a rights violation, unsafe content
          or misuse. Include the page or clip link, what happened and, for a rights claim, enough information
          to identify the work and your authority to report it. We may restrict or remove content while reviewing
          a report, or when it violates these terms or the law.
        </p>
      </section>

      <section>
        <h2>Jobs, offers and off-platform agreements</h2>
        <p>
          Vactor gives members a place to list jobs and send offers. We do not handle payments, hold money,
          employ actors or become a party to agreements between members. We do not guarantee work, an offer,
          payment, or another member’s identity, qualifications or performance. Verify whom you deal with and
          agree on scope, fees, usage rights and delivery directly. Off-platform dealings are at the parties’ own
          risk, subject to the rights and liabilities that the law preserves.
        </p>
      </section>

      <section>
        <h2>Platform intellectual property</h2>
        <p>
          Vactor and its licensors retain their rights in the platform, branding and other materials they
          provide. These terms do not transfer those rights or grant permission to use another member’s
          content beyond what the law or the rights holder allows. Separate licences for third-party software
          and materials continue to apply.
        </p>
      </section>

      <section>
        <h2>Suspension, termination and deletion</h2>
        <p>
          We may restrict, suspend or terminate access if you materially breach these terms, or if necessary
          to address fraud, security risks, harm to others or a legal requirement. We may act immediately when
          necessary to protect people or the service or to comply with law. Contact us if you believe we made
          a mistake.
        </p>
        <p>
          You can stop using Vactor at any time and delete your account in <Link href="/dashboard/settings">Settings</Link>.
          Deletion removes your live profile, clips, jobs and offers you sent, as well as offers on your jobs.
          The <Link href="/privacy">Privacy Policy</Link> explains what happens to media, backups and other records.
          Deleting your account does not end an agreement you made with another person.
        </p>
      </section>

      <section>
        <h2>Service availability and liability</h2>
        <p>
          The service may be interrupted, and we cannot guarantee that member listings or uploads are
          accurate, complete or available at all times. To the extent permitted by law, Vactor is not liable
          for indirect or consequential losses from use of the service or losses caused by your agreement
          or dispute with another member.
        </p>
        <p>
          <strong>Nothing in these terms excludes or limits liability for fraud, wilful misconduct or gross
          negligence, or any liability, consumer right, guarantee or remedy that cannot lawfully be excluded
          or limited.</strong> This includes rights and remedies under South Africa’s Consumer Protection Act
          where it applies.
        </p>
      </section>

      <section>
        <h2>Governing law</h2>
        <p>
          South African law governs these terms. This does not take away any mandatory protections or
          rights to bring a claim that apply to you under applicable law.
        </p>
      </section>

      <section>
        <h2>Changes and contact</h2>
        <p>
          We will post updated terms here with their effective date. We will give notice of material changes
          and obtain agreement where required by law. For questions or notices, email{" "}
          <a href="mailto:admin@d99.xyz">admin@d99.xyz</a>.
        </p>
      </section>
    </LegalDocument>
  );
}
