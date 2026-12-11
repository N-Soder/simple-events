import { FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Check, Mail } from "lucide-react";
import AppHeader from "@/components/AppHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useEmailConfig } from "@/hooks/use-email-config";
import { SITE_NAME, usePageTitle } from "@/hooks/use-page-title";
import { REPO_URL } from "@/lib/links";
import { getMyEvents } from "@/lib/myEvents";

const REASSURANCES = ["Guests only need the link", "Nothing to install", "Deleted 90 days after the event"];

const STEPS = [
  ["Add the details", "A date is enough to begin. Add a place, photo, password or bring list only if you need them."],
  ["Send one link", "The page carries the plan. No app to download and no account to explain."],
  ["Get clear replies", "Guests reply by name and can change their answer later from their own link."],
];

const LandingPage = () => {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [savedCount] = useState(() => getMyEvents().length);
  const { emailEnabled } = useEmailConfig();
  usePageTitle(SITE_NAME);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    navigate(trimmed ? `/create?name=${encodeURIComponent(trimmed)}` : "/create");
  };

  return (
    <main id="main-content" className="flex min-h-[100dvh] flex-col bg-background">
      <AppHeader showMyEvents={savedCount > 0} showGitHub measure="wide" />

      <section className="mx-auto w-full max-w-6xl px-4 pb-16 pt-14 text-center sm:px-6 sm:pb-20 sm:pt-24">
        <h1 id="landing-question" className="type-display mx-auto max-w-[13ch]">
          What are you planning?
        </h1>
        <p className="type-body mx-auto mt-6 max-w-[34ch] text-muted-foreground">
          One private page for the details, the RSVPs and who’s bringing what.
        </p>

        <form onSubmit={handleSubmit} className="mx-auto mt-9 max-w-xl" aria-labelledby="landing-question">
          <div className="flex flex-col gap-2.5 sm:flex-row">
            <Input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Midsommar Party"
              aria-label="Event name"
              maxLength={200}
              className="h-14 bg-card px-4 sm:flex-1 md:text-base"
            />
            <Button type="submit" size="lg" className="h-14 px-6 text-base">
              Start your event
              <ArrowRight aria-hidden="true" />
            </Button>
          </div>
        </form>

        <ul className="mt-6 flex flex-col items-center gap-x-7 gap-y-2 text-sm text-muted-foreground sm:flex-row sm:flex-wrap sm:justify-center sm:text-base">
          {REASSURANCES.map((text) => (
            <li key={text} className="flex items-center gap-2">
              <Check className="h-4 w-4 text-primary" aria-hidden="true" />
              {text}
            </li>
          ))}
        </ul>

        {savedCount > 0 && (
          <Link
            to="/my-events"
            className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-sm text-sm font-medium text-foreground underline decoration-border underline-offset-4 transition-colors hover:decoration-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Continue with your {savedCount} saved event{savedCount === 1 ? "" : "s"}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        )}
      </section>

      <section className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        <div className="border-t border-border/80 py-12 sm:py-16">
          <div className="grid gap-8 sm:grid-cols-3 sm:gap-10">
            {STEPS.map(([title, copy]) => (
              <div key={title}>
                <h2 className="type-section">{title}</h2>
                <p className="type-body mt-1.5 text-muted-foreground">{copy}</p>
              </div>
            ))}
          </div>

          {/* Only promised where this deployment can actually send email. */}
          {emailEnabled && (
            <p className="mt-10 flex items-start gap-3.5 rounded-lg bg-secondary px-5 py-4 leading-7 text-muted-foreground sm:mt-12 sm:items-center">
              <Mail className="mt-1 h-5 w-5 shrink-0 text-primary sm:mt-0" aria-hidden="true" />
              <span>
                <span className="font-semibold text-foreground">Want a copy of your links?</span> Hosts and guests can
                have them emailed. The address is used once and never stored.
              </span>
            </p>
          )}
        </div>
      </section>

      <footer className="mx-auto mt-auto flex w-full max-w-6xl flex-col gap-3 px-4 py-3 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-end sm:px-6">
        <div className="flex flex-wrap gap-x-5">
          <Link className="inline-flex min-h-11 items-center hover:text-foreground" to="/privacy">Privacy</Link>
          <a className="inline-flex min-h-11 items-center hover:text-foreground" href={REPO_URL} target="_blank" rel="noopener noreferrer">GitHub</a>
          <a className="inline-flex min-h-11 items-center hover:text-foreground" href="https://soderholm.app/" target="_blank" rel="noopener noreferrer">More projects</a>
        </div>
      </footer>
    </main>
  );
};

export default LandingPage;
