import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import type { FieldErrors } from "react-hook-form";
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarDays,
  Clock,
  MapPin,
  Save,
  Shield,
  Trash2,
} from "lucide-react";

import AddToCalendarButton from "@/components/AddToCalendarButton";
import type { BringItem } from "@/components/BringListSection";
import CopyButton, { CopyableLink } from "@/components/CopyButton";
import EventForm from "@/components/EventForm";
import AppHeader from "@/components/AppHeader";
import Section from "@/components/Section";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { usePageTitle, withSiteName } from "@/hooks/use-page-title";
import { useEventForm } from "@/hooks/use-event-form";
import { adminPath, useAdminToken } from "@/lib/adminToken";
import {
  adminAddBringItem,
  adminDeleteBringItem,
  adminDeleteEvent,
  adminDeleteRsvp,
  ApiError,
  getAdminEvent,
  updateEvent,
  uploadBanner,
} from "@/lib/api";
import { FIXED_SLOT_MESSAGE, OPEN_LIST_MESSAGE } from "@/lib/bringList";
import { formatEventDate } from "@/lib/eventDate";
import { emptyEventForm, type EventFormOutput, type EventFormValues } from "@/lib/eventForm";
import { getMyEvent, removeMyEvent, RETENTION_DAYS, saveMyEvent, setMyEventGuestLink } from "@/lib/myEvents";
import { formatTimeRange } from "@/lib/time";
import { detectTimeZone } from "@/lib/timezone";
import { normalizeUrl } from "@/lib/url";

interface EventData {
  event: {
    id: string;
    name: string;
    description: string | null;
    event_date: string;
    event_time: string | null;
    event_end_time: string | null;
    timezone: string | null;
    location: string | null;
    location_url: string | null;
    banner_url: string | null;
    guest_visibility: "full" | "count_only" | "hidden";
    bring_list_enabled: boolean;
    bring_list_mode: "signup" | "open";
    bring_list_message?: string | null;
    admin_token: string;
    has_password: boolean;
  };
  rsvps: Array<{
    id: string;
    guest_name: string;
    adults: number;
    kids: number;
    cancelled?: boolean;
    manage_code: string;
  }>;
  bring_items: BringItem[];
}

/** The form as the server has the event, before the host changes anything. */
function formValuesFor(event: EventData["event"]): EventFormValues {
  const mode = event.bring_list_mode ?? "open";
  return emptyEventForm({
    name: event.name,
    description: event.description || "",
    event_date: event.event_date,
    event_time: event.event_time || "",
    event_end_time: event.event_end_time || "",
    timezone: event.timezone || detectTimeZone(),
    location: event.location || "",
    location_url: event.location_url || "",
    guest_visibility: event.guest_visibility,
    banner_enabled: !!event.banner_url,
    bring_list_enabled: event.bring_list_enabled,
    bring_list_mode: mode,
    bring_list_message: event.bring_list_message || (mode === "open" ? OPEN_LIST_MESSAGE : FIXED_SLOT_MESSAGE),
    require_password: event.has_password,
    has_password: event.has_password,
    stored_date: event.event_date,
  });
}

function getExpiryDate(eventDate: string): string {
  const date = new Date(`${eventDate}T00:00:00`);
  date.setDate(date.getDate() + RETENTION_DAYS);
  const pad = (n: number) => String(n).padStart(2, "0");
  return formatEventDate(`${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`, { weekday: false });
}

/** The server's explanation of a failed request, which becomes a toast's description. */
const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : "Check your connection and try again.";

/**
 * Jump to a section without changing the URL: its fragment holds the admin
 * token, so an ordinary "#section" link would throw that away.
 */
function goToSection(sectionId: string) {
  const section = document.getElementById(sectionId);
  if (!section) return;
  section.scrollIntoView();
  // Keyboard focus moves there too, as it would with an anchor.
  section.tabIndex = -1;
  section.focus({ preventScroll: true });
}

const DashboardSkeleton = () => {
  usePageTitle(withSiteName("Dashboard"));
  return (
    <main id="main-content" className="min-h-[100dvh] bg-background" aria-busy="true" aria-label="Loading dashboard">
      <AppHeader measure="working" />
      <div className="page-working py-10 sm:py-14">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="mt-5 h-12 w-4/5" />
        <Skeleton className="mt-4 h-5 w-2/3" />
        <Skeleton className="mt-10 h-28 w-full rounded-lg" />
        <Skeleton className="mt-6 h-72 w-full rounded-lg" />
      </div>
    </main>
  );
};

