import { useState, type ReactNode, type Ref } from "react";
import { useWatch, type FieldErrors } from "react-hook-form";
import { CalendarDays, Clock, Eye, LockKeyhole, Plus, Trash2, X } from "lucide-react";
import BannerField from "@/components/BannerField";
import type { BringItem } from "@/components/BringListSection";
import BringListModeField from "@/components/BringListModeField";
import EmailField, { type EmailFieldHandle } from "@/components/EmailField";
import { DisclosureSection, FormSection, OptionSection, ToggleSection } from "@/components/FormSections";
import GuestVisibilityField from "@/components/GuestVisibilityField";
import LocationField from "@/components/LocationField";
import MarkdownEditor from "@/components/MarkdownEditor";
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
import { Badge } from "@/components/ui/badge";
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

interface EventFormProps {
  state: EventFormState;
  /**
   * Which page the form is on. Creating and editing an event are one form;
   * this only chooses between their wordings where they still differ.
   */
  mode: "create" | "edit";
  onSubmit: (values: EventFormOutput) => unknown;
  onInvalid?: (errors: FieldErrors<EventFormValues>) => void;
  /** The saved bring list, on an event that already exists. Without it suggestions are held in the form. */
  liveBringList?: LiveBringList;
  /** The banner already stored for the event. */
  storedBannerUrl?: string | null;
  /** The "email me the links" field, where this deployment can send email. */
  email?: { ref: Ref<EmailFieldHandle>; siteKey: string };
  /** Section anchors for in-page navigation. */
  anchors?: { details: string; banner: string; bringList: string; privacy: string };
  className?: string;
  /** The submit row and anything under it. */
  children: ReactNode;
}

