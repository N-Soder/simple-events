import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { CalendarDays, Clock, ExternalLink, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { usePageTitle } from "@/hooks/use-page-title";
import { getEvent, submitRsvp, getRsvpByManageCode, updateRsvp, verifyPassword, ApiError, ReservedItem } from "@/lib/api";
import { formatEventDate } from "@/lib/eventDate";
import { formatTimeRange, prefers12Hour } from "@/lib/time";
import { useCoarsePointer } from "@/hooks/use-coarse-pointer";
import { detectTimeZone, offsetLabel, zoneCity } from "@/lib/timezone";
import { displayHost, isSafeHttpUrl } from "@/lib/url";
import { safeStorage } from "@/lib/storage";
import MarkdownContent from "@/components/MarkdownContent";
import AddToCalendarButton from "@/components/AddToCalendarButton";
import BringListSection, { BringItem } from "@/components/BringListSection";
import YourReply from "@/components/YourReply";
import AppHeader from "@/components/AppHeader";
import Section from "@/components/Section";
import GuestCountFields from "@/components/GuestCountFields";
import { Skeleton } from "@/components/ui/skeleton";
import EmailField, { type EmailFieldHandle } from "@/components/EmailField";
import { useEmailConfig } from "@/hooks/use-email-config";
import { isValidEmail, type EmailNotice } from "@/lib/email";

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
    bring_list_message: string | null;
  };
  // Names are only present when guest_visibility === "full" (enforced server-side).
  rsvps?: Array<{ id: string; guest_name: string; adults: number; kids: number }>;
  // Aggregate counts are present for "full" and "count_only", absent for "hidden".
  rsvp_counts?: { count: number; adults: number; kids: number };
  bring_items: BringItem[];
}

interface ClaimedItem {
  id: string;       // commitment ID
  item_id: string;
  item_name: string;
  quantity: number;
  note?: string | null;
}

interface ManagedRsvp {
  rsvp_id: string;
  manage_code: string;
  guest_name: string;
  adults: number;
  kids: number;
  cancelled?: boolean;
  claimed_items: ClaimedItem[];
}

// The access token from POST /api/verify, remembered per event so a returning
// guest is not asked for the password again. It stops working if the host
// changes the password.
const accessKey = (eventId: string) => `event_access_${eventId}`;
// Before access tokens, the password itself was remembered under this key.
const legacyPasswordKey = (eventId: string) => `event_pw_${eventId}`;
const manageKey = (eventId: string) => `rsvp_manage_${eventId}`;

type PasswordSource = "link" | "typed" | "saved";

const toManagedRsvp = (result: { rsvp: Record<string, unknown>; claimed_items: unknown }): ManagedRsvp => ({
  rsvp_id: result.rsvp.id as string,
  manage_code: result.rsvp.manage_code as string,
  guest_name: result.rsvp.guest_name as string,
  adults: result.rsvp.adults as number,
  kids: result.rsvp.kids as number,
  cancelled: result.rsvp.cancelled as boolean,
  claimed_items: result.claimed_items as ClaimedItem[],
});

const itemNames = (reserved: ReservedItem[]) => reserved.flatMap((r) => Array<string>(r.quantity).fill(r.item_name));

