import { useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import AppHeader from "@/components/AppHeader";
import EventForm from "@/components/EventForm";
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
import { DOCKED_SPACE, emptyEventForm, type EventFormOutput } from "@/lib/eventForm";
import { cn } from "@/lib/utils";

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
      <div className={cn("page-working pt-10 sm:py-14", DOCKED_SPACE)}>
        <h1 className="type-title mb-8">New event</h1>

        <EventForm
          state={formState}
          onSubmit={onSubmit}
          submit={{ label: "Create event", busyLabel: "Creating your event…", busy: isSubmitting }}
          email={emailEnabled && turnstileSiteKey ? { ref: emailRef, siteKey: turnstileSiteKey } : undefined}
        >
          <p>You’ll get one guest link to share and one private link for managing replies.</p>
          <p>Events, replies and photos are deleted {RETENTION_DAYS} days after the event date.</p>
        </EventForm>
      </div>
    </main>
  );
};

export default Index;