const EventForm = ({
  state,
  mode,
  onSubmit,
  onInvalid,
  liveBringList,
  storedBannerUrl = null,
  email,
  anchors,
  className,
  children,
}: EventFormProps) => {
  const { form, set, submit, privacyOpen, setPrivacyOpen } = state;
  const { register, control, formState: { errors } } = form;
  const values = useWatch({ control }) as EventFormValues;
  const [pendingModeSwitch, setPendingModeSwitch] = useState<BringListMode | null>(null);

  const editing = mode === "edit";
  const storedDateOutOfRange = !!values.stored_date && !!eventDateProblem(values.stored_date);
  const bounds = storedDateOutOfRange ? undefined : eventDateBounds();

  // Switching the banner off means "this event has no banner", rather than
  // just folding the picker away; switching it back on starts from whatever
  // is stored.
  const handleBannerEnabledChange = (enabled: boolean) => {
    set("banner_enabled", enabled);
    set("banner", enabled ? undefined : null);
  };

  const handleModeChange = (mode: BringListMode) => {
    set("bring_list_message", messageForMode(values.bring_list_message, mode));
    const overcommitted = mode === "signup" && liveBringList?.items.some(
      (item) => item.committed_quantity > item.target_quantity,
    );
    if (overcommitted) {
      setPendingModeSwitch("signup");
      return;
    }
    set("bring_list_mode", mode);
  };

  return (
    <form onSubmit={submit(onSubmit, onInvalid)} className={className} noValidate>
      <FormSection
        id="details-heading"
        anchor={anchors?.details}
        title="Event details"
        description="Only the event name and date are required."
      >
        <div className="space-y-6">
          <div>
            <Label htmlFor="name">Event name{!editing && <> <span aria-hidden="true">*</span></>}</Label>
            <Input
              id="name"
              placeholder={editing ? undefined : "Midsommar Party"}
              {...register("name")}
              className="mt-1.5 h-12 text-base sm:text-base"
              aria-invalid={!!errors.name}
              aria-describedby={errors.name ? "name-error" : undefined}
            />
            {!editing && errors.name && <p id="name-error" className="field-error">{errors.name.message}</p>}
          </div>

          <div className="grid gap-4 sm:grid-cols-[1.15fr_1fr_1fr]">
            <div>
              <Label htmlFor="event_date"><CalendarDays className="mr-1.5 inline h-4 w-4" />Date{!editing && <> <span aria-hidden="true">*</span></>}</Label>
              <Input
                id="event_date"
                type="date"
                min={bounds?.min}
                max={bounds?.max}
                {...register("event_date")}
                className="mt-1.5"
                aria-invalid={!!errors.event_date}
                aria-describedby={errors.event_date ? "date-error" : undefined}
              />
              {!editing && errors.event_date && <p id="date-error" className="field-error">{errors.event_date.message}</p>}
            </div>
            <div>
              <Label htmlFor="event_time"><Clock className="mr-1.5 inline h-4 w-4" />Starts</Label>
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
            <div>
              <Label htmlFor="event_end_time"><Clock className="mr-1.5 inline h-4 w-4" />Ends</Label>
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
              {errors.event_end_time && <p className="field-error">{errors.event_end_time.message}</p>}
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
        id="banner-heading"
        anchor={anchors?.banner}
        title="Event banner"
        description="Add a wide photo to the top of the guest page."
        switchId="banner-enabled"
        switchLabel="Add an event banner"
        enabled={values.banner_enabled}
        onEnabledChange={handleBannerEnabledChange}
      >
        <BannerField initialUrl={storedBannerUrl} onChange={(choice) => set("banner", choice)} label={null} />
      </ToggleSection>

      <ToggleSection
        id="bring-list-heading"
        anchor={anchors?.bringList}
        title="Bring list"
        description="Coordinate food, drinks, or anything else guests can contribute."
        switchId="bring-list-enabled"
        switchLabel="Enable bring list"
        enabled={values.bring_list_enabled}
        onEnabledChange={(enabled) => set("bring_list_enabled", enabled)}
      >
        <div className="space-y-4">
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
        id="access-heading"
        anchor={anchors?.privacy}
        title="Access & privacy"
        description="Control passwords and what guests can see about other replies."
        open={privacyOpen}
        onOpenChange={setPrivacyOpen}
      >
        <div className="space-y-8">
          <OptionSection
            icon={LockKeyhole}
            title="Guest password"
            description={values.has_password
              ? "Guests need the password to open the event. Changing it asks everyone for the new one."
              : "The shared link is usually private enough. Add a password for another layer."}
          >
            <div className="flex items-center justify-between rounded-md bg-muted/45 px-4 py-3">
              <Label htmlFor="require-password" className="cursor-pointer">Require a password</Label>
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
              <div className="mt-3 space-y-3">
                <Label htmlFor="password" className="sr-only">
                  {values.has_password ? "New password" : "Password"}
                </Label>
                <Input
                  id="password"
                  type="password"
                  autoComplete="new-password"
                  maxLength={100}
                  placeholder={values.has_password ? "New password (leave blank to keep the current one)" : "A simple password for guests"}
                  {...register("password", { onChange: () => form.clearErrors("password") })}
                  aria-invalid={!!errors.password}
                  aria-describedby={errors.password ? "password-hint password-error" : "password-hint"}
                />
                <p id="password-hint" className="text-xs text-muted-foreground">{PASSWORD_HINT}</p>
                {errors.password && <p id="password-error" className="field-error">{errors.password.message}</p>}
                {(!editing || values.password.trim()) && (
                  <div className="flex items-center justify-between gap-4 rounded-md border border-border px-4 py-3">
                    <div>
                      <Label htmlFor="embed-password" className="cursor-pointer">Put it in the guest link</Label>
                      <p className="mt-0.5 text-xs text-muted-foreground">Guests can open the page without typing it.</p>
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
              <p className="mt-3 text-sm text-muted-foreground">Saving removes the password, so anyone with the link can open the event.</p>
            )}
          </OptionSection>

          <OptionSection
            icon={Eye}
            title="Guest list privacy"
            description={editing ? "Names, totals, or nothing at all." : "Choose what guests can see about other replies."}
          >
            <GuestVisibilityField value={values.guest_visibility} onChange={(value) => set("guest_visibility", value)} />
          </OptionSection>
        </div>
      </DisclosureSection>

      {children}

      <AlertDialog
        open={pendingModeSwitch !== null}
        onOpenChange={(open) => {
          if (!open) setPendingModeSwitch(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Some slots are over-committed</AlertDialogTitle>
            <AlertDialogDescription>
              One or more items have more commitments than available slots. Existing commitments stay,
              but no new ones can exceed the cap.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                set("bring_list_mode", "signup");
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

/** The suggestions under a bring list: held in the form while creating, saved as they change once the event exists. */
const BringSuggestions = ({ mode, draftItems, onDraftItemsChange, live }: BringSuggestionsProps) => {
  const [newItem, setNewItem] = useState("");
  const [newItemQty, setNewItemQty] = useState(1);
  const quantity = Math.min(Math.max(newItemQty, 1), 20);

  const addItem = async () => {
    const trimmed = newItem.trim();
    if (!trimmed) return;
    if (live) {
      if (live.adding) return;
      if (!(await live.onAdd(trimmed, mode === "signup" ? quantity : 1))) return;
    } else {
      onDraftItemsChange([...draftItems, { name: trimmed, quantity }]);
    }
    setNewItem("");
    setNewItemQty(1);
  };

  return (
    <div>
      <Label htmlFor="new-bring-item">Suggestions</Label>
      <div className="mt-1.5 flex gap-2">
        <Input
          id="new-bring-item"
          placeholder={mode === "signup" ? "Dessert, drinks, side dish" : "Salad, drinks, dessert"}
          value={newItem}
          onChange={(event) => setNewItem(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              void addItem();
            }
          }}
          className="flex-1"
        />
        {mode === "signup" && (
          <Input
            type="number"
            min={1}
            max={20}
            value={newItemQty}
            onChange={(event) => setNewItemQty(parseInt(event.target.value) || 1)}
            className="w-20"
            aria-label="Number of slots"
          />
        )}
        <Button
          type="button"
          variant="outline"
          size="icon"
          onClick={() => void addItem()}
          disabled={live ? !newItem.trim() || live.adding : false}
          aria-label="Add bring list item"
        >
          <Plus />
        </Button>
      </div>
      {live ? (
        live.items.length > 0 && (
          <ul className="mt-3 divide-y divide-border rounded-md border border-border">
            {live.items.map((item) => {
              const covered = mode === "signup" && item.committed_quantity >= item.target_quantity;
              const notedCommitments = item.commitments.filter((commitment) => commitment.note);
              return (
                <li key={item.id} className="flex items-start justify-between gap-3 px-3 py-2.5 text-sm">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{item.item_name}</span>
                      {mode === "signup" && (
                        <Badge variant={covered ? "default" : "secondary"}>
                          {item.committed_quantity}/{item.target_quantity} claimed
                        </Badge>
                      )}
                    </div>
                    {item.commitments.length > 0 && (
                      <p className="mt-1 text-muted-foreground">
                        {item.commitments.map((commitment) =>
                          mode === "signup" && commitment.quantity > 1
                            ? `${commitment.guest_name} ×${commitment.quantity}`
                            : commitment.guest_name,
                        ).join(", ")}
                      </p>
                    )}
                    {notedCommitments.length > 0 && (
                      <p className="mt-1 italic text-muted-foreground">
                        {notedCommitments.map((commitment) =>
                          `${commitment.guest_name}: “${commitment.note}”`,
                        ).join(" · ")}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    className="shrink-0 rounded-sm p-1 text-muted-foreground hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                    disabled={live.deletingId === item.id}
                    onClick={() => live.onDelete(item.id)}
                    aria-label={`Remove ${item.item_name}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              );
            })}
          </ul>
        )
      ) : (
        draftItems.length > 0 && (
          <ul className="mt-3 divide-y divide-border rounded-md border border-border">
            {draftItems.map((item, index) => (
              <li key={`${item.name}-${index}`} className="flex items-center gap-3 px-3 py-2 text-sm">
                <span className="flex-1">{item.name}{mode === "signup" && item.quantity > 1 ? ` ×${item.quantity}` : ""}</span>
                <button
                  type="button"
                  onClick={() => onDraftItemsChange(draftItems.filter((_, i) => i !== index))}
                  className="rounded-sm p-1 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  aria-label={`Remove ${item.name}`}
                >
                  <X className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        )
      )}
    </div>
  );
};

export default EventForm;
