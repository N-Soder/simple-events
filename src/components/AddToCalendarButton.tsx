import { CalendarPlus, Download, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { CalendarEvent, buildIcs, googleCalendarUrl, icsFilename } from "@/lib/ics";

/** Trigger a browser download of the event's .ics file. */
function downloadIcs(event: CalendarEvent): void {
  const blob = new Blob([buildIcs(event)], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = icsFilename(event.name);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  // Revoke on the next tick so the download has started.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

interface AddToCalendarButtonProps {
  event: CalendarEvent;
  variant?: "default" | "outline" | "secondary";
  size?: "default" | "sm" | "lg";
  className?: string;
}

/**
 * "Add to calendar" with two routes: an .ics download (Apple Calendar, Outlook,
 * anything else) and a Google Calendar link, whose web flow is far smoother
 * than downloading a file, especially on Android.
 */
const AddToCalendarButton = ({
  event,
  variant = "outline",
  size = "sm",
  className,
}: AddToCalendarButtonProps) => (
  <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <Button type="button" variant={variant} size={size} className={className}>
        <CalendarPlus className="mr-2 h-4 w-4" aria-hidden="true" />
        Add to calendar
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="start">
      <DropdownMenuItem onSelect={() => downloadIcs(event)}>
        <Download className="mr-2 h-4 w-4" aria-hidden="true" />
        Apple, Outlook, other (.ics)
      </DropdownMenuItem>
      <DropdownMenuItem asChild>
        <a href={googleCalendarUrl(event)} target="_blank" rel="noopener noreferrer">
          <ExternalLink className="mr-2 h-4 w-4" aria-hidden="true" />
          Google Calendar
        </a>
      </DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
);

export default AddToCalendarButton;
