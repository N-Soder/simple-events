import { useLocation, useSearchParams, Link as RouterLink } from "react-router-dom";
import { ArrowRight, CircleCheck, ExternalLink, LockKeyhole } from "lucide-react";
import AppHeader from "@/components/AppHeader";
import Section from "@/components/Section";
import { Button } from "@/components/ui/button";
import CopyButton from "@/components/CopyButton";
import ShareButton from "@/components/ShareButton";
import { adminPath, useAdminToken } from "@/lib/adminToken";
import { usePageTitle, withSiteName } from "@/hooks/use-page-title";
import { emailNoticeFor } from "@/lib/email";
import { RETENTION_DAYS } from "@/lib/myEvents";

const EventCreated = () => {
  const [params] = useSearchParams();
  const eventId = params.get("id");
  const { token: adminToken } = useAdminToken(eventId ?? "");
  // Handed over in router state by CreateEvent, never in the URL.
  const { password, embed } = (useLocation().state ?? {}) as { password?: string; embed?: boolean };
  // Held in memory by CreateEvent, so it is gone after a reload.
  const email = eventId ? emailNoticeFor(eventId) : null;
  usePageTitle(withSiteName("Event created"));

  if (!eventId || !adminToken) {
    return (
      <main id="main-content" className="page-texture min-h-[100dvh] bg-background">
        <AppHeader />
        <div className="page-reading py-16">
          <h1 className="type-title">This link is incomplete</h1>
          <p className="mt-3 text-muted-foreground">Return home to create a new event.</p>
          <Button asChild className="mt-6"><RouterLink to="/">Return home</RouterLink></Button>
        </div>
      </main>
    );
  }

  const baseGuestLink = `${window.location.origin}/event/${eventId}`;
  const guestLink = password && embed ? `${baseGuestLink}#${password}` : baseGuestLink;
  const adminLink = `${window.location.origin}${adminPath(eventId, adminToken)}`;

  const guestDescription = !password
    ? "Anyone you send this link to can open the event."
    : embed
      ? "The password is already in this link, so guests can open it directly."
      : `Guests will enter “${password}” after opening the link.`;

  return (
    <main id="main-content" className="page-texture min-h-[100dvh] bg-background">
      <AppHeader />
      <div className="page-reading py-10 sm:py-14">
        <h1 className="type-title flex items-start gap-2.5">
          <CircleCheck className="mt-1.5 h-7 w-7 shrink-0 text-primary sm:mt-2 sm:h-8 sm:w-8" aria-hidden="true" />
          <span>Your event is ready</span>
        </h1>
        {email && (
          <p role="status" className="mt-5 rounded-md bg-muted px-4 py-3 type-support">
            {email.status === "sent"
              ? <>We’ve emailed these links to <span className="font-medium">{email.address}</span>.</>
              : "We couldn’t send the email. Copy the links below instead."}
          </p>
        )}

        {/* The guest link is the one thing to do on this page, so it is plain
            and first; the admin link is boxed and quieter, its warning carried
            by the words rather than by colour. */}
        <section aria-labelledby="guest-link-heading" className="mt-8">
          <h2 id="guest-link-heading" className="type-section">Guest link</h2>
          <p className="mt-1 type-support text-muted-foreground">{guestDescription}</p>
          <p className="mt-4 break-all rounded-md bg-muted px-4 py-3 text-sm">{guestLink}</p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <CopyButton
              value={guestLink}
              label="Copy guest link"
              showLabel
              variant="default"
              size="lg"
              successMessage={null}
              className="w-full sm:flex-1"
            />
            <ShareButton url={guestLink} size="lg" className="w-full sm:w-auto" />
          </div>
          <RouterLink
            to={`/event/${eventId}`}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-2 inline-flex min-h-11 items-center gap-1.5 rounded-sm text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Preview the guest page <ExternalLink className="h-4 w-4" aria-hidden="true" />
          </RouterLink>
        </section>

        <Section
          variant="boxed"
          titleId="admin-link-heading"
          className="mt-8"
          title={<span className="flex items-center gap-2"><LockKeyhole className="h-4 w-4 shrink-0" aria-hidden="true" />Your admin link</span>}
          description="Keep this private. Anyone with this link can edit the event and see every RSVP. There is no account recovery if you lose it."
        >
          <p className="break-all rounded-md bg-muted px-4 py-3 text-sm">{adminLink}</p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <CopyButton value={adminLink} label="Copy admin link" showLabel successMessage={null} />
            <Button asChild variant="outline">
              <RouterLink to={adminPath(eventId, adminToken)}>Open dashboard <ArrowRight aria-hidden="true" /></RouterLink>
            </Button>
          </div>
        </Section>

        <div className="mt-8 space-y-2 type-support text-muted-foreground">
          <p>Both links are saved under <RouterLink to="/my-events" className="font-medium text-foreground underline underline-offset-2">Your events</RouterLink> on this device only.</p>
          <p>Events and guest data are automatically deleted {RETENTION_DAYS} days after the event date.</p>
        </div>

        <div className="mt-8 border-t border-border pt-4">
          <Button variant="ghost" asChild className="-ml-4 text-muted-foreground hover:text-foreground">
            <RouterLink to="/create">Create another event <ArrowRight aria-hidden="true" /></RouterLink>
          </Button>
        </div>
      </div>
    </main>
  );
};

export default EventCreated;