const AdminPage = () => {
  const { id = "" } = useParams<{ id: string }>();
  const { token, migrating } = useAdminToken(id);
  // An old link is being rewritten in place; the page it lands on looks like this.
  if (migrating) return <DashboardSkeleton />;
  // Opening another admin link in this tab can change only the fragment, with
  // no page load. The key starts afresh, so one link never shows another's data.
  return <AdminDashboard key={`${id}#${token}`} id={id} token={token} />;
};

const AdminDashboard = ({ id, token }: { id: string; token: string }) => {
  const navigate = useNavigate();
  const { toast } = useToast();

  const [data, setData] = useState<EventData | null>(null);
  const [loading, setLoading] = useState(true);
  // Why the dashboard could not be shown: a bad link, or anything else (network,
  // server), which gets a retry instead of "this link doesn't work".
  const [loadFailure, setLoadFailure] = useState<"invalid" | "error" | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [addingItem, setAddingItem] = useState(false);
  const [deletingRsvpId, setDeletingRsvpId] = useState<string | null>(null);
  const [deletingItemId, setDeletingItemId] = useState<string | null>(null);
  const formState = useEventForm(emptyEventForm());
  const { form } = formState;
  const bringListEnabled = form.watch("bring_list_enabled");
  // "Dashboard" keeps the host's tab apart from the guest page open beside it.
  usePageTitle(data ? `${data.event.name} · Dashboard` : withSiteName("Dashboard"));

  /**
   * Fetch the dashboard. The first load fills the form from the server; later
   * refreshes (after adding an item, deleting an RSVP, and so on) only update the
   * lists and totals, so edits the host has not saved yet are left alone.
   */
  const loadData = async ({ refresh = false }: { refresh?: boolean } = {}) => {
    if (!id || !token) {
      setLoadFailure("invalid");
      setLoading(false);
      return;
    }
    if (!refresh) setLoading(true);
    try {
      const result = await getAdminEvent(id, token) as EventData;
      setData(result);
      setLoadFailure(null);
      if (refresh) return;
      form.reset(formValuesFor(result.event));
      saveMyEvent({
        id: result.event.id,
        name: result.event.name,
        event_date: result.event.event_date,
        admin_token: token,
        guest_link: `${window.location.origin}/event/${id}`,
      });
    } catch (error) {
      if (refresh) {
        toast({ title: "Couldn't refresh the dashboard", description: "Reload the page to see the latest.", variant: "destructive" });
      } else {
        setLoadFailure(error instanceof ApiError && (error.status === 403 || error.status === 400) ? "invalid" : "error");
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // loadData is intentionally tied to the route credentials.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, token]);

  // What the save should do to the password: a string sets or changes it, null
  // removes it, undefined leaves it as it is.
  const passwordUpdate = (values: EventFormOutput): string | null | undefined => {
    if (!data) return undefined;
    if (!values.require_password) return data.event.has_password ? null : undefined;
    return values.password.trim() ? values.password : undefined;
  };

  const handleSave = async (values: EventFormOutput) => {
    if (!id || !data || saving) return;
    setSaving(true);
    try {
      let bannerUrl: string | null | undefined;
      if (values.banner?.kind === "file") {
        bannerUrl = await uploadBanner(values.banner.file);
      } else if (values.banner?.kind === "preset") {
        bannerUrl = values.banner.url;
      } else if (values.banner === null) {
        bannerUrl = null;
      }
      const password = passwordUpdate(values);

      await updateEvent(id, token, {
        name: values.name,
        description: values.description,
        event_date: values.event_date,
        event_time: values.event_time || null,
        event_end_time: values.event_time ? (values.event_end_time || null) : null,
        timezone: values.event_time ? values.timezone : null,
        location: values.location,
        location_url: normalizeUrl(values.location_url) || null,
        ...(bannerUrl !== undefined ? { banner_url: bannerUrl } : {}),
        guest_visibility: values.guest_visibility,
        bring_list_enabled: values.bring_list_enabled,
        bring_list_message: values.bring_list_message,
        bring_list_mode: values.bring_list_mode,
        ...(password !== undefined ? { password } : {}),
      });

      // Keep the guest link on this device in step with the password: guests
      // opening an old link with the old password in it will be asked for the
      // new one.
      const bareLink = `${window.location.origin}/event/${id}`;
      if (password === null) setMyEventGuestLink(id, bareLink);
      else if (password) setMyEventGuestLink(id, values.embed_password ? `${bareLink}#${password}` : bareLink);

      toast({ title: "Changes saved" });
      await loadData();
    } catch (error) {
      toast({
        title: "Couldn't save your changes",
        description: errorMessage(error),
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleInvalid = (errors: FieldErrors<EventFormValues>) => {
    if (errors.name || errors.event_date) {
      toast({ title: "Missing details", description: "An event needs a name and a date.", variant: "destructive" });
    }
  };

  const handleAddItem = async (name: string, quantity: number) => {
    if (!id) return false;
    setAddingItem(true);
    try {
      await adminAddBringItem(id, token, name, quantity);
      await loadData({ refresh: true });
      return true;
    } catch (error) {
      toast({
        title: "Couldn't add that item",
        description: errorMessage(error),
        variant: "destructive",
      });
      return false;
    } finally {
      setAddingItem(false);
    }
  };

  const handleDeleteItem = async (itemId: string) => {
    if (!id) return;
    setDeletingItemId(itemId);
    try {
      await adminDeleteBringItem(id, token, itemId);
      await loadData({ refresh: true });
    } catch (error) {
      toast({
        title: "Couldn't remove that item",
        description: errorMessage(error),
        variant: "destructive",
      });
    } finally {
      setDeletingItemId(null);
    }
  };

  const handleDeleteRsvp = async (rsvpId: string) => {
    if (!id) return;
    setDeletingRsvpId(rsvpId);
    try {
      await adminDeleteRsvp(id, token, rsvpId);
      await loadData({ refresh: true });
    } catch (error) {
      toast({
        title: "Couldn't remove that reply",
        description: errorMessage(error),
        variant: "destructive",
      });
    } finally {
      setDeletingRsvpId(null);
    }
  };

  const handleDeleteEvent = async () => {
    if (!id) return;
    setDeleting(true);
    try {
      await adminDeleteEvent(id, token);
      removeMyEvent(id);
      navigate("/", { replace: true });
    } catch (error) {
      toast({
        title: "Couldn't delete the event",
        description: errorMessage(error),
        variant: "destructive",
      });
      setDeleting(false);
    }
  };

  if (loading) return <DashboardSkeleton />;

  if (!data && loadFailure === "error") {
    return (
      <main id="main-content" className="min-h-[100dvh] bg-background">
        <AppHeader />
        <div className="page-reading py-16" role="alert">
          <h1 className="type-title">We couldn't load your dashboard</h1>
          <p className="mt-3 text-muted-foreground">Check your connection and try again.</p>
          <Button className="mt-6" onClick={() => loadData()}>Try again</Button>
        </div>
      </main>
    );
  }

  if (!data) {
    return (
      <main id="main-content" className="min-h-[100dvh] bg-background">
        <AppHeader />
        <div className="page-reading py-16">
          <h1 className="type-title">This admin link doesn't work</h1>
          <p className="mt-3 text-muted-foreground">
            Check that you copied the whole link, including the private token at the end.
          </p>
          <Button asChild className="mt-6"><Link to="/my-events">Go to your events</Link></Button>
        </div>
      </main>
    );
  }

  const bareGuestLink = `${window.location.origin}/event/${id}`;
  const savedGuestLink = getMyEvent(id)?.guest_link;
  const guestLink = data.event.has_password && savedGuestLink?.includes("#") ? savedGuestLink : bareGuestLink;
  const guestLinkHasPassword = guestLink !== bareGuestLink;
  const adminLink = `${window.location.origin}${adminPath(id, token)}`;
  const activeRsvps = data.rsvps.filter((rsvp) => !rsvp.cancelled);
  const totalAdults = activeRsvps.reduce((sum, rsvp) => sum + rsvp.adults, 0);
  const totalKids = activeRsvps.reduce((sum, rsvp) => sum + rsvp.kids, 0);
  const totalPeople = totalAdults + totalKids;
  const eventTimeLabel = formatTimeRange(data.event.event_time, data.event.event_end_time);
  const committedItems = data.bring_items.reduce((sum, item) => sum + item.committed_quantity, 0);
  const manageLinkFor = (rsvp: EventData["rsvps"][number]) =>
    `${window.location.origin}/event/${id}#manage=${rsvp.id}.${rsvp.manage_code}`;

  return (
    <main id="main-content" className="min-h-[100dvh] bg-background">
      <AppHeader measure="working" showMyEvents guestPageHref={`/event/${id}`} />

      {data.event.banner_url && (
        <div className="page-working mt-6">
          <img src={data.event.banner_url} alt="" className="h-40 w-full rounded-lg object-cover sm:h-56" />
        </div>
      )}

      <div className="page-working pb-20 pt-10 sm:pt-14">
        <section aria-labelledby="event-title" className="animate-rise">
          <div className="flex items-center gap-2 text-sm font-medium text-primary">
            <Shield className="h-4 w-4" />
            <span>Host dashboard</span>
          </div>
          <h1 id="event-title" className="type-display mt-3 break-words">
            {data.event.name}
          </h1>
          <div className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground sm:text-base">
            <span className="flex items-center gap-2">
              <CalendarDays className="h-4 w-4 text-foreground/70" />
              {formatEventDate(data.event.event_date)}
            </span>
            {eventTimeLabel && (
              <span className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-foreground/70" />
                {eventTimeLabel}
              </span>
            )}
            {data.event.location && (
              <span className="flex items-center gap-2">
                <MapPin className="h-4 w-4 text-foreground/70" />
                {data.event.location}
              </span>
            )}
          </div>
        </section>

        <section
          aria-label="Event overview"
          className="mt-10 grid overflow-hidden rounded-lg border bg-card sm:grid-cols-3"
        >
          <div className="p-5 sm:p-6">
            <p className="text-sm text-muted-foreground">Attendance</p>
            <p className="mt-1 font-serif text-3xl tabular-nums">{totalPeople}</p>
            <p className="mt-1 text-sm font-medium">
              {totalPeople === 1 ? "1 person coming" : `${totalPeople} people coming`}
            </p>
          </div>
          <div className="border-t p-5 sm:border-l sm:border-t-0 sm:p-6">
            <p className="text-sm text-muted-foreground">Replies</p>
            <p className="mt-1 font-serif text-3xl tabular-nums">{activeRsvps.length}</p>
            <p className="mt-1 text-sm font-medium">
              {totalAdults} {totalAdults === 1 ? "adult" : "adults"} · {totalKids} {totalKids === 1 ? "kid" : "kids"}
            </p>
          </div>
          <div className="border-t p-5 sm:border-l sm:border-t-0 sm:p-6">
            <p className="text-sm text-muted-foreground">Bring list</p>
            <p className="mt-1 font-serif text-3xl tabular-nums">{committedItems}</p>
            <p className="mt-1 text-sm font-medium">
              {bringListEnabled ? `${data.bring_items.length} ${data.bring_items.length === 1 ? "suggestion" : "suggestions"}` : "Hidden from guests"}
            </p>
          </div>
        </section>

        <nav
          aria-label="Dashboard sections"
          className="sticky top-0 z-10 -mx-4 mt-8 overflow-x-auto border-y bg-background/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-lg sm:border sm:px-3"
        >
          <div className="flex min-w-max gap-1">
            {[
              ["sharing", "Sharing"],
              ["guests", "Guests"],
              ["event-details", "Event details"],
              ["event-banner", "Banner"],
              ["bring-list", "Bring list"],
              ["access", "Access & privacy"],
            ].map(([sectionId, label]) => (
              <Link
                key={sectionId}
                to={adminPath(id, token)}
                onClick={() => goToSection(sectionId)}
                className="rounded-md px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {label}
              </Link>
            ))}
          </div>
        </nav>

        <div className="mt-6 space-y-6">
          <Section
            variant="boxed"
            id="sharing"
            title="Share your event"
            description="Everything guests need is in one link."
          >
            <div className="divide-y divide-border">
              <div className="min-w-0 pb-6">
                <p className="text-sm font-medium">Guest link</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {guestLinkHasPassword
                    ? "The password is included, so guests can open it directly."
                    : "Send this to everyone you're inviting."}
                </p>
                <CopyableLink
                  value={guestLink}
                  successMessage="Guest link copied"
                  label="Copy guest link"
                  className="mt-4"
                />
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button size="sm" asChild>
                    <Link to={`/event/${id}`}>View guest page <ArrowUpRight className="h-4 w-4" /></Link>
                  </Button>
                  <AddToCalendarButton
                    event={{
                      id: data.event.id,
                      name: data.event.name,
                      description: data.event.description,
                      event_date: data.event.event_date,
                      event_time: data.event.event_time,
                      event_end_time: data.event.event_end_time,
                      timezone: data.event.timezone,
                      location: data.event.location,
                      url: guestLink,
                    }}
                  />
                </div>
              </div>
              <div className="min-w-0 pt-6">
                <p className="text-sm font-medium">Admin link</p>
                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                  Keep this private. Anyone with it can edit the event and see every RSVP.
                </p>
                <CopyableLink
                  value={adminLink}
                  successMessage="Admin link copied"
                  label="Copy admin link"
                  className="mt-4"
                />
              </div>
            </div>
          </Section>

          <Section
            id="guests"
            title="Replies"
            description={`${activeRsvps.length} active ${activeRsvps.length === 1 ? "reply" : "replies"} · ${totalPeople} ${totalPeople === 1 ? "person" : "people"}`}
            action={data.rsvps.length !== activeRsvps.length && (
              <Badge variant="secondary">{data.rsvps.length - activeRsvps.length} cancelled</Badge>
            )}
          >
            {data.rsvps.length === 0 ? (
              <div>
                <p className="font-medium">No replies yet</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Share the guest link when you're ready to invite people.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-border">
                {data.rsvps.map((rsvp) => (
                  <li
                    key={rsvp.id}
                    className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-secondary font-serif text-lg"
                        aria-hidden="true"
                      >
                        {rsvp.guest_name.charAt(0)}
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className={`truncate font-medium ${rsvp.cancelled ? "text-muted-foreground line-through" : ""}`}>
                            {rsvp.guest_name}
                          </p>
                          {rsvp.cancelled && <Badge variant="secondary" className="text-xs">Cancelled</Badge>}
                        </div>
                        <p className="mt-0.5 text-sm text-muted-foreground">
                          {rsvp.adults} {rsvp.adults === 1 ? "adult" : "adults"}
                          {rsvp.kids > 0 ? ` · ${rsvp.kids} ${rsvp.kids === 1 ? "kid" : "kids"}` : ""}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1 self-end sm:self-auto">
                      <CopyButton
                        variant="ghost"
                        value={manageLinkFor(rsvp)}
                        label={`Copy edit link for ${rsvp.guest_name}`}
                        successMessage={`Edit link copied for ${rsvp.guest_name}`}
                      />
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="text-destructive"
                            disabled={deletingRsvpId === rsvp.id}
                            aria-label={`Remove the reply from ${rsvp.guest_name}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>Remove {rsvp.guest_name}'s reply?</AlertDialogTitle>
                            <AlertDialogDescription>
                              This permanently deletes their reply and bring list commitments. This cannot be undone.
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>Cancel</AlertDialogCancel>
                            <AlertDialogAction
                              onClick={() => handleDeleteRsvp(rsvp.id)}
                              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                            >
                              Remove reply
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          {/* The editing sections and their save button share a wrapper so the
              sticky bar lets go once the last one is behind you. */}
          <EventForm
            state={formState}
            mode="edit"
            onSubmit={handleSave}
            onInvalid={handleInvalid}
            storedBannerUrl={data.event.banner_url}
            liveBringList={{
              items: data.bring_items,
              adding: addingItem,
              deletingId: deletingItemId,
              onAdd: handleAddItem,
              onDelete: handleDeleteItem,
            }}
            anchors={{ details: "event-details", banner: "event-banner", bringList: "bring-list", privacy: "access" }}
            className="space-y-6 pb-20 sm:pb-0"
          >
            <div className="sticky bottom-[calc(env(safe-area-inset-bottom)+0.75rem)] z-20 rounded-lg border border-border bg-background/90 p-3 shadow-lg backdrop-blur-md sm:static sm:z-auto sm:flex sm:items-center sm:justify-between sm:gap-6 sm:bg-background sm:shadow-sm sm:backdrop-blur-none">
              <p className="hidden text-sm text-muted-foreground sm:block">Guests see your changes as soon as you save.</p>
              <Button type="submit" size="lg" disabled={saving} className="w-full px-8 sm:w-auto">
                <Save className="h-4 w-4" />
                {saving ? "Saving…" : "Save changes"}
              </Button>
            </div>
          </EventForm>

          <Alert>
            <AlertTriangle className="h-4 w-4" />
            <AlertDescription>
              This event and its guest data will be deleted on{" "}
              <strong>{getExpiryDate(data.event.event_date)}</strong>, {RETENTION_DAYS} days after the event.
            </AlertDescription>
          </Alert>

          <Section
            variant="danger"
            titleId="danger-zone-title"
            title="Delete event"
            description="Permanently delete the event, RSVPs, bring list and banner image. This cannot be undone."
            action={
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button variant="destructive" disabled={deleting}>
                    <Trash2 className="h-4 w-4" />
                    Delete event
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Delete this event?</AlertDialogTitle>
                    <AlertDialogDescription>
                      This permanently deletes the event, every RSVP, the bring list and the banner image.
                      This cannot be undone.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction
                      onClick={handleDeleteEvent}
                      className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                    >
                      Delete event
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            }
          />
        </div>
      </div>

    </main>
  );
};

export default AdminPage;
