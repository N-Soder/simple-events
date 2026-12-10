import { Pencil, XCircle, RotateCcw } from "lucide-react";
import Section from "@/components/Section";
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

interface RsvpSummaryCardProps {
  guestName: string;
  adults: number;
  kids: number;
  claimedItems: Array<{ id: string; item_id: string; item_name: string; quantity: number }>;
  cancelled?: boolean;
  onEdit: () => void;
  onCancel?: () => void;
  onReRsvp?: () => void;
}

const RsvpSummaryCard = ({
  guestName,
  adults,
  kids,
  claimedItems,
  cancelled,
  onEdit,
  onCancel,
  onReRsvp,
}: RsvpSummaryCardProps) => {
  if (cancelled) {
    return (
      <Section
        variant="boxed"
        className="mt-6"
        title={<>Your reply <span className="ml-1 text-sm font-medium text-muted-foreground">Cancelled</span></>}
        action={onReRsvp && (
          <Button variant="outline" size="sm" onClick={onReRsvp}>
            <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
            Reply again
          </Button>
        )}
      >
        <p className="text-muted-foreground">You cancelled your reply to this event.</p>
      </Section>
    );
  }

  return (
    <Section
      variant="boxed"
      className="mt-6"
      title="Your reply"
      action={
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={onEdit}>
            <Pencil className="mr-1.5 h-3.5 w-3.5" />
            Change reply
          </Button>
          {onCancel && (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="outline" size="sm" className="text-destructive border-destructive/30 hover:bg-destructive/10">
                  <XCircle className="mr-1.5 h-3.5 w-3.5" />
                  Cancel reply
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Cancel your reply?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This cancels your reply and releases anything you said you would bring. You can reply again later.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Keep reply</AlertDialogCancel>
                  <AlertDialogAction onClick={onCancel} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
                    Yes, cancel
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </div>
      }
    >
      <dl className="divide-y divide-border">
        <div className="flex justify-between gap-4 pb-3">
          <dt className="text-muted-foreground">Name</dt>
          <dd className="font-medium">{guestName}</dd>
        </div>
        <div className="flex justify-between gap-4 py-3 last:pb-0">
          <dt className="text-muted-foreground">Guests</dt>
          <dd className="font-medium">
            {adults} adult{adults !== 1 ? "s" : ""}
            {kids > 0 ? `, ${kids} kid${kids !== 1 ? "s" : ""}` : ""}
          </dd>
        </div>
        {claimedItems.length > 0 && (
          <div className="flex justify-between gap-4 pt-3">
            <dt className="text-muted-foreground">Bringing</dt>
            <dd className="text-right font-medium">
              {claimedItems.map((i) => i.quantity > 1 ? `${i.item_name} ×${i.quantity}` : i.item_name).join(", ")}
            </dd>
          </div>
        )}
      </dl>
    </Section>
  );
};

export default RsvpSummaryCard;
