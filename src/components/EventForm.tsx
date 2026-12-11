import { useEffect, useRef, useState, type ReactNode, type Ref } from "react";
import { useWatch, type FieldErrors } from "react-hook-form";
import { Plus, X } from "lucide-react";
import BannerField from "@/components/BannerField";
import type { BringItem } from "@/components/BringListSection";
import BringListModeField from "@/components/BringListModeField";
import EmailField, { type EmailFieldHandle } from "@/components/EmailField";
import { DisclosureSection, FormSection, OptionSection, ToggleSection } from "@/components/FormSections";
import GuestVisibilityField from "@/components/GuestVisibilityField";
import LocationField from "@/components/LocationField";
import MarkdownEditor from "@/components/LazyMarkdownEditor";
import TimeField from "@/components/TimeField";
import TimeZoneNote from "@/components/TimeZoneNote";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import type { EventFormState } from "@/hooks/use-event-form";
import { messageForMode, type BringListMode } from "@/lib/bringList";
import { eventDateBounds, eventDateProblem } from "@/lib/eventDate";
import type { EventFormOutput, EventFormValues } from "@/lib/eventForm";
import { DEFAULT_DURATION_HOURS } from "@/lib/ics";
import { PASSWORD_HINT } from "@/lib/password";
import { cn } from "@/lib/utils";

/**
 * The bring list of an event that already exists. Its suggestions are saved
 * one at a time as the host adds or removes them, and guests may already have
 * claimed some, so the form shows those claims and asks before switching to a
 * fixed-slot list that some items have outgrown.
 */
export interface LiveBringList {
  items: BringItem[];
  adding: boolean;
  deletingId: string | null;
  /** Resolves true once the item is saved, so the field can be cleared. */
  onAdd: (name: string, quantity: number) => Promise<boolean>;
  onDelete: (id: string) => void;
}

interface SubmitRow {
  label: string;
  busyLabel: string;
  busy: boolean;
  /** One line beside the button saying what pressing it does. */
  caption?: string;
  /**
   * Dock the button to the bottom of a phone screen only while something is
   * unsaved. Without it the button is always docked there.
   */
  dockWhenDirty?: boolean;
}

interface EventFormProps {
  state: EventFormState;
  onSubmit: (values: EventFormOutput) => unknown;
  onInvalid?: (errors: FieldErrors<EventFormValues>) => void;
  submit: SubmitRow;
  /** The saved bring list, on an event that already exists. Without it suggestions are held in the form. */
  liveBringList?: LiveBringList;
  /** The banner already stored for the event. */
  storedBannerUrl?: string | null;
  /** The "email me the links" field, where this deployment can send email. */
  email?: { ref: Ref<EmailFieldHandle>; siteKey: string };
  /** 3 when the form sits under a heading of its own. */
  headingLevel?: 2 | 3;
  className?: string;
  /** Short lines under the submit row. */
  children?: ReactNode;
}

const RequiredMark = () => <span className="font-normal text-muted-foreground">(required)</span>;

const FieldError = ({ id, message }: { id: string; message?: string }) =>
  message ? <p id={id} className="field-error">{message}</p> : null;

/**
 * The event form, the same on the create page and the dashboard.
 *
 * Details are boxed and always open. Photo and bring list are rows with a
 * switch, privacy folds away, and each opens onto a box with its settings.
 * Validation is the shared schema: problems show under their field and focus
 * goes to the first one.
 */
