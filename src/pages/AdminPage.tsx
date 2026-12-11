import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Link2, MoreHorizontal, Trash2 } from "lucide-react";

import AddToCalendarButton from "@/components/AddToCalendarButton";
import type { BringItem } from "@/components/BringListSection";
import CopyButton, { CopyableLink } from "@/components/CopyButton";
import EventForm from "@/components/EventForm";
import ShareButton from "@/components/ShareButton";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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
import { writeToClipboard } from "@/lib/clipboard";
import { formatEventDate } from "@/lib/eventDate";
import { DOCKED_SPACE_WITH_CAPTION, emptyEventForm, type EventFormOutput, type EventFormValues } from "@/lib/eventForm";
import { cn } from "@/lib/utils";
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

type Rsvp = EventData["rsvps"][number];

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

const headCount = (adults: number, kids: number) =>
  kids > 0 ? `${plural(adults, "adult")}, ${plural(kids, "kid")}` : plural(adults, "adult");

/**
 * What each guest said they would bring, keyed by name. The server gives the
 * claims per item with the guest's name rather than their reply's id, so two
 * guests with the same name share a line; the host can tell them apart by the
 * head count beside it.
 */
function bringingByName(items: BringItem[], mode: "signup" | "open") {
  const byName = new Map<string, Array<{ label: string; note: string | null }>>();
  for (const item of items) {
    for (const claim of item.commitments) {
      if (!claim.guest_name) continue;
      const label = mode === "signup" && claim.quantity > 1 ? `${item.item_name} ×${claim.quantity}` : item.item_name;
      byName.set(claim.guest_name, [...(byName.get(claim.guest_name) ?? []), { label, note: claim.note }]);
    }
  }
  return byName;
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

const DashboardSkeleton = () => {
  return (
    <main id="main-content" className="min-h-[100dvh] bg-background" aria-busy="true" aria-label="Loading dashboard">
      <AppHeader measure="working" />
      <div className="page-working py-10 sm:py-14">
        <Skeleton className="h-11 w-4/5" />
        <Skeleton className="mt-4 h-5 w-2/3" />
        <Skeleton className="mt-8 h-60 w-full rounded-lg" />
        <Skeleton className="mt-10 h-6 w-1/2" />
        <Skeleton className="mt-4 h-40 w-full rounded-lg" />
      </div>
    </main>
  );
};

const AdminPage = () => {
  const { id = "" } = useParams<{ id: string }>();
  const { token, migrating } = useAdminToken(id);
  // Only one component on screen may own the title: the dashboard sets its own
  // once it mounts, and a second hook in its loading skeleton would leave
  // "Dashboard" behind as the title to restore when the host leaves.
  usePageTitle(migrating ? withSiteName("Dashboard") : null);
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
  // The reply stays set after the dialog closes, so its name is still there
  // while the dialog animates out.
  const [rsvpToRemove, setRsvpToRemove] = useState<Rsvp | null>(null);
  const [removeDialogOpen, setRemoveDialogOpen] = useState(false);
  const [deletingItemId, setDeletingItemId] = useState<string | null>(null);
  const formState = useEventForm(emptyEventForm());
  const { form } = formState;
  // "Dashboard" keeps the host's tab apart from the guest page open beside it.
  usePageTitle(data ? `${data.event.name} · Dashboard` : withSiteName("Dashboard"));

  /**
   * Fetch the dashboard. The first load fills the form from the server; later
   * refreshes (after adding an item, deleting an RSVP, and so on) only update the
   * lists and totals, so edits the host has not saved yet are left alone. A
   * quiet load keeps the page on screen while it fetches.
   */
  const loadData = async ({
    refresh = false,
    quiet = refresh,
    keepEditsSince,
  }: { refresh?: boolean; quiet?: boolean; keepEditsSince?: EventFormValues } = {}) => {
    if (!id || !token) {
      setLoadFailure("invalid");
      setLoading(false);
      return;
    }
    if (!quiet) setLoading(true);
    try {
      const result = await getAdminEvent(id, token) as EventData;
      setData(result);
      setLoadFailure(null);
      if (refresh) return;
      // After a save the form stays editable while the request runs. Anything
      // the host changed since pressing Save is put back on top of the server
      // copy, still unsaved, rather than silently overwritten.
      const current = form.getValues();
      form.reset(formValuesFor(result.event));
      if (keepEditsSince) {
        for (const key of Object.keys(current) as Array<keyof EventFormValues>) {
          if (current[key] !== keepEditsSince[key]) {
            form.setValue(key, current[key] as never, { shouldDirty: true });
          }
        }
      }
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
    const sent = form.getValues();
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
      // Refill the form from what was saved, without blanking the page.
      await loadData({ quiet: true, keepEditsSince: sent });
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
  const cancelledCount = data.rsvps.length - activeRsvps.length;
  const eventTimeLabel = formatTimeRange(data.event.event_time, data.event.event_end_time);
  const bringingByGuest = bringingByName(data.bring_items, data.event.bring_list_mode);
  const manageLinkFor = (rsvp: Rsvp) =>
    `${window.location.origin}/event/${id}#manage=${rsvp.id}.${rsvp.manage_code}`;

  const copyEditLink = async (rsvp: Rsvp) => {
    const ok = await writeToClipboard(manageLinkFor(rsvp));
    toast(ok
      ? { title: `Edit link copied for ${rsvp.guest_name}` }
      : { title: "Couldn't copy", description: "Open the guest page from the link instead.", variant: "destructive" });
  };

  return (
    <main id="main-content" className="min-h-[100dvh] bg-background">
      <AppHeader measure="working" showMyEvents guestPageHref={`/event/${id}`} />

      <div className={cn("page-working pb-14 pt-8 sm:pb-20 sm:pt-12", form.formState.isDirty && DOCKED_SPACE_WITH_CAPTION, "sm:pb-20")}>
        <h1 id="event-title" className="type-display break-words">{data.event.name}</h1>
        <p className="mt-3 text-muted-foreground">
          {[formatEventDate(data.event.event_date), eventTimeLabel, data.event.location].filter(Boolean).join(" · ")}
        </p>
        <div className="mt-4">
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

        <div className="mt-8 space-y-10 sm:space-y-14">
          <Section variant="boxed" id="share" titleId="share-heading" title="Share">
            <div className="divide-y divide-border">
              <div className="min-w-0 pb-5">
                <h3 className="type-body font-semibold">Guest link</h3>
                {guestLinkHasPassword && (
                  <p className="type-support text-muted-foreground">The password is included, so guests can open it directly.</p>
                )}
                <p className="mt-2 truncate rounded-md bg-muted px-3 py-2.5 text-sm" title={guestLink}>{guestLink}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <CopyButton
                    value={guestLink}
                    label="Copy guest link"
                    showLabel
                    variant="default"
                    successMessage={null}
                    className="flex-1 sm:flex-none"
                  />
                  <ShareButton url={guestLink} title={data.event.name} className="flex-1 sm:flex-none" />
                </div>
              </div>
              <div className="min-w-0 pt-5">
                <h3 className="type-body font-semibold">Admin link</h3>
                <p className="type-support text-muted-foreground">
                  Keep this private. Anyone with it can edit the event and see every reply.
                </p>
                <CopyableLink value={adminLink} successMessage={null} label="Copy admin link" className="mt-2" />
              </div>
            </div>
          </Section>

          <Section
            id="replies"
            titleId="replies-heading"
            title={
              <>
                Replies
                {activeRsvps.length > 0 && (
                  <span className="font-normal text-muted-foreground">
                    {" · "}{totalAdults + totalKids} coming ({plural(totalAdults, "adult")}, {plural(totalKids, "kid")})
                  </span>
                )}
              </>
            }
            description={cancelledCount > 0 ? `${cancelledCount} cancelled` : undefined}
          >
            {data.rsvps.length === 0 ? (
              <div>
                <p className="font-medium">No replies yet</p>
                <p className="type-support text-muted-foreground">
                  Share the guest link when you’re ready to invite people.
                </p>
              </div>
            ) : (
              <ul className="-mt-1 divide-y divide-border">
                {data.rsvps.map((rsvp) => {
                  const bringing = rsvp.cancelled ? [] : bringingByGuest.get(rsvp.guest_name) ?? [];
                  return (
                    <li key={rsvp.id} className="flex min-h-14 items-center gap-2 py-2">
                      <div className="min-w-0 flex-1 break-words">
                        <p>
                          <span className={cn("font-medium", rsvp.cancelled && "text-muted-foreground")}>{rsvp.guest_name}</span>
                          <span className="text-muted-foreground">
                            {" · "}
                            {rsvp.cancelled ? "cancelled" : headCount(rsvp.adults, rsvp.kids)}
                            {bringing.length > 0 && ` · bringing ${bringing.map((b) => b.label).join(", ")}`}
                          </span>
                        </p>
                        {bringing.filter((b) => b.note).map((b) => (
                          <p key={b.label} className="type-support text-muted-foreground">
                            {bringing.length > 1 ? `${b.label}: ` : ""}“{b.note}”
                          </p>
                        ))}
                      </div>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="-mr-2.5 shrink-0 text-muted-foreground"
                            disabled={deletingRsvpId === rsvp.id}
                            aria-label={`Options for ${rsvp.guest_name}`}
                          >
                            <MoreHorizontal aria-hidden="true" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="min-w-52">
                          <DropdownMenuItem onSelect={() => void copyEditLink(rsvp)}>
                            <Link2 className="mr-2 h-4 w-4" aria-hidden="true" />
                            Copy their edit link
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onSelect={() => { setRsvpToRemove(rsvp); setRemoveDialogOpen(true); }}
                            className="text-destructive focus:bg-destructive/10 focus:text-destructive"
                          >
                            <Trash2 className="mr-2 h-4 w-4" aria-hidden="true" />
                            Remove reply
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </li>
                  );
                })}
              </ul>
            )}
          </Section>

          <Section id="edit" titleId="edit-heading" title="Edit event">
            <EventForm
              state={formState}
              headingLevel={3}
              onSubmit={handleSave}
              submit={{
                label: "Save changes",
                busyLabel: "Saving…",
                busy: saving,
                caption: "Guests see your changes as soon as you save",
                dockWhenDirty: true,
              }}
              storedBannerUrl={data.event.banner_url}
              liveBringList={{
                items: data.bring_items,
                adding: addingItem,
                deletingId: deletingItemId,
                onAdd: handleAddItem,
                onDelete: handleDeleteItem,
              }}
            />
          </Section>

          <div className="space-y-6">
            <p className="type-support text-muted-foreground">
              Deleted automatically on {getExpiryDate(data.event.event_date)}, {RETENTION_DAYS} days after the event.
            </p>

            <Section
              variant="danger"
              titleId="danger-zone-title"
              title="Delete event"
              description="Permanently delete the event, its replies, bring list and photo. This cannot be undone."
              action={
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button variant="destructive" disabled={deleting}>
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                      Delete event
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Delete this event?</AlertDialogTitle>
                      <AlertDialogDescription>
                        This permanently deletes the event, every reply, the bring list and the photo.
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
      </div>

      {/* Opened from a reply's menu, which has closed by the time it shows. */}
      <AlertDialog open={removeDialogOpen} onOpenChange={setRemoveDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {rsvpToRemove?.guest_name}’s reply?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently deletes their reply and anything they said they would bring. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => { if (rsvpToRemove) void handleDeleteRsvp(rsvpToRemove.id); setRemoveDialogOpen(false); }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Remove reply
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  );
};

export default AdminPage;
