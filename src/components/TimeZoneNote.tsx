import { lazy, Suspense, useState } from "react";
import { offsetLabel, prettyZone } from "@/lib/timezone";
import { DEFAULT_DURATION_HOURS } from "@/lib/ics";

// The picker carries a searchable list of every zone, which most hosts never
// open, so it is only fetched once someone does.
const TimezoneSelect = lazy(() => import("@/components/TimezoneSelect"));

interface TimeZoneNoteProps {
  value: string;
  onChange: (zone: string) => void;
  /** Mention the fallback event length, shown only when no end time is set. */
  showDurationHint?: boolean;
}

/**
 * A quiet one-line statement of the event's time zone that opens into a picker
 * when clicked.
 *
 * The zone is almost always already correct, so it does not deserve a labelled
 * field and two lines of explanation competing with the date and time. It
 * explains itself only once someone asks.
 */
const TimeZoneNote = ({ value, onChange, showDurationHint }: TimeZoneNoteProps) => {
  const [open, setOpen] = useState(false);
  const offset = offsetLabel(value);

  return (
    <div className="-mt-3">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="inline-flex min-h-11 items-center rounded-sm type-support text-muted-foreground underline decoration-dotted underline-offset-4 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        Times in {prettyZone(value)}
        {offset ? ` (${offset})` : ""}
      </button>

      {open && (
        <div className="mt-1">
          <p className="type-support text-muted-foreground">
            Calendar exports use this zone, so guests elsewhere in the world see the
            right local time. It defaults to yours. Change it if the event is
            somewhere else.
          </p>
          <Suspense fallback={<div className="mt-1.5 h-11 w-full rounded-md border border-input bg-background" aria-hidden="true" />}>
            <TimezoneSelect value={value} onChange={onChange} />
          </Suspense>
          {showDurationHint && (
            <p className="mt-2 type-support text-muted-foreground">
              With no end time, calendar entries are {DEFAULT_DURATION_HOURS} hours long.
            </p>
          )}
        </div>
      )}
    </div>
  );
};

export default TimeZoneNote;
