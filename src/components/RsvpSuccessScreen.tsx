import { Check, Copy, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import Section from "@/components/Section";
import { useToast } from "@/hooks/use-toast";
import AddToCalendarButton from "@/components/AddToCalendarButton";
import { CalendarEvent } from "@/lib/ics";
import type { EmailNotice } from "@/lib/email";

interface RsvpSuccessScreenProps {
  guestName: string;
  adults: number;
  kids: number;
  claimedItems: string[];
  manageUrl: string;
  calendarEvent: CalendarEvent;
  onViewEvent: () => void;
  emailNotice?: EmailNotice | null;
}

const RsvpSuccessScreen = ({
  guestName,
  adults,
  kids,
  claimedItems,
  manageUrl,
  calendarEvent,
  onViewEvent,
  emailNotice,
}: RsvpSuccessScreenProps) => {
  const { toast } = useToast();

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(manageUrl);
      toast({ title: "Edit link copied" });
    } catch {
      toast({ title: "Couldn't copy", description: "Please copy the link manually.", variant: "destructive" });
    }
  };

  return (
    <div className="page-reading py-12 sm:py-16">
      <div>
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-primary text-primary-foreground"><Check className="h-5 w-5" /></span>
        <p className="eyebrow mt-6">Reply saved</p>
        <h1 className="type-title mt-3">You’re on the guest list.</h1>
        <p className="mt-3 text-lg text-muted-foreground">Thanks, {guestName}. Your host has your reply.</p>
        {emailNotice && (
          <p role="status" className="mt-5 rounded-md border border-border bg-muted/45 px-4 py-3 text-sm leading-6">
            {emailNotice.status === "sent"
              ? <>We’ve emailed your confirmation to <span className="font-medium">{emailNotice.address}</span>.</>
              : "We couldn’t send the email. Save the link below instead."}
          </p>
        )}
      </div>

      <Section variant="boxed" className="mt-9" title="Your reply">
        <dl className="divide-y divide-border">
          <div className="flex justify-between gap-4 pb-3">
            <dt className="text-muted-foreground">Name</dt>
            <dd className="font-medium">{guestName}</dd>
          </div>
          <div className="flex justify-between gap-4 py-3">
            <dt className="text-muted-foreground">Guests</dt>
            <dd className="font-medium">
              {adults} adult{adults !== 1 ? "s" : ""}
              {kids > 0 ? `, ${kids} kid${kids !== 1 ? "s" : ""}` : ""}
            </dd>
          </div>
          {claimedItems.length > 0 && (
            <div className="flex justify-between gap-4 py-3">
              <dt className="text-muted-foreground">Bringing</dt>
              <dd className="text-right font-medium">{claimedItems.join(", ")}</dd>
            </div>
          )}
        </dl>
        <div className="mt-3 border-t border-border pt-5">
          <AddToCalendarButton event={calendarEvent} />
        </div>
      </Section>

      <Section
        variant="boxed"
        className="mt-4"
        title="Your private edit link"
        description="You can change your reply from this device at any time. To edit from another device, save the link below, or contact the host."
      >
        <button
          type="button"
          className="flex min-h-11 w-full items-center gap-2 rounded-md bg-muted px-3 py-2 text-left font-mono text-xs transition-colors hover:bg-muted/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          title="Copy link"
          onClick={copyLink}
          aria-label="Copy your private edit link"
        >
          <span className="flex-1 truncate text-muted-foreground">
            {(() => {
              try {
                const url = new URL(manageUrl);
                const hash = url.hash; // e.g. #manage=abc.def
                const token = hash.slice(1, 13) + "…"; // first 12 chars of hash content
                return `${url.hostname}${url.pathname.slice(0, 18)}…#${token}`;
              } catch {
                return manageUrl.slice(0, 30) + "…";
              }
            })()}
          </span>
          <Copy className="h-4 w-4 shrink-0 text-muted-foreground" />
        </button>
      </Section>

      <Button className="mt-6 w-full sm:w-auto" size="lg" onClick={onViewEvent}>
        View event details
        <ArrowRight className="ml-2 h-4 w-4" />
      </Button>
    </div>
  );
};

export default RsvpSuccessScreen;