const EventForm = ({
  state,
  onSubmit,
  onInvalid,
  submit: submitRow,
  liveBringList,
  storedBannerUrl = null,
  email,
  headingLevel = 2,
  className,
  children,
}: EventFormProps) => {
  const { form, set, submit, privacyOpen, setPrivacyOpen } = state;
  const { register, control, formState: { errors, isDirty } } = form;
  const values = useWatch({ control }) as EventFormValues;
  const [pendingModeSwitch, setPendingModeSwitch] = useState<BringListMode | null>(null);

  // An event saved before the date window existed keeps its date; the picker
  // must not refuse to show it.
  const storedDateOutOfRange = !!values.stored_date && !!eventDateProblem(values.stored_date);
  const bounds = storedDateOutOfRange ? undefined : eventDateBounds();
  const docked = !submitRow.dockWhenDirty || isDirty;
  const barRef = useRef<HTMLDivElement>(null);

  // Toasts stack above the docked bar rather than behind it, so they need its
  // height. Only while the bar is fixed to the screen: from sm it is a row.
  useEffect(() => {
    const bar = barRef.current;
    if (!bar || !docked) return;
    const root = document.documentElement;
    const publish = () => {
      const fixed = getComputedStyle(bar).position === "fixed";
      if (fixed) root.style.setProperty("--docked-bar-height", `${bar.offsetHeight}px`);
      else root.style.removeProperty("--docked-bar-height");
    };
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(bar);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--docked-bar-height");
    };
  }, [docked]);
  const describedBy = (...ids: Array<string | false | undefined>) => ids.filter(Boolean).join(" ") || undefined;

  // Switching the photo off means "this event has no banner", rather than
  // just folding the picker away: a stored banner is cleared on save and a
  // picked one is dropped. Switching it back on starts from whatever is stored.
  const handleBannerEnabledChange = (enabled: boolean) => {
    set("banner_enabled", enabled);
    set("banner", !enabled && storedBannerUrl ? null : undefined);
  };

  // The message follows the mode only once the mode really changes, so
  // cancelling the over-claimed warning leaves both as they were.
  const switchMode = (mode: BringListMode) => {
    set("bring_list_message", messageForMode(values.bring_list_message, mode));
    set("bring_list_mode", mode);
  };

  const handleModeChange = (mode: BringListMode) => {
    const overcommitted = mode === "signup" && liveBringList?.items.some(
      (item) => item.committed_quantity > item.target_quantity,
    );
    if (overcommitted) {
      setPendingModeSwitch("signup");
      return;
    }
    switchMode(mode);
  };

  return (
    <form onSubmit={submit(onSubmit, onInvalid)} className={cn("min-w-0 space-y-6", className)} noValidate>
      <FormSection id="details-heading" headingLevel={headingLevel} title="Details">
        <div className="space-y-6">
          <div>
            <Label htmlFor="name">Event name <RequiredMark /></Label>
            <Input
              id="name"
              placeholder="Midsommar party"
              autoComplete="off"
              autoCapitalize="sentences"
              enterKeyHint="next"
              {...register("name")}
              className="mt-1.5 h-12 text-base sm:text-base"
              aria-required="true"
              aria-invalid={!!errors.name}
              aria-describedby={describedBy(errors.name && "name-error")}
            />
            <FieldError id="name-error" message={errors.name?.message} />
          </div>

          {/* The date gets a row of its own on a phone, with the two times
              side by side under it; from sm all three share one row. */}
          <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-[1.2fr_1fr_1fr] sm:gap-x-4">
            <div className="col-span-2 sm:col-span-1">
              <Label htmlFor="event_date">Date <RequiredMark /></Label>
              <Input
                id="event_date"
                type="date"
                min={bounds?.min}
                max={bounds?.max}
                {...register("event_date")}
                className="mt-1.5"
                aria-required="true"
                aria-invalid={!!errors.event_date}
                aria-describedby={describedBy(errors.event_date && "event_date-error")}
              />
              <FieldError id="event_date-error" message={errors.event_date?.message} />
            </div>
            <div className="min-w-0">
              <Label htmlFor="event_time">Starts</Label>
              <TimeField
                id="event_time"
                value={values.event_time}
                onChange={(value) => {
                  set("event_time", value);
                  if (!value) set("event_end_time", "");
                }}
                aria-label="Start time"
              />
            </div>
            <div className="min-w-0">
              <Label htmlFor="event_end_time">Ends</Label>
              <TimeField
                id="event_end_time"
                value={values.event_end_time}
                onChange={(value) => set("event_end_time", value)}
                disabled={!values.event_time}
                relativeTo={values.event_time || undefined}
                defaultOffsetMinutes={DEFAULT_DURATION_HOURS * 60}
                placeholderExample="22:30"
                aria-label="End time"
              />
              <FieldError id="event_end_time-error" message={errors.event_end_time?.message} />
            </div>
          </div>
          {values.event_time && (
            <TimeZoneNote
              value={values.timezone}
              onChange={(zone) => set("timezone", zone)}
              showDurationHint={!values.event_end_time}
            />
          )}

          <LocationField
            location={values.location}
            onLocationChange={(value) => set("location", value)}
            url={values.location_url}
            onUrlChange={(value) => set("location_url", value)}
          />

          <div>
            <Label htmlFor="description">A note for guests</Label>
            <MarkdownEditor
              id="description"
              ariaLabel="A note for guests"
              value={values.description}
              onChange={(value) => set("description", value)}
              placeholder="What should people know?"
              rows={4}
            />
          </div>

          {email && (
            <EmailField
              ref={email.ref}
              id="email"
              label="Email me the links"
              hint="Used once to send your guest and admin links. Not stored."
              value={values.email}
              onChange={(value) => set("email", value)}
              siteKey={email.siteKey}
              action="create"
              error={errors.email?.message}
            />
          )}
        </div>
      </FormSection>

      <ToggleSection
        id="photo-heading"
        headingLevel={headingLevel}
        title="Photo"
        description="A wide photo across the top of the guest page."
        switchId="banner-enabled"
        enabled={values.banner_enabled}
        onEnabledChange={handleBannerEnabledChange}
      >
        <BannerField initialUrl={storedBannerUrl} onChange={(choice) => set("banner", choice)} label={null} />
      </ToggleSection>

      <ToggleSection
        id="bring-list-heading"
        headingLevel={headingLevel}
        title="Bring list"
        description="Food, drinks or anything else guests can bring."
        switchId="bring-list-enabled"
        enabled={values.bring_list_enabled}
        onEnabledChange={(enabled) => set("bring_list_enabled", enabled)}
      >
        <div className="space-y-6">
          <BringListModeField value={values.bring_list_mode} onChange={handleModeChange} />
          <div>
            <Label htmlFor="bring-list-message">Message for guests</Label>
            <MarkdownEditor
              id="bring-list-message"
              ariaLabel="Message for guests"
              value={values.bring_list_message}
              onChange={(value) => set("bring_list_message", value)}
              placeholder="Message shown above the bring list…"
              rows={2}
            />
          </div>
          <BringSuggestions
            mode={values.bring_list_mode}
            draftItems={values.bring_items}
            onDraftItemsChange={(items) => set("bring_items", items)}
            live={liveBringList}
          />
        </div>
      </ToggleSection>

      <DisclosureSection
        id="privacy-heading"
        headingLevel={headingLevel}
        title="Privacy"
        description="A password, and what guests see of each other’s replies."
        open={privacyOpen}
        onOpenChange={setPrivacyOpen}
      >
        <div className="divide-y divide-border [&>*:first-child]:pt-0 [&>*:last-child]:pb-0 [&>*]:py-6">
          <OptionSection
            title="Password"
            description={values.has_password
              ? "Guests need the password to open the event. Changing it asks everyone for the new one."
              : "The link is usually private enough. A password adds another layer."}
          >
            <div className="flex min-h-11 items-center justify-between gap-4">
              <Label htmlFor="require-password" className="cursor-pointer text-base font-normal">Require a password</Label>
              <Switch
                id="require-password"
                checked={values.require_password}
                onCheckedChange={(checked) => {
                  set("require_password", checked);
                  form.clearErrors("password");
                }}
              />
            </div>
            {values.require_password && (
              <div className="mt-2">
                <Label htmlFor="password" className="sr-only">
                  {values.has_password ? "New password" : "Password"}
                </Label>
                <Input
                  id="password"
                  type="password"
                  autoComplete="new-password"
                  maxLength={100}
                  placeholder={values.has_password ? "New password, or leave blank to keep it" : "A simple password for guests"}
                  {...register("password", { onChange: () => form.clearErrors("password") })}
                  aria-invalid={!!errors.password}
                  aria-describedby={describedBy("password-hint", errors.password && "password-error")}
                />
                <p id="password-hint" className="mt-1.5 type-support text-muted-foreground">{PASSWORD_HINT}</p>
                <FieldError id="password-error" message={errors.password?.message} />
                {/* Only a new password can go in the link: the stored one is
                    a hash, so there is nothing to embed. */}
                {(!values.has_password || values.password.trim()) && (
                  <div className="mt-4 flex items-center justify-between gap-4">
                    <div>
                      <Label htmlFor="embed-password" className="cursor-pointer text-base font-normal">Put it in the guest link</Label>
                      <p className="type-support text-muted-foreground">Guests can open the page without typing it.</p>
                    </div>
                    <Switch
                      id="embed-password"
                      checked={values.embed_password}
                      onCheckedChange={(checked) => set("embed_password", checked)}
                    />
                  </div>
                )}
              </div>
            )}
            {!values.require_password && values.has_password && (
              <p className="mt-2 type-support text-muted-foreground">Saving removes the password, so anyone with the link can open the event.</p>
            )}
          </OptionSection>

          <OptionSection title="Guest list" description="What guests can see of each other’s replies.">
            <GuestVisibilityField value={values.guest_visibility} onChange={(value) => set("guest_visibility", value)} />
          </OptionSection>
        </div>
      </DisclosureSection>

      {/* On a phone the button is docked to the bottom edge, so it is always in
          reach; from sm it is simply the last row of the form. */}
      <div className="sm:pt-2">
        <div
          ref={barRef}
          className={cn(
            "fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 shadow-[0_-4px_16px_hsl(var(--foreground)/0.06)]",
            "sm:static sm:z-auto sm:flex sm:items-center sm:gap-4 sm:border-0 sm:bg-transparent sm:p-0 sm:shadow-none",
            !docked && "hidden",
          )}
        >
          {submitRow.caption && (
            <p className="mb-2 text-center type-support text-muted-foreground sm:order-last sm:mb-0 sm:text-left">{submitRow.caption}</p>
          )}
          <Button type="submit" size="lg" disabled={submitRow.busy} className="w-full sm:w-auto">
            {submitRow.busy ? submitRow.busyLabel : submitRow.label}
          </Button>
        </div>
        {children && <div className="space-y-1 type-support text-muted-foreground sm:mt-4">{children}</div>}
      </div>

      <AlertDialog
        open={pendingModeSwitch !== null}
        onOpenChange={(open) => {
          if (!open) setPendingModeSwitch(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Some items are over-claimed</AlertDialogTitle>
            <AlertDialogDescription>
              Guests have claimed more of some items than you asked for. Their claims stay,
              but nobody new can claim past the number you set.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                switchMode("signup");
                setPendingModeSwitch(null);
              }}
            >
              Switch anyway
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </form>
  );
};

