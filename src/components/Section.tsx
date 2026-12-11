import { useId } from "react";
import type { ReactNode, Ref } from "react";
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
   * 1 when the section is the whole page, such as the password form, so its
   * heading is the page title; 3 when it sits inside another section, such as
   * the event form under the dashboard's "Edit event". Otherwise an h2. Levels
   * 2 and 3 look the same: the outline is for assistive tech, not for size.
   */
  headingLevel?: 1 | 2 | 3;
  /**
   * Folds the body away behind the heading until it is wanted. The section is
   * still in play while closed; only its controls are out of the way.
   */
  collapsible?: { open: boolean; onOpenChange: (open: boolean) => void };
  /**
   * Lets the page move focus to the heading, so someone using a keyboard or a
   * screen reader lands on what just changed. The heading becomes focusable
   * from script only, never a tab stop.
   */
  headingRef?: Ref<HTMLHeadingElement>;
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
  headingLevel = 2,
  collapsible,
  headingRef,
  className,
  children,
}: SectionProps) => {
  const fallbackId = useId();
  const headingId = titleId ?? `section-${fallbackId}`;
  const descriptionId = `${headingId}-description`;

  const descriptionLine = description ? (
    <p id={descriptionId} className={cn("type-support text-muted-foreground", headingLevel === 1 ? "mt-2" : "mt-1")}>{description}</p>
  ) : null;

  const Heading = headingLevel === 1 ? "h1" : headingLevel === 3 ? "h3" : "h2";
  const headingClass = headingLevel === 1 ? "type-title" : "type-section";
  // A plain section's body belongs to its heading, so it sits closer than a
  // boxed form's fields do.
  const bodyClass = variant === "plain" ? "mt-4" : "mt-6";
  const sectionClass = cn(VARIANT[variant], id && "scroll-mt-24", className);

  if (collapsible) {
    return (
      <section id={id} className={sectionClass} aria-labelledby={headingId}>
        <Collapsible open={collapsible.open} onOpenChange={collapsible.onOpenChange}>
          <Heading id={headingId} className={headingClass}>
            <CollapsibleTrigger asChild>
              <button
                type="button"
                aria-describedby={description ? descriptionId : undefined}
                className="-mx-2 -my-2 flex min-h-11 w-[calc(100%+1rem)] items-center justify-between gap-4 rounded-md px-2 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
          </Heading>
          {descriptionLine}
          <CollapsibleContent>
            <div className={bodyClass}>{children}</div>
          </CollapsibleContent>
        </Collapsible>
      </section>
    );
  }

  return (
    <section id={id} className={sectionClass} aria-labelledby={headingId}>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div className="min-w-0 flex-[1_1_12rem]">
          <Heading
            id={headingId}
            ref={headingRef}
            tabIndex={headingRef ? -1 : undefined}
            className={cn(headingClass, headingRef && "focus:outline-none")}
          >
            {title}
          </Heading>
          {descriptionLine}
        </div>
        {action && <div className="flex max-w-full shrink-0 items-center pt-0.5">{action}</div>}
      </div>
      {children && <div className={bodyClass}>{children}</div>}
    </section>
  );
};

export default Section;
