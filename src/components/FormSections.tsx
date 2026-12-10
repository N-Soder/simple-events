import type { LucideIcon } from "lucide-react";
import Section from "@/components/Section";
import { Switch } from "@/components/ui/switch";

/**
 * The sections that make up the event form.
 *
 * Creating an event and editing one later are the same job at different moments,
 * so both pages are built from these three shells: a plain section for the parts
 * every event needs, a toggled one for the parts that only exist if the host
 * wants them, and a disclosure for settings worth keeping out of the way. Sharing
 * the shells is what keeps the two pages recognisable as the same form. Each is
 * a boxed `Section`, because each is a form the host fills in.
 */

interface SectionProps {
  /** Id of the section heading, so the panel is labelled by it. */
  id: string;
  /** Anchor for in-page navigation, when a page links to its sections. */
  anchor?: string;
  title: string;
  description: string;
  children: React.ReactNode;
}

/** A section that is always open, for details the event can't do without. */
export const FormSection = ({ id, anchor, title, description, children }: SectionProps) => (
  <Section variant="boxed" id={anchor} titleId={id} title={title} description={description}>
    {children}
  </Section>
);

interface ToggleSectionProps extends SectionProps {
  /** Id for the switch, so hosts can be pointed straight at it. */
  switchId: string;
  switchLabel: string;
  enabled: boolean;
  onEnabledChange: (enabled: boolean) => void;
}

/**
 * A section the host opts into. The body is unmounted while the switch is off:
 * a feature that isn't part of the event shouldn't take up room describing
 * itself.
 */
export const ToggleSection = ({
  id,
  anchor,
  title,
  description,
  switchId,
  switchLabel,
  enabled,
  onEnabledChange,
  children,
}: ToggleSectionProps) => (
  <Section
    variant="boxed"
    id={anchor}
    titleId={id}
    title={title}
    description={description}
    action={<Switch id={switchId} aria-label={switchLabel} checked={enabled} onCheckedChange={onEnabledChange} />}
  >
    {enabled && children}
  </Section>
);

interface DisclosureSectionProps extends SectionProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** A section that is always in play but folded away until it's wanted. */
export const DisclosureSection = ({ id, anchor, title, description, open, onOpenChange, children }: DisclosureSectionProps) => (
  <Section
    variant="boxed"
    id={anchor}
    titleId={id}
    title={title}
    description={description}
    collapsible={{ open, onOpenChange }}
  >
    {children}
  </Section>
);

interface OptionSectionProps {
  icon: LucideIcon;
  title: string;
  description: string;
  children: React.ReactNode;
}

/** A labelled setting inside a section, with its explanation beside it. */
export const OptionSection = ({ icon: Icon, title, description, children }: OptionSectionProps) => (
  <section className="grid gap-4 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-7">
    <div>
      <div className="flex items-center gap-2 text-sm font-semibold"><Icon className="h-4 w-4 text-primary" />{title}</div>
      <p className="mt-1.5 text-xs leading-5 text-muted-foreground">{description}</p>
    </div>
    <div className="min-w-0">{children}</div>
  </section>
);
