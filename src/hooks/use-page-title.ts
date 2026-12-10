import { useEffect } from "react";

export const SITE_NAME = "Simple Events";

/** "New event · Simple Events": a page's own name first, so tabs and history entries tell apart. */
export const withSiteName = (name: string) => `${name} · ${SITE_NAME}`;

/**
 * Sets the document title while the page is on screen and puts the previous
 * one back when it leaves, so a route that sets nothing falls back to the
 * title in index.html.
 *
 * Nothing happens while `title` is empty. That matters on a guest link: the
 * server has already written the event's name into the page, and replacing it
 * with something generic while the event loads would be a step backwards.
 */
export function usePageTitle(title: string | null | undefined) {
  useEffect(() => {
    const next = title?.replace(/\s+/g, " ").trim();
    if (!next) return;
    const previous = document.title;
    document.title = next;
    return () => {
      document.title = previous;
    };
  }, [title]);
}