interface BringSuggestionsProps {
  mode: BringListMode;
  draftItems: EventFormValues["bring_items"];
  onDraftItemsChange: (items: EventFormValues["bring_items"]) => void;
  live?: LiveBringList;
}

interface SuggestionRow {
  key: string;
  name: string;
  detail: string | null;
  removing: boolean;
  remove: () => void;
}

/** The suggestions under a bring list: held in the form while creating, saved as they change once the event exists. */
const BringSuggestions = ({ mode, draftItems, onDraftItemsChange, live }: BringSuggestionsProps) => {
  const [newItem, setNewItem] = useState("");
  const [newItemQty, setNewItemQty] = useState(1);
  const quantity = Math.min(Math.max(newItemQty, 1), 20);
  const signup = mode === "signup";

  const addItem = async () => {
    const trimmed = newItem.trim();
    if (!trimmed) return;
    if (live) {
      if (live.adding) return;
      if (!(await live.onAdd(trimmed, signup ? quantity : 1))) return;
    } else {
      onDraftItemsChange([...draftItems, { name: trimmed, quantity }]);
    }
    setNewItem("");
    setNewItemQty(1);
  };

  // Who claimed what is shown with each reply on the dashboard, so here an item
  // only says how far it is covered.
  const rows: SuggestionRow[] = live
    ? live.items.map((item) => ({
      key: item.id,
      name: item.item_name,
      detail: signup
        ? `${item.committed_quantity} of ${item.target_quantity} claimed`
        : item.committed_quantity > 0 ? `${item.committed_quantity} claimed` : null,
      removing: live.deletingId === item.id,
      remove: () => live.onDelete(item.id),
    }))
    : draftItems.map((item, index) => ({
      key: `${item.name}-${index}`,
      name: item.name,
      detail: signup ? `${item.quantity} ${item.quantity === 1 ? "slot" : "slots"}` : null,
      removing: false,
      remove: () => onDraftItemsChange(draftItems.filter((_, i) => i !== index)),
    }));

  return (
    <div>
      <Label htmlFor="new-bring-item">Suggestions</Label>
      <div className="mt-1.5 flex gap-2">
        <Input
          id="new-bring-item"
          placeholder={signup ? "Dessert, drinks, side dish" : "Salad, drinks, dessert"}
          value={newItem}
          enterKeyHint="done"
          onChange={(event) => setNewItem(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              void addItem();
            }
          }}
          className="min-w-0 flex-1"
        />
        {signup && (
          <Input
            type="number"
            inputMode="numeric"
            min={1}
            max={20}
            value={newItemQty}
            onChange={(event) => setNewItemQty(parseInt(event.target.value) || 1)}
            className="w-16 shrink-0"
            aria-label="Number of slots"
          />
        )}
        <Button
          type="button"
          variant="outline"
          size="icon"
          onClick={() => void addItem()}
          disabled={!newItem.trim() || !!live?.adding}
          aria-label="Add bring list item"
        >
          <Plus aria-hidden="true" />
        </Button>
      </div>
      {rows.length > 0 && (
        <ul className="mt-3 divide-y divide-border border-y border-border">
          {rows.map((row) => (
            <li key={row.key} className="flex min-h-14 items-center gap-3 py-1.5">
              <div className="min-w-0 flex-1">
                <p className="break-words">{row.name}</p>
                {row.detail && <p className="type-support text-muted-foreground">{row.detail}</p>}
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="-mr-2.5 shrink-0 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                disabled={row.removing}
                onClick={row.remove}
                aria-label={`Remove ${row.name}`}
              >
                <X />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default EventForm;
