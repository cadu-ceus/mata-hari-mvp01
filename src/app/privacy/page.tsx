import Link from "next/link";
import { Logo } from "@/components/logo";
import { PrototypeBanner } from "@/components/prototype-banner";

export const metadata = { title: "Privacy policy" };

/** Keep this page true: update it, and the date, whenever the app stores or shares something new. */
const UPDATED = "January 2, 2027";
const OPERATOR = "Minokawa";
const CONTACT = "admin@mataharihq.com";

const Mail = () => (
  <a href={`mailto:${CONTACT}`} className="font-medium text-brand hover:underline">
    {CONTACT}
  </a>
);

const SECTIONS: { title: string; body: React.ReactNode }[] = [
  {
    title: "Who we are",
    body: (
      <p>
        Mata Hari is a campaign administration platform. It is run by {OPERATOR}, the company that decides how your details are
        used.
        Write to <Mail /> about anything on this page.
      </p>
    ),
  },
  {
    title: "What we collect",
    body: (
      <>
        <ul>
          <li>
            <b>From Google, when you continue with Google:</b> your name, your Gmail address and Google&rsquo;s ID number
            for your account.
          </li>
          <li>
            <b>From you, when you sign up:</b> your first and last name, your team, who asked you to sign up, and when you
            agreed to this use of your details.
          </li>
          <li>
            <b>When you use your account:</b> your role and campaigns, when you last logged in, your login code setup
            (stored encrypted), and a record of the actions you take.
          </li>
        </ul>
        <p>
          We never see your Google password. We cannot read your Gmail messages, contacts or files, because we do not ask
          Google for them.
        </p>
      </>
    ),
  },
  {
    title: "Why we use it",
    body: (
      <>
        <ul>
          <li>To check who is asking for an account, and to approve or decline the request.</li>
          <li>To log you in and keep your account secure.</li>
          <li>To show you only the campaigns and pages your role allows.</li>
          <li>To keep a record of who did what, so mistakes and misuse can be traced.</li>
        </ul>
        <p>
          We use your details because you agreed when you signed up, and because we need them to run and protect your
          account. We do not sell them, use them for advertising, or use them to train AI models.
        </p>
      </>
    ),
  },
  {
    title: "Who can see it",
    body: (
      <>
        <ul>
          <li>
            <b>Administrators</b> see your sign-up request and your account.
          </li>
          <li>
            <b>People with access to the same campaign</b> may see your name next to work you did there.
          </li>
          <li>
            <b>Companies that run the service for us:</b> Google (login), Vercel (website) and Supabase (database). The
            website and database run in Singapore. These companies may also process data in other countries, and may keep
            technical logs such as your IP address.
          </li>
        </ul>
        <p>We share your details with anyone else only if the law requires it.</p>
      </>
    ),
  },
  {
    title: "Cookies",
    body: (
      <p>
        We use only the cookies needed to log you in. They expire within 8 hours. We use no advertising or tracking
        cookies.
      </p>
    ),
  },
  {
    title: "How long we keep it",
    body: (
      <p>
        We keep your details while you have an account or a request with us. Nothing is deleted automatically yet, so write
        to us if you want your details removed. We may need to keep the record of past actions for security or legal
        reasons, and we will tell you if that is the case.
      </p>
    ),
  },
  {
    title: "Your rights",
    body: (
      <>
        <p>Under the Philippine Data Privacy Act of 2012 (Republic Act No. 10173), you may ask us to:</p>
        <ul>
          <li>tell you what we hold about you and how we use it, and give you a copy;</li>
          <li>correct anything that is wrong;</li>
          <li>stop using your details, or block or delete them. We may then have to close your account.</li>
        </ul>
        <p>
          Write to <Mail /> to use these rights. You may also claim compensation for damage caused by wrong or misused
          data, and complain to the{" "}
          <a href="https://privacy.gov.ph" className="font-medium text-brand hover:underline">
            National Privacy Commission
          </a>
          . You can remove Mata Hari&rsquo;s access at any time in your{" "}
          <a href="https://myaccount.google.com/connections" className="font-medium text-brand hover:underline">
            Google Account
          </a>
          .
        </p>
      </>
    ),
  },
  {
    title: "Changes",
    body: <p>If this policy changes, we will update this page and the date at the top.</p>,
  },
];

export default function PrivacyPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <PrototypeBanner />
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-10 sm:px-8">
        <div className="mb-10 flex items-center justify-between gap-4">
          <Logo />
          <Link href="/login" className="text-sm font-medium text-brand hover:underline">
            Log in
          </Link>
        </div>
        <h1 className="text-[28px] font-semibold leading-tight tracking-tight">Privacy policy</h1>
        <p className="mt-2 text-sm text-muted">Last updated {UPDATED}</p>
        <div className="mt-8 flex flex-col gap-8">
          {SECTIONS.map((s) => (
            <section key={s.title}>
              <h2 className="text-lg font-semibold tracking-tight">{s.title}</h2>
              <div className="mt-2 flex flex-col gap-3 text-pretty text-[15px] leading-relaxed [&_li]:mt-1.5 [&_ul]:list-disc [&_ul]:pl-5">
                {s.body}
              </div>
            </section>
          ))}
        </div>
      </main>
    </div>
  );
}
