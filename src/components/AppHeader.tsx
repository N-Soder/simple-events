import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, ArrowUpRight, Github } from "lucide-react";
import Logo from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { REPO_URL } from "@/lib/links";
import { getMyEvents } from "@/lib/myEvents";
import { cn } from "@/lib/utils";

// The header sits on the same measure as the page under it, so the logo lines
// up with the content's left edge. The landing page keeps its wider frame.
const MEASURE = {
  reading: "page-reading",
  working: "page-working",
  wide: "mx-auto w-full max-w-6xl px-4 sm:px-6",
} as const;

interface AppHeaderProps {
  backTo?: string;
  backLabel?: string;
  showCreate?: boolean;
  showMyEvents?: boolean;
  showGitHub?: boolean;
  /** The event's guest page, shown on its dashboard so the host can see what guests see. */
  guestPageHref?: string;
  measure?: keyof typeof MEASURE;
}

const AppHeader = ({
  backTo,
  backLabel = "Back",
  showCreate = false,
  showMyEvents = false,
  showGitHub = false,
  guestPageHref,
  measure = "reading",
}: AppHeaderProps) => {
  const [hasMyEvents] = useState(() => showMyEvents && getMyEvents().length > 0);

  return (
    <header className="border-b border-border/70 bg-background/80 backdrop-blur-md">
      <div className={cn(MEASURE[measure], "flex h-16 items-center justify-between gap-2")}>
        {backTo ? (
          <Button asChild variant="ghost" className="-ml-3 text-muted-foreground hover:text-foreground">
            <Link to={backTo}>
              <ArrowLeft aria-hidden="true" />
              {backLabel}
            </Link>
          </Button>
        ) : (
          <Link to="/" className="flex min-h-11 items-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4">
            <Logo className="h-6 w-auto sm:h-7" />
          </Link>
        )}

        {(showCreate || hasMyEvents || showGitHub || guestPageHref) && (
          <nav aria-label="Primary" className="flex items-center gap-0.5 sm:gap-2">
            {hasMyEvents && (
              // Beside the guest page link there is no room for both on a phone.
              <Button asChild variant="ghost" size="sm" className={guestPageHref ? "max-sm:hidden" : "max-sm:px-2"}>
                <Link to="/my-events">Your events</Link>
              </Button>
            )}
            {guestPageHref && (
              <Button asChild variant="outline" size="sm" className="bg-card">
                <Link to={guestPageHref}>
                  Guest page
                  <ArrowUpRight aria-hidden="true" />
                </Link>
              </Button>
            )}
            {showGitHub && (
              <Button asChild variant="outline" size="sm" className="bg-card max-sm:w-10 max-sm:px-0">
                <a href={REPO_URL} target="_blank" rel="noopener noreferrer" aria-label="GitHub">
                  <Github aria-hidden="true" />
                  <span className="max-sm:sr-only">GitHub</span>
                </a>
              </Button>
            )}
            {showCreate && (
              <Button asChild size="sm">
                <Link to="/create">Create event</Link>
              </Button>
            )}
          </nav>
        )}
      </div>
    </header>
  );
};

export default AppHeader;