const EventPage = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [accessToken, setAccessToken] = useState<string | undefined>(undefined);
  // The password from the guest's link, once it has been checked. Only used to
  // carry the same link into calendar entries.
  const [linkPassword, setLinkPassword] = useState<string | undefined>(undefined);
  const [authenticated, setAuthenticated] = useState(false);
  const [passwordInput, setPasswordInput] = useState("");
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [data, setData] = useState<EventData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [needsPassword, setNeedsPassword] = useState<boolean | null>(null);
  // The bare event name, the same title the server writes into a guest link.
  usePageTitle(data?.event.name);

  // RSVP form
  const [guestName, setGuestName] = useState("");
  const [adults, setAdults] = useState(1);
  const [kids, setKids] = useState(0);
  const [honeypot, setHoneypot] = useState("");
  const [submittingRsvp, setSubmittingRsvp] = useState(false);
  const [updatingRsvp, setUpdatingRsvp] = useState(false);

  // Optional confirmation email. The address is sent with the RSVP and is not
  // kept anywhere, on the server or in this browser.
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState<string>();
  const [emailNotice, setEmailNotice] = useState<EmailNotice | null>(null);
  const emailRef = useRef<EmailFieldHandle>(null);
  const { emailEnabled, turnstileSiteKey } = useEmailConfig();

  // Bring list: keyed by item ID
  const [selectedCounts, setSelectedCounts] = useState<Map<string, number>>(new Map());
  const [selectedNotes, setSelectedNotes] = useState<Map<string, string>>(new Map());
  const [customItems, setCustomItems] = useState<Array<{ item_name: string; quantity: number }>>([]);
  const [customItemInput, setCustomItemInput] = useState("");

  // RSVP management state
  const [managedRsvp, setManagedRsvp] = useState<ManagedRsvp | null>(null);
  const [editMode, setEditMode] = useState(false);
  // Set straight after sending, so "Your reply" reads as the confirmation
  // until the guest does something else with it.
  const [justSent, setJustSent] = useState(false);
  const [successClaimedItems, setSuccessClaimedItems] = useState<string[]>([]);

  const isTouch = useCoarsePointer();
  const nameInputRef = useRef<HTMLInputElement>(null);
  const replyHeadingRef = useRef<HTMLHeadingElement>(null);
  // Where focus should go once the next render has put it on the page.
  const pendingFocus = useRef<"name" | "reply" | null>(null);

  // The reply form, or "Your reply" in its place. While it is on screen the
  // reply button at the top would only point at what the guest can already see.
  const [replySlot, setReplySlot] = useState<HTMLElement | null>(null);
  const [replySlotInView, setReplySlotInView] = useState(false);
  useEffect(() => {
    if (!replySlot || typeof IntersectionObserver === "undefined") {
      setReplySlotInView(false);
      return;
    }
    // The bottom strip of the screen does not count, so the button stays
    // until the form is properly in view rather than just peeking in.
    const observer = new IntersectionObserver(
      ([entry]) => setReplySlotInView(entry.isIntersecting),
      { rootMargin: "0px 0px -15% 0px" },
    );
    observer.observe(replySlot);
    return () => observer.disconnect();
  }, [replySlot]);

  useEffect(() => {
    const target = pendingFocus.current;
    if (!target) return;
    if (target === "name" && nameInputRef.current) {
      pendingFocus.current = null;
      nameInputRef.current.closest("section")?.scrollIntoView?.({ block: "start" });
      nameInputRef.current.focus({ preventScroll: true });
    } else if (target === "reply" && replyHeadingRef.current) {
      pendingFocus.current = null;
      replyHeadingRef.current.closest("section")?.scrollIntoView?.({ block: "start" });
      replyHeadingRef.current.focus({ preventScroll: true });
    }
  });

  // The bring list as the RSVP form should see it. While editing, the guest's
  // own claims are released and re-submitted in the same request, so they must
  // not count against the room left on each item.
  const formItems = useMemo(() => {
    if (!data) return [];
    if (!editMode || !managedRsvp) return data.bring_items;
    const own = new Map<string, number>();
    for (const c of managedRsvp.claimed_items) own.set(c.item_id, (own.get(c.item_id) ?? 0) + c.quantity);
    return data.bring_items.map((item) =>
      own.has(item.id) ? { ...item, committed_quantity: Math.max(0, item.committed_quantity - own.get(item.id)!) } : item,
    );
  }, [data, editMode, managedRsvp]);

  const parseHash = useCallback(() => {
    const hash = window.location.hash.slice(1);
    if (!hash) return { type: "none" as const };
    if (hash.startsWith("manage=")) {
      const parts = hash.slice(7).split(".");
      if (parts.length === 2) return { type: "manage" as const, rsvp_id: parts[0], manage_code: parts[1] };
    }
    return { type: "password" as const, value: hash };
  }, []);

  const tryLoadManagedRsvp = useCallback(async (eventId: string) => {
    const hashInfo = parseHash();
    if (hashInfo.type === "manage") {
      try {
        const result = await getRsvpByManageCode(eventId, hashInfo.rsvp_id, hashInfo.manage_code);
        setManagedRsvp(toManagedRsvp(result));
        safeStorage.set(manageKey(eventId), JSON.stringify({ rsvp_id: result.rsvp.id, manage_code: result.rsvp.manage_code }));
        return;
      } catch {
        // Invalid manage link, continue
      }
    }

    const saved = safeStorage.get(manageKey(eventId));
    if (saved) {
      try {
        const { rsvp_id, manage_code } = JSON.parse(saved);
        setManagedRsvp(toManagedRsvp(await getRsvpByManageCode(eventId, rsvp_id, manage_code)));
      } catch {
        safeStorage.remove(manageKey(eventId));
      }
    }
  }, [parseHash]);

  const loadEvent = async (token: string | undefined) => {
    if (!id) return;
    setLoading(true);
    setLoadError(false);
    try {
      const result = await getEvent(id, token);
      setData(result as EventData);
      setAuthenticated(true);
      setAccessToken(token);
      setNeedsPassword(false);
      await tryLoadManagedRsvp(id);
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        navigate("/not-found", { state: { type: "event" }, replace: true });
        return;
      }
      if (error instanceof ApiError && error.status === 403) {
        // A remembered token stops working when the host changes the password.
        if (token) safeStorage.remove(accessKey(id));
        setAuthenticated(false);
        setNeedsPassword(true);
      } else if (data) {
        // A background refresh failed; keep showing what we have.
        toast({ title: "Couldn't refresh the event", description: "Check your connection and reload.", variant: "destructive" });
      } else {
        setLoadError(true);
      }
    } finally {
      setLoading(false);
    }
  };

  /** Trade a password for an access token, then load the event with it. */
  const unlock = async (pw: string, source: PasswordSource) => {
    if (!id) return;
    setLoading(true);
    setLoadError(false);
    try {
      const result = await verifyPassword(id, pw);
      if (!result.valid) {
        setPasswordError(
          source === "typed" ? "That password didn't work. Check it with the host."
            : source === "link" ? "The password in your link didn't work. Ask the host for the current one."
            : null,
        );
        setNeedsPassword(true);
        setLoading(false);
        return;
      }
      const token = result.access_token ?? undefined;
      if (token) safeStorage.set(accessKey(id), token);
      if (source === "link") setLinkPassword(pw);
      setPasswordError(null);
      await loadEvent(token);
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        navigate("/not-found", { state: { type: "event" }, replace: true });
        return;
      }
      // Too many wrong guesses. This says nothing about the password itself, so
      // show the server's message (which says how long to wait) as it is.
      if (error instanceof ApiError && error.status === 429) {
        setPasswordError(error.message);
        setNeedsPassword(true);
        setLoading(false);
        return;
      }
      setLoadError(true);
      setLoading(false);
    }
  };

  const start = () => {
    if (!id) return;
    const hashInfo = parseHash();
    const legacyPassword = safeStorage.get(legacyPasswordKey(id));
    if (legacyPassword) safeStorage.remove(legacyPasswordKey(id));
    if (hashInfo.type === "password") unlock(hashInfo.value, "link");
    else if (legacyPassword) unlock(legacyPassword, "saved");
    else loadEvent(safeStorage.get(accessKey(id)) ?? undefined);
  };

  useEffect(() => {
    start();
    // Runs once per event; start reads the URL and storage itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const handlePasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!passwordInput.trim()) {
      setPasswordError("Enter the password the host gave you.");
      return;
    }
    unlock(passwordInput, "typed");
  };

  const handleUpdateCount = (itemId: string, count: number) => {
    setSelectedCounts((prev) => {
      const next = new Map(prev);
      // Enforce slot cap client-side for signup mode
      if (data?.event.bring_list_mode === "signup") {
        const item = formItems.find((i) => i.id === itemId);
        if (item) {
          const maxAllowed = item.target_quantity - item.committed_quantity;
          count = Math.min(count, maxAllowed);
        }
      }
      if (count <= 0) next.delete(itemId);
      else next.set(itemId, count);
      return next;
    });
  };

  const handleUpdateNote = (itemId: string, note: string) => {
    setSelectedNotes((prev) => {
      const next = new Map(prev);
      if (note) next.set(itemId, note);
      else next.delete(itemId);
      return next;
    });
  };

  // The current bring list selections, in the shape the API takes.
  const selectedClaims = () => {
    const claim_items: Array<{ item_id: string; quantity: number; note?: string }> = [];
    selectedCounts.forEach((quantity, item_id) => {
      if (data?.bring_items.some((i) => i.id === item_id)) claim_items.push({ item_id, quantity, note: selectedNotes.get(item_id) });
    });
    const requested = claim_items.reduce((s, c) => s + c.quantity, 0) + customItems.length;
    return { claim_items, custom_items: customItems, requested };
  };

  // The server reserves what still has room when the request lands. If someone
  // took the last slot in the meantime, say so rather than listing it as done.
  const warnIfShort = (requested: number, reserved: ReservedItem[]) => {
    const got = reserved.reduce((s, r) => s + r.quantity, 0);
    if (got < requested) {
      toast({
        title: "Some items were just taken",
        description: "Your reply is saved, but not everything you picked could be reserved. Change your reply to choose something else.",
      });
    }
  };

  const showRequestError = (title: string, error: unknown) => {
    const message = error instanceof Error ? error.message : "Check your connection and try again.";
    toast({ title, description: message, variant: "destructive" });
    // A full slot means our copy of the bring list is out of date.
    if (error instanceof ApiError && error.status === 409) loadEvent(accessToken);
  };

  const handleRsvp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || !guestName.trim() || submittingRsvp) return;
    const guestEmail = emailEnabled ? email.trim() : "";
    if (guestEmail && !isValidEmail(guestEmail)) {
      setEmailError("Enter a valid email address, or leave it empty.");
      return;
    }
    setSubmittingRsvp(true);
    try {
      const turnstile_token = guestEmail ? await emailRef.current?.getToken() : undefined;

      const { claim_items, custom_items, requested } = selectedClaims();
      const result = await submitRsvp({
        event_id: id, access_token: accessToken, guest_name: guestName.trim(), adults, kids, honeypot,
        claim_items, custom_items,
        // The server writes the time into the confirmation email, so it needs
        // to know how this guest reads times.
        email: guestEmail || undefined, turnstile_token, hour12: prefers12Hour(),
      });

      if (result.id && result.manage_code) {
        safeStorage.set(manageKey(id), JSON.stringify({ rsvp_id: result.id, manage_code: result.manage_code }));
        setManagedRsvp({
          rsvp_id: result.id,
          manage_code: result.manage_code,
          guest_name: guestName.trim(),
          adults,
          kids,
          claimed_items: [],
        });
      }

      const reserved = result.reserved ?? [];
      warnIfShort(requested, reserved);
      setSuccessClaimedItems(itemNames(reserved));
      setSelectedCounts(new Map());
      setSelectedNotes(new Map());
      setCustomItems([]);
      setEmailNotice(guestEmail && result.email ? { address: guestEmail, status: result.email } : null);
      setEmail("");
      setJustSent(true);
      pendingFocus.current = "reply";
      loadEvent(accessToken);
    } catch (error: unknown) {
      // A bot-check token only works once, so get a new one for the retry.
      emailRef.current?.reset();
      showRequestError("Couldn't send your reply", error);
    } finally {
      setSubmittingRsvp(false);
    }
  };

  const handleEditRsvp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || !managedRsvp || !guestName.trim() || submittingRsvp) return;
    setSubmittingRsvp(true);
    try {
      const { claim_items, custom_items, requested } = selectedClaims();
      const result = await updateRsvp({
        rsvp_id: managedRsvp.rsvp_id,
        manage_code: managedRsvp.manage_code,
        event_id: id,
        guest_name: guestName.trim(),
        adults,
        kids,
        // Every existing claim is released and the current selection re-sent.
        unclaim_item_ids: managedRsvp.claimed_items.map((i) => i.id),
        claim_items,
        custom_items,
      });

      toast({ title: "Reply saved" });
      warnIfShort(requested, result.reserved ?? []);
      setEditMode(false);
      setSelectedCounts(new Map());
      setSelectedNotes(new Map());
      setCustomItems([]);
      setCustomItemInput("");
      await loadEvent(accessToken);
    } catch (error: unknown) {
      showRequestError("Couldn't save your changes", error);
    } finally {
      setSubmittingRsvp(false);
    }
  };

  const enterEditMode = () => {
    if (!managedRsvp) return;
    setGuestName(managedRsvp.guest_name);
    setAdults(managedRsvp.adults);
    setKids(managedRsvp.kids);
    // Pre-select currently committed items by item ID
    const counts = new Map<string, number>();
    for (const item of managedRsvp.claimed_items) {
      counts.set(item.item_id, (counts.get(item.item_id) || 0) + item.quantity);
    }
    setSelectedCounts(counts);
    const notes = new Map<string, string>();
    for (const item of managedRsvp.claimed_items) {
      if (item.note) notes.set(item.item_id, item.note);
    }
    setSelectedNotes(notes);
    setCustomItems([]);
    setCustomItemInput("");
    setJustSent(false);
    setEditMode(true);
    pendingFocus.current = "name";
  };

  const cancelEdit = () => {
    setEditMode(false);
    setSelectedCounts(new Map());
    setSelectedNotes(new Map());
    setCustomItems([]);
  };

  const handleAddCustom = () => {
    if (!customItemInput.trim()) return;
    setCustomItems((prev) => [...prev, { item_name: customItemInput.trim(), quantity: 1 }]);
    setCustomItemInput("");
  };

  const removeCustomItem = (index: number) => {
    setCustomItems((prev) => prev.filter((_, i) => i !== index));
  };

  const setRsvpCancelled = async (cancelled: boolean) => {
    if (!id || !managedRsvp || updatingRsvp) return;
    setUpdatingRsvp(true);
    setJustSent(false);
    try {
      // The server releases every bring list claim when an RSVP is cancelled.
      await updateRsvp({
        rsvp_id: managedRsvp.rsvp_id,
        manage_code: managedRsvp.manage_code,
        event_id: id,
        cancelled,
      });
      toast({ title: cancelled ? "Reply cancelled" : "You're back on the guest list" });
      await loadEvent(accessToken);
    } catch (error: unknown) {
      showRequestError(cancelled ? "Couldn't cancel your reply" : "Couldn't restore your reply", error);
    } finally {
      setUpdatingRsvp(false);
    }
  };

  const manageUrl = managedRsvp && id
    ? `${window.location.origin}/event/${id}#manage=${managedRsvp.rsvp_id}.${managedRsvp.manage_code}`
    : "";

  // Link to put in calendar entries. The password fragment is carried over only
  // when the guest arrived with one already in the URL, so a calendar entry is
  // never a wider disclosure than the link they were sent.
  const shareUrl = id
    ? `${window.location.origin}/event/${id}${linkPassword ? `#${linkPassword}` : ""}`
    : "";

  if (loadError && !data) {
    return (
      <main id="main-content" className="min-h-[100dvh] bg-background">
        <AppHeader />
        <div className="page-reading py-12 sm:py-16" role="alert">
          <h1 className="type-title">We couldn’t load this event</h1>
          <p className="mt-2 type-support text-muted-foreground">Check your connection and try again.</p>
          <Button className="mt-6" onClick={start}>Try again</Button>
        </div>
      </main>
    );
  }

  // The password form stays up while a password is checked ("Checking…").
  if (loading && !authenticated && !needsPassword) {
    return (
      <main id="main-content" className="min-h-[100dvh] bg-background">
        <AppHeader />
        <div className="page-reading pb-14 pt-6 sm:pt-10" aria-busy="true" aria-label="Loading event">
          <Skeleton className="h-11 w-3/4" />
          <div className="mt-5 space-y-3.5">
            <Skeleton className="h-6 w-56" />
            <Skeleton className="h-6 w-40" />
            <Skeleton className="h-6 w-64" />
          </div>
          <div className="mt-6 flex gap-3">
            <Skeleton className="h-11 w-24" />
            <Skeleton className="h-11 w-44" />
          </div>
          <Skeleton className="mt-8 h-80 w-full rounded-lg" />
        </div>
      </main>
    );
  }

  if (!authenticated && needsPassword) {
    return (
      <main id="main-content" className="page-texture min-h-[100dvh] bg-background">
        <AppHeader />
        <div className="page-reading py-12 sm:py-16">
          <Section
            variant="boxed"
            headingLevel={1}
            title="Enter the event password"
            description="The host protected this page. Ask them for the password if it wasn’t shared with you."
          >
            <form onSubmit={handlePasswordSubmit} className="space-y-4">
              <Label htmlFor="event-password">Password</Label>
              <Input
                id="event-password"
                type="password"
                placeholder="Event password"
                autoComplete="current-password"
                enterKeyHint="go"
                value={passwordInput}
                onChange={(e) => { setPasswordInput(e.target.value); setPasswordError(null); }}
                aria-invalid={!!passwordError}
                aria-describedby={passwordError ? "event-password-error" : undefined}
                // On a phone the keyboard would cover the reason for the password.
                autoFocus={!isTouch}
              />
              {passwordError && (
                <p id="event-password-error" className="text-sm text-destructive" role="alert">{passwordError}</p>
              )}
              <Button type="submit" className="w-full" disabled={loading}>
                {loading ? "Checking…" : "Open event"}
              </Button>
            </form>
          </Section>
        </div>
      </main>
    );
  }

  if (!data) return null;
  const { event, bring_items } = data;
  const guestList = data.rsvps ?? [];
  const totalAttending = data.rsvp_counts?.count ?? 0;
  const totalAdults = data.rsvp_counts?.adults ?? 0;
  const totalKids = data.rsvp_counts?.kids ?? 0;
  // An open list with no suggestions still shows, so guests can add their own.
  const showBringList = event.bring_list_enabled && (bring_items.length > 0 || event.bring_list_mode === "open");
  // Name the event's zone when it isn't the guest's, so "6:00 PM" is not read
  // as their own local time.
  const zoneNote = event.event_time && event.timezone && event.timezone !== detectTimeZone()
    ? `${zoneCity(event.timezone)} time (${offsetLabel(event.timezone, new Date(`${event.event_date}T12:00:00Z`))})`
    : null;
  const isEditing = !!managedRsvp && editMode;
  const calendarEvent = { ...event, url: shareUrl };
  const timeRange = formatTimeRange(event.event_time, event.event_end_time);
  const locationHref = isSafeHttpUrl(event.location_url) ? event.location_url : null;
  const locationText = event.location || (locationHref ? displayHost(locationHref) : null);
  const lastSpace = locationText ? locationText.lastIndexOf(" ") + 1 : 0;
  const locationHead = locationText?.slice(0, lastSpace) ?? "";
  const locationTail = locationText?.slice(lastSpace) ?? "";

  const bringing = managedRsvp && managedRsvp.claimed_items.length > 0
    ? managedRsvp.claimed_items.map((i) => (i.quantity > 1 ? `${i.item_name} ×${i.quantity}` : i.item_name))
    : justSent ? successClaimedItems : [];

  // The first-screen action follows where the guest is: no reply yet, a reply
  // to change, or a cancelled one to take back.
  const replyAction = managedRsvp && !editMode
    ? managedRsvp.cancelled
      ? { label: "Reply again", run: () => setRsvpCancelled(false) }
      : { label: "Change reply", run: enterEditMode }
    : {
        label: isEditing ? "Change reply" : "Reply",
        run: () => {
          pendingFocus.current = "name";
          // Nothing re-renders on its own here, so focus now.
          nameInputRef.current?.closest("section")?.scrollIntoView?.({ block: "start" });
          nameInputRef.current?.focus({ preventScroll: true });
          pendingFocus.current = null;
        },
      };

  const replyForm = (
    <Section
      variant="boxed"
      id="reply"
      title={isEditing ? "Change your reply" : "Can you make it?"}
      description={isEditing ? undefined : "Add everyone included in your reply."}
    >
      <form onSubmit={isEditing ? handleEditRsvp : handleRsvp} className="space-y-6">
        {!isEditing && (
          <div className="absolute -left-[9999px]" aria-hidden="true">
            <input tabIndex={-1} value={honeypot} onChange={(e) => setHoneypot(e.target.value)} autoComplete="off" />
          </div>
        )}

        <div>
          <Label htmlFor="guest_name">
            Your name <span className="font-normal text-muted-foreground">(required)</span>
          </Label>
          <Input
            ref={nameInputRef}
            id="guest_name"
            autoComplete="name"
            autoCapitalize="words"
            enterKeyHint="next"
            value={guestName}
            onChange={(e) => setGuestName(e.target.value)}
            className="mt-1.5"
            required
            aria-required="true"
          />
        </div>
        <GuestCountFields
          adults={adults}
          kids={kids}
          onAdultsChange={setAdults}
          onKidsChange={setKids}
        />

        {showBringList && (
          <BringListSection
            items={formItems}
            message={event.bring_list_message}
            mode={event.bring_list_mode ?? "open"}
            selectedCounts={selectedCounts}
            onUpdateCount={handleUpdateCount}
            selectedNotes={selectedNotes}
            onUpdateNote={handleUpdateNote}
            customItems={customItems}
            customItemInput={customItemInput}
            onCustomItemInputChange={setCustomItemInput}
            onAddCustomItem={handleAddCustom}
            onRemoveCustomItem={removeCustomItem}
          />
        )}

        {!isEditing && emailEnabled && turnstileSiteKey && (
          <EmailField
            ref={emailRef}
            id="guest_email"
            label="Email me a confirmation"
            hint="Used once to send your confirmation and calendar file. Not stored."
            value={email}
            onChange={(value) => { setEmail(value); setEmailError(undefined); }}
            siteKey={turnstileSiteKey}
            action="rsvp"
            error={emailError}
          />
        )}

        <div className="flex gap-2">
          {isEditing && (
            <Button type="button" variant="outline" className="flex-1" onClick={cancelEdit}>
              Cancel
            </Button>
          )}
          <Button type="submit" className="flex-1" disabled={submittingRsvp}>
            {submittingRsvp ? "Saving…" : isEditing ? "Save reply" : "Send reply"}
          </Button>
        </div>
      </form>
    </Section>
  );

  return (
    <main id="main-content" className="page-texture min-h-[100dvh] bg-background">
      <AppHeader />
      {event.banner_url && (
        // A 2:1 box, capped in height, holds the banner's place before it
        // loads, so the title under it does not jump.
        <div className="aspect-[2/1] max-h-[11.25rem] w-full overflow-hidden border-b border-border bg-muted sm:max-h-80">
          <img
            src={event.banner_url}
            alt=""
            width={1600}
            height={800}
            decoding="async"
            // React 18 does not know the camel-cased prop yet.
            {...{ fetchpriority: "high" }}
            className="h-full w-full object-cover"
          />
        </div>
      )}

      <article className="page-reading pb-14 pt-6 sm:pb-20 sm:pt-10">
        <header>
          <h1 className="type-display break-words">{event.name}</h1>

          <ul className="mt-5 space-y-3.5" aria-label="When and where">
            <li className="flex items-start gap-3">
              <CalendarDays className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span>{formatEventDate(event.event_date)}</span>
            </li>
            {timeRange && (
              <li className="flex items-start gap-3">
                <Clock className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span>
                  {timeRange}
                  {zoneNote && <span className="type-support text-muted-foreground"> · {zoneNote}</span>}
                </span>
              </li>
            )}
            {locationText && (
              <li className="flex items-start gap-3">
                <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                {locationHref ? (
                  // Only ever linked when the stored URL is a plain http(s)
                  // address. The padding makes a 44px target without moving
                  // the row off the rhythm of the two above it.
                  <a
                    href={locationHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="-my-2.5 min-w-0 break-words rounded-sm py-2.5 underline decoration-foreground/30 underline-offset-4 transition-colors hover:decoration-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {locationHead}
                    {/* The icon stays with the last word rather than wrapping alone. */}
                    <span className="whitespace-nowrap">
                      {locationTail}
                      <ExternalLink className="ml-1.5 inline h-4 w-4 align-[-0.125em] text-muted-foreground" aria-hidden="true" />
                    </span>
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                ) : (
                  <span className="min-w-0 break-words">{locationText}</span>
                )}
              </li>
            )}
          </ul>

          {/* Straight after a reply the calendar is offered in the confirmation. */}
          {(!replySlotInView || !justSent) && (
            <div className="mt-6 flex flex-wrap gap-3">
              {!replySlotInView && (
                <Button className="grow px-6 sm:grow-0" onClick={replyAction.run} disabled={updatingRsvp}>
                  {replyAction.label}
                </Button>
              )}
              {/* Beside Reply the pair share the row; alone, it keeps its own width. */}
              {!justSent && <AddToCalendarButton size="default" className={replySlotInView ? undefined : "grow sm:grow-0"} event={calendarEvent} />}
            </div>
          )}
        </header>

        {managedRsvp && (
          <div ref={setReplySlot} className="mt-8">
            {isEditing ? replyForm : (
              <YourReply
                guestName={managedRsvp.guest_name}
                adults={managedRsvp.adults}
                kids={managedRsvp.kids}
                bringing={bringing}
                cancelled={managedRsvp.cancelled}
                justSent={justSent}
                emailNotice={emailNotice}
                manageUrl={manageUrl}
                calendarEvent={calendarEvent}
                busy={updatingRsvp}
                onEdit={enterEditMode}
                onCancel={() => setRsvpCancelled(true)}
                onReplyAgain={() => setRsvpCancelled(false)}
                headingRef={replyHeadingRef}
              />
            )}
          </div>
        )}

        {event.description && (
          <div className="mt-8 border-t border-border pt-6 leading-7">
            <MarkdownContent content={event.description} />
          </div>
        )}

        {!managedRsvp && (
          <div ref={setReplySlot} className="mt-8">
            {replyForm}
          </div>
        )}

        {event.guest_visibility !== "hidden" && totalAttending > 0 && (
          <Section
            className="mt-10"
            titleId="guest-list-heading"
            title={event.guest_visibility === "full" ? `Who’s coming · ${totalAdults + totalKids}` : "Attending"}
          >
            {event.guest_visibility === "full" ? (
              <ul className="divide-y divide-border">
                {guestList.map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
                    <span className="min-w-0 break-words font-medium">{r.guest_name}</span>
                    <span className="shrink-0 type-support text-muted-foreground">
                      {r.adults} adult{r.adults !== 1 ? "s" : ""}{r.kids > 0 ? `, ${r.kids} kid${r.kids !== 1 ? "s" : ""}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground">
                {totalAdults} adult{totalAdults !== 1 ? "s" : ""}{totalKids > 0 ? ` and ${totalKids} kid${totalKids !== 1 ? "s" : ""}` : ""} attending
              </p>
            )}
          </Section>
        )}
      </article>
    </main>
  );
};

export default EventPage;
