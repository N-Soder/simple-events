import type { Ref } from "react";
import { CircleCheck } from "lucide-react";
import Section from "@/components/Section";
import AddToCalendarButton from "@/components/AddToCalendarButton";
import CopyButton, { CopyableLink } from "@/components/CopyButton";
import { Button } from "@/components/ui/button";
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
import type { CalendarEvent } from "@/lib/ics";
import type { EmailNotice } from "@/lib/email";

interface YourReplyProps {
  guestName: string;
  adults: number;
  kids: number;
  /** What the guest is bringing, already worded ("Salad", "Chairs ×2"). */
  bringing: string[];
  cancelled?: boolean;
  /**
   * The reply was sent a moment ago. The block then doubles as the
   * confirmation: it says so, shows the edit link in full and offers the
   * calendar, all things a guest wants once and not on every visit.
   */
  justSent?: boolean;
  emailNotice?: EmailNotice | null;
  manageUrl: string;
  calendarEvent: CalendarEvent;
  busy?: boolean;
  onEdit: () => void;
  onCancel: () => void;
  onReplyAgain: () => void;
  headingRef?: Ref<HTMLHeadingElement>;
  className?: string;
}

const YOUR_REPLY_ID = "your-reply";

const headCount = (adults: number, kids: number) =>
  `${adults} adult${adults !== 1 ? "s" : ""}${kids > 0 ? `, ${kids} kid${kids !== 1 ? "s" : ""}` : ""}`;

/**
 * A returning guest's answer to "did I reply?", in the first screen of the
 * event page, with the two things they might want to do about it.
 */
const YourReply = ({
  guestName,
  adults,
  kids,
  bringing,
  cancelled,
  justSent,
  emailNotice,
  manageUrl,
  calendarEvent,
  busy,
  onEdit,
  onCancel,
  onReplyAgain,
  headingRef,
  className,
}: YourReplyProps) => {
  if (cancelled) {
    return (
      <Section
        variant="boxed"
        id={YOUR_REPLY_ID}
        titleId="your-reply-heading"
        headingRef={headingRef}
        className={className}
        title="Your reply"
        description="You cancelled your reply, and anything you were bringing is free for someone else."
        action={<Button onClick={onReplyAgain} disabled={busy}>Reply again</Button>}
      />
    );
  }

  // Cancelling sits at the foot of the block, away from "Change reply": it is
  // the less common choice, and on a phone the two side by side do not fit.
  const cantMakeIt = (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant="ghost" className="px-3 text-muted-foreground hover:bg-destructive/10 hover:text-destructive" disabled={busy}>
          Can’t make it
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Cancel your reply?</AlertDialogTitle>
          <AlertDialogDescription>
            Your host will see that you can’t make it, and anything you said you would bring is freed up. You can reply again later.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep my reply</AlertDialogCancel>
          <AlertDialogAction onClick={onCancel} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
            Cancel reply
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );

  return (
    <Section
      variant="boxed"
      id={YOUR_REPLY_ID}
      titleId="your-reply-heading"
      headingRef={headingRef}
      className={className}
      title={justSent ? (
        <span className="flex items-start gap-2">
          <CircleCheck className="mt-1 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
          <span>You’re on the list, {guestName}</span>
        </span>
      ) : "Your reply"}
      description={justSent ? "Your host has your reply." : undefined}
      action={<Button variant="outline" onClick={onEdit}>Change reply</Button>}
    >
      {justSent && emailNotice && (
        <p role="status" className="mb-4 rounded-md bg-muted px-4 py-3 type-support">
          {emailNotice.status === "sent"
            ? <>We’ve emailed your confirmation to <span className="font-medium">{emailNotice.address}</span>.</>
            : "We couldn’t send the email. Save the link below instead."}
        </p>
      )}

      <dl className="divide-y divide-border">
        {!justSent && (
          <div className="flex justify-between gap-4 pb-3">
            <dt className="text-muted-foreground">Name</dt>
            <dd className="min-w-0 break-words text-right font-medium">{guestName}</dd>
          </div>
        )}
        <div className="flex justify-between gap-4 py-3 first:pt-0 last:pb-0">
          <dt className="text-muted-foreground">Coming</dt>
          <dd className="text-right font-medium">{headCount(adults, kids)}</dd>
        </div>
        {bringing.length > 0 && (
          <div className="flex justify-between gap-4 pt-3">
            <dt className="text-muted-foreground">Bringing</dt>
            <dd className="min-w-0 break-words text-right font-medium">{bringing.join(", ")}</dd>
          </div>
        )}
      </dl>

      {justSent ? (
        <>
          <div className="mt-5 border-t border-border pt-5">
            <h3 className="type-body font-sans font-semibold">Your private edit link</h3>
            <p className="mt-1 type-support text-muted-foreground">
              This device remembers your reply. To change it from another device, save this link.
            </p>
            <CopyableLink className="mt-3" value={manageUrl} label="Copy your edit link" successMessage={null} />
          </div>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
            <AddToCalendarButton size="default" event={calendarEvent} />
            <div className="-mr-3">{cantMakeIt}</div>
          </div>
        </>
      ) : (
        <div className="mt-4 border-t border-border pt-3">
          {/* Negative margins line the ghost buttons' text up with the rows above. */}
          <div className="-mx-3 flex flex-wrap items-center justify-between gap-x-2">
            <CopyButton value={manageUrl} label="Copy your edit link" showLabel variant="ghost" successMessage={null} className="px-3 text-muted-foreground hover:text-foreground" />
            {cantMakeIt}
          </div>
        </div>
      )}
    </Section>
  );
};

export default YourReply;
