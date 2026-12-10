import type { ReactNode } from "react";
import Section from "@/components/Section";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

/**
 * The sections that make up the event form.
 *
 * Creating an event and editing one later are the same job at different moments,
 * so both pages are built from these shells: a boxed section for the details
 * every event needs, a row with a switch for the parts that only exist if the
 * host wants them, and a row that folds open for settings worth keeping out of
 * the way. The rows are plain and only what the host fills in is boxed, so a
 * form with everything switched off reads as one box and three short lines.
 */

/** Same recipe as a boxed `Section`, for the body under a row. */
const BOX = "rounded-lg border border-border bg-card p-5 sm:p-6";

interface SectionProps {
  /** Id of the section heading, so the panel is labelled by it. */
  id: string;
  /** Anchor for in-page navigation, when a page links to its sections. */
  anchor?: string;
  title: string;
  description?: string;
  /** 3 when the form sits inside a section of its own. */
  headingLevel?: 2 | 3;
  className?: string;
  children: ReactNode;
}

/** A section that is always open, for details the event can't do without. */
export const FormSection = ({ id, anchor, title, description, headingLevel, className, children }: SectionProps) => (
  <Section variant="boxed" id={anchor} titleId={id} title={title} description={description} headingLevel={headingLevel} className={className}>
    {children}
  </Section>
);

interface ToggleSectionProps extends SectionProps {
  /** Id for the switch, so hosts can be pointed straight at it. */
  switchId: string;
  enabled: boolean;
  onEnabledChange: (enabled: boolean) => void;
}

/**
 * A section the host opts into. The body is unmounted while the switch is off:
 * a feature that isn't part of the event shouldn't take up room describing
 * itself. The switch is named by the heading beside it.
 */
export const ToggleSection = ({
  id,
  anchor,
  title,
  description,
  switchId,
  enabled,
  onEnabledChange,
  headingLevel,
  className,
  children,
}: ToggleSectionProps) => (
  <Section
    headingLevel={headingLevel}
    id={anchor}
    titleId={id}
    title={title}
    description={description}
    className={className}
    action={
      <Switch
        id={switchId}
        aria-labelledby={id}
        aria-describedby={description ? `${id}-description` : undefined}
        checked={enabled}
        onCheckedChange={onEnabledChange}
      />
    }
  >
    {enabled && <div className={BOX}>{children}</div>}
  </Section>
);

interface DisclosureSectionProps extends SectionProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** A section that is always in play but folded away until it's wanted. */
export const DisclosureSection = ({ id, anchor, title, description, open, onOpenChange, headingLevel, className, children }: DisclosureSectionProps) => (
  <Section
    headingLevel={headingLevel}
    id={anchor}
    titleId={id}
    title={title}
    description={description}
    className={className}
    collapsible={{ open, onOpenChange }}
  >
    <div className={BOX}>{children}</div>
  </Section>
);

interface OptionSectionProps {
  title: string;
  description: string;
  className?: string;
  children: ReactNode;
}

/** A labelled setting inside a section, with its explanation under the name. */
export const OptionSection = ({ title, description, className, children }: OptionSectionProps) => (
  <section className={cn("space-y-3", className)}>
    <div>
      <p className="type-body font-semibold">{title}</p>
      <p className="mt-0.5 type-support text-muted-foreground">{description}</p>
    </div>
    <div className="min-w-0">{children}</div>
  </section>
);
