import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Laptop, MoreHorizontal, Trash2 } from "lucide-react";
import AppHeader from "@/components/AppHeader";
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
} from "@/components/ui/alert-dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import CopyButton from "@/components/CopyButton";
import { usePageTitle, withSiteName } from "@/hooks/use-page-title";
import { adminPath } from "@/lib/adminToken";
import { formatEventDate } from "@/lib/eventDate";
import { getMyEvents, removeMyEvent, StoredEvent } from "@/lib/myEvents";

function isPast(date: string, now = new Date()): boolean {
  const parsed = new Date(`${date}T23:59:59`);
  return !Number.isNaN(parsed.getTime()) && parsed < now;
}

const MyEventsPage = () => {
  const [events, setEvents] = useState<StoredEvent[]>(() => getMyEvents());
  // The event stays set after the dialog closes, so its name is still there
  // while the dialog animates out.
  const [eventToRemove, setEventToRemove] = useState<StoredEvent | null>(null);
  const [removeDialogOpen, setRemoveDialogOpen] = useState(false);
  usePageTitle(withSiteName("Your events"));

  const handleForget = (id: string) => {
    removeMyEvent(id);
    setEvents(getMyEvents());
  };

  return (
    <main id="main-content" className="min-h-[100dvh] bg-background">
      <AppHeader showCreate />
      <div className="page-reading py-10 sm:py-14">
        <header className="mb-8">
          <h1 className="type-title">Your events</h1>
          <p className="type-body mt-3 text-muted-foreground">
            The events you created in this browser. They are saved on this device only.
          </p>
        </header>

        {events.length === 0 ? (
          <Section
            title="Nothing saved here yet"
            description="Events you create are listed here. If you created one in a different browser or cleared your browsing data, you'll need the admin link you saved at the time."
          >
            <Button asChild>
              <Link to="/create">Create an event <ArrowRight aria-hidden="true" /></Link>
            </Button>
          </Section>
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {events.map((event) => {
              const past = isPast(event.event_date);
              return (
                <li key={event.id} className="py-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="type-section break-words">{event.name}</h2>
                      <p className="type-support text-muted-foreground">
                        {formatEventDate(event.event_date)}
                        {past && " · past"}
                      </p>
                    </div>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="-mr-2.5 -mt-2 shrink-0 text-muted-foreground"
                          aria-label={`Options for ${event.name}`}
                        >
                          <MoreHorizontal aria-hidden="true" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="min-w-52">
                        <DropdownMenuItem
                          onSelect={() => { setEventToRemove(event); setRemoveDialogOpen(true); }}
                          className="text-destructive focus:bg-destructive/10 focus:text-destructive"
                        >
                          <Trash2 className="mr-2 h-4 w-4" aria-hidden="true" />
                          Remove from this list
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                  <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                    <Button asChild>
                      <Link to={adminPath(event.id, event.admin_token)}>
                        Open dashboard <ArrowRight aria-hidden="true" />
                      </Link>
                    </Button>
                    <CopyButton
                      value={event.guest_link}
                      label="Copy guest link"
                      showLabel
                      successMessage={null}
                      className="w-full sm:w-auto"
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        <div className="mt-8 flex items-start gap-3 type-support text-muted-foreground">
          <Laptop className="mt-1 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>
            This list is stored in this browser only. It isn't an account, and it doesn't sync.
            Clearing your browsing data removes it, and some browsers drop stored data after a
            few weeks of not visiting. Keep a copy of any admin link you care about.
          </p>
        </div>
      </div>

      <AlertDialog open={removeDialogOpen} onOpenChange={setRemoveDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove “{eventToRemove?.name}” from this list?</AlertDialogTitle>
            <AlertDialogDescription>
              This only forgets the event on this device. The event itself, its RSVPs
              and its links all keep working. If you haven't saved the admin link
              elsewhere, you won't be able to get back to it.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => eventToRemove && handleForget(eventToRemove.id)}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Remove from list
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  );
};

export default MyEventsPage;
