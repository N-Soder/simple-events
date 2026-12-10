import { useId } from "react";
import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";

/**
 * The one surface every page is built from.
 *
 * Most sections are `plain`: a heading, an optional line under it and the
 * content, set apart from what came before by space and a single rule rather
 * than a box. A box is kept for things that are separately actionable, a form
 * the person fills in or a link to copy (`boxed`), and for the one thing that
 * is separately dangerous, deleting (`danger`). Having one component is what
 * stops a new screen growing its own card style by accident.
 */

export type SectionVariant = "plain" | "boxed" | "danger";

interface SectionProps {
  title: ReactNode;
  /** Id of the heading. The section is labelled by it, so tests and links can find it. */
  titleId?: string;
  /** Anchor for in-page navigation. */
  id?: string;
  description?: ReactNode;
  /** A control that sits beside the heading, such as the switch that turns the section on. */
  action?: ReactNode;
  variant?: SectionVariant;
  /**
   * Folds the body away behind the heading until it is wanted. The section is
   * still in play while closed; only its controls are out of the way.
   */
  collapsible?: { open: boolean; onOpenChange: (open: boolean) => void };
  className?: string;
  children?: ReactNode;
}

const VARIANT: Record<SectionVariant, string> = {
  plain: "border-t border-border pt-6",
  boxed: "rounded-lg border border-border bg-card p-5 sm:p-6",
  danger: "rounded-lg border border-destructive/30 bg-card p-5 sm:p-6",
};

const Section = ({
  title,
  titleId,
  id,
  description,
  action,
  variant = "plain",
  collapsible,
  className,
  children,
}: SectionProps) => {
  const fallbackId = useId();
  const headingId = titleId ?? `section-${fallbackId}`;
  const descriptionId = `${headingId}-description`;

  const descriptionLine = description ? (
    <p id={descriptionId} className="type-support mt-1 text-muted-foreground">{description}</p>
  ) : null;

  const sectionClass = cn(VARIANT[variant], id && "scroll-mt-24", className);

  if (collapsible) {
    return (
      <section id={id} className={sectionClass} aria-labelledby={headingId}>
        <Collapsible open={collapsible.open} onOpenChange={collapsible.onOpenChange}>
          <h2 id={headingId} className="type-section">
            <CollapsibleTrigger asChild>
              <button
                type="button"
                aria-describedby={description ? descriptionId : undefined}
                className="-mx-2 flex min-h-11 w-[calc(100%+1rem)] items-center justify-between gap-4 rounded-md px-2 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {title}
                <ChevronDown
                  className={cn(
                    "h-5 w-5 shrink-0 text-muted-foreground transition-transform duration-200",
                    collapsible.open && "rotate-180",
                  )}
                  aria-hidden="true"
                />
              </button>
            </CollapsibleTrigger>
          </h2>
          {descriptionLine}
          <CollapsibleContent>
            <div className="mt-6">{children}</div>
          </CollapsibleContent>
        </Collapsible>
      </section>
    );
  }

  return (
    <section id={id} className={sectionClass} aria-labelledby={headingId}>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h2 id={headingId} className="type-section">{title}</h2>
          {descriptionLine}
        </div>
        {action && <div className="flex shrink-0 items-center pt-0.5">{action}</div>}
      </div>
      {children && <div className="mt-6">{children}</div>}
    </section>
  );
};

export default Section;
