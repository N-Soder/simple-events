import { useLocation, Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import AppHeader from "@/components/AppHeader";
import { Button } from "@/components/ui/button";
import { usePageTitle, withSiteName } from "@/hooks/use-page-title";

const NotFound = () => {
  const location = useLocation();
  const isEventNotFound = (location.state as { type?: string } | null)?.type === "event";
  usePageTitle(withSiteName(isEventNotFound ? "Event unavailable" : "Page not found"));

  return (
    <main id="main-content" className="min-h-[100dvh] bg-background">
      <AppHeader />
      <div className="page-reading py-16">
        <h1 className="type-title">
          {isEventNotFound ? "This event is no longer here" : "There’s nothing at this address"}
        </h1>
        <p className="mt-3 text-muted-foreground">
          {isEventNotFound
            ? "The link may be incomplete, or the event was deleted. Events are automatically removed 90 days after they happen."
            : "Check the address, or return home to start a new event."}
        </p>
        <Button asChild className="mt-6">
          <Link to="/"><ArrowLeft aria-hidden="true" />Return home</Link>
        </Button>
      </div>
    </main>
  );
};

export default NotFound;
