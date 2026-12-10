import { useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import AppHeader from "@/components/AppHeader";
import EventForm from "@/components/EventForm";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { usePageTitle, withSiteName } from "@/hooks/use-page-title";
import { useEventForm } from "@/hooks/use-event-form";
import { adminTokenHash } from "@/lib/adminToken";
import { createEvent, uploadBanner } from "@/lib/api";
import { RETENTION_DAYS, saveMyEvent } from "@/lib/myEvents";
import { normalizeUrl } from "@/lib/url";
import type { EmailFieldHandle } from "@/components/EmailField";
import { useEmailConfig } from "@/hooks/use-email-config";
import { rememberEmailNotice } from "@/lib/email";
import { emptyEventForm, type EventFormOutput } from "@/lib/eventForm";

const Index = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  usePageTitle(withSiteName("New event"));
  const [isSubmitting, setIsSubmitting] = useState(false);
  const emailRef = useRef<EmailFieldHandle>(null);
  const { emailEnabled, turnstileSiteKey } = useEmailConfig();

  // The landing page hands the event name over in the query string, so a host
  // who typed it there doesn't have to type it again.
  const [searchParams] = useSearchParams();
  const [presetName] = useState(() => (searchParams.get("name") ?? "").trim().slice(0, 200));

  const formState = useEventForm(emptyEventForm({ name: presetName }));

  const onSubmit = async (data: EventFormOutput) => {
    const hostEmail = emailEnabled ? data.email : "";
    setIsSubmitting(true);
    try {
      // First, so a failed bot check doesn't leave an uploaded banner behind.
      const turnstile_token = hostEmail ? await emailRef.current?.getToken() : undefined;

      // A preset is already a file on our own origin, so it only needs its path
      // writing through. Only a host's own photo has to be uploaded first.
      let banner_url: string | undefined;
      if (data.banner?.kind === "file") {
        banner_url = await uploadBanner(data.banner.file);
      } else if (data.banner?.kind === "preset") {
        banner_url = data.banner.url;
      }

      const password = data.require_password ? data.password : undefined;

      const result = await createEvent({
        name: data.name,
        description: data.description || undefined,
        event_date: data.event_date,
        event_time: data.event_time || undefined,
        event_end_time: data.event_time ? data.event_end_time || undefined : undefined,
        timezone: data.event_time ? data.timezone : undefined,
        location: data.location || undefined,
        location_url: normalizeUrl(data.location_url) || undefined,
        password,
        guest_visibility: data.guest_visibility,
        bring_list_enabled: data.bring_list_enabled,
        banner_url,
        bring_items: data.bring_list_enabled ? data.bring_items : [],
        bring_list_message: data.bring_list_enabled ? data.bring_list_message : undefined,
        bring_list_mode: data.bring_list_enabled ? data.bring_list_mode : undefined,
        email: hostEmail || undefined,
        turnstile_token,
      });

      // Remember the event on this device so the admin link is recoverable if
      // the host closes the tab without copying it.
      const guestLink = `${window.location.origin}/event/${result.id}`;
      saveMyEvent({
        id: result.id,
        name: data.name,
        event_date: data.event_date,
        admin_token: result.admin_token,
        guest_link: password && data.embed_password ? `${guestLink}#${password}` : guestLink,
      });

      // The password goes to the next page in router state rather than the
      // URL, so it doesn't end up in browser history or server logs.
      // The admin token is in the fragment, which is never sent to a server.
      const createdParams = new URLSearchParams({ id: result.id });
      // The email address is handed over in memory instead. Router state is
      // saved in the browser's history entry, and the address is not to be
      // stored anywhere.
      rememberEmailNotice(result.id, hostEmail && result.email ? { address: hostEmail, status: result.email } : null);
      navigate(`/created?${createdParams.toString()}${adminTokenHash(result.admin_token)}`, {
        state: password ? { password, embed: data.embed_password } : null,
      });
    } catch (err: unknown) {
      // A bot-check token only works once, so get a new one for the retry.
      emailRef.current?.reset();
      const message = err instanceof Error ? err.message : "Check your connection and try again.";
      toast({ title: "Couldn't create the event", description: message, variant: "destructive" });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main id="main-content" className="page-texture min-h-[100dvh] bg-background">
      <AppHeader backTo="/" backLabel="Home" showMyEvents measure="working" />
      <div className="page-working py-10 sm:py-14">
        <header className="mb-8">
          <p className="eyebrow">New event</p>
          <h1 className="type-title mt-4">Start with the plan.</h1>
          <p className="mt-4 leading-7 text-muted-foreground">
            Enter the main details, then add a banner photo, privacy settings, and other useful extras.
            You’ll get one guest link to share and one private link for managing replies.
          </p>
        </header>

        <EventForm
          state={formState}
          mode="create"
          onSubmit={onSubmit}
          email={emailEnabled && turnstileSiteKey ? { ref: emailRef, siteKey: turnstileSiteKey } : undefined}
          className="min-w-0 space-y-5 pb-24 sm:pb-0"
        >
          <div className="sticky bottom-[calc(env(safe-area-inset-bottom)+0.75rem)] z-20 rounded-lg border border-border bg-background/90 p-3 shadow-lg backdrop-blur-md sm:static sm:z-auto sm:flex sm:items-center sm:justify-between sm:gap-6 sm:bg-background sm:shadow-sm sm:backdrop-blur-none">
            <p className="hidden text-sm text-muted-foreground sm:block">You can change every detail later.</p>
            <Button type="submit" size="lg" disabled={isSubmitting} className="w-full px-8 sm:w-auto">
              {isSubmitting ? "Creating your event…" : "Create event"}
            </Button>
          </div>
          <p className="text-center text-xs text-muted-foreground">
            Events, replies and banners are deleted {RETENTION_DAYS} days after the event date.
          </p>
        </EventForm>
      </div>
    </main>
  );
};

export default Index;
