import { Check, Plus, X, Minus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import MarkdownContent from "@/components/MarkdownContent";

export interface BringItem {
  id: string;
  item_name: string;
  target_quantity: number;
  committed_quantity: number;
  // The name is withheld by the server unless the host shows the guest list.
  commitments: Array<{ guest_name: string | null; quantity: number; note: string | null }>;
}

interface BringListSectionProps {
  items: BringItem[];
  message: string | null;
  mode: "signup" | "open";
  selectedCounts: Map<string, number>;
  onUpdateCount: (itemId: string, count: number) => void;
  selectedNotes: Map<string, string>;
  onUpdateNote: (itemId: string, note: string) => void;
  customItems: Array<{ item_name: string; quantity: number }>;
  customItemInput: string;
  onCustomItemInputChange: (value: string) => void;
  onAddCustomItem: () => void;
  onRemoveCustomItem: (index: number) => void;
}

// Rows line their text up past the checkbox, so notes and steppers under an
// item read as belonging to it.
const INDENT = "pl-8";

const BringListSection = ({
  items,
  message,
  mode,
  selectedCounts,
  onUpdateCount,
  selectedNotes,
  onUpdateNote,
  customItems,
  customItemInput,
  onCustomItemInputChange,
  onAddCustomItem,
  onRemoveCustomItem,
}: BringListSectionProps) => {
  return (
    <div className="border-t border-border pt-6">
      <h3 className="type-section">Bring list</h3>

      <div className="mt-1 type-support">
        <MarkdownContent
          content={message || (mode === "open"
            ? "If you’d like to contribute, pick something below or add your own."
            : "If you’d like to contribute, pick something below.")}
        />
      </div>

      {(items.length > 0 || customItems.length > 0) && (
        <ul className="mt-3 divide-y divide-border border-y border-border">
          {items.map((item) => {
            const selected = selectedCounts.get(item.id) ?? 0;
            const isSelected = selected > 0;
            const previewCommitted = item.committed_quantity + selected;
            const isFull = mode === "signup" && item.committed_quantity >= item.target_quantity;
            const unavailable = isFull && !isSelected;
            const covered = mode === "signup" && previewCommitted >= item.target_quantity;
            const maxAllowed = mode === "signup" ? item.target_quantity - item.committed_quantity : 20;
            const showStepper = mode === "signup" && isSelected && item.target_quantity > 1;
            const checkboxId = `bring-item-${item.id}`;

            const text = (
              <span className="min-w-0 flex-1">
                <span className="block break-words font-medium">{item.item_name}</span>
                {item.commitments.map((c, i) => (
                  <span key={i} className="block break-words type-support text-muted-foreground">
                    {c.guest_name ?? "Someone"}
                    {c.note && <>: &ldquo;{c.note}&rdquo;</>}
                  </span>
                ))}
              </span>
            );

            return (
              <li key={item.id}>
                {unavailable ? (
                  // A full item is still listed, so guests can see it is covered,
                  // but there is nothing to pick.
                  <div className="flex min-h-14 items-start gap-3 py-4">
                    <span className="h-5 w-5 shrink-0" aria-hidden="true" />
                    {text}
                    <span className="shrink-0 type-support font-medium text-foreground">Full</span>
                  </div>
                ) : (
                  <label htmlFor={checkboxId} className="flex min-h-14 cursor-pointer items-start gap-3 py-4">
                    <Checkbox
                      id={checkboxId}
                      checked={isSelected}
                      onCheckedChange={(checked) => onUpdateCount(item.id, checked === true ? 1 : 0)}
                      className="mt-0.5 h-5 w-5 border-input data-[state=checked]:border-primary"
                    />
                    {text}
                    {mode === "signup" && item.target_quantity > 1 && (
                      <span className={cn("shrink-0 type-support tabular-nums", covered ? "font-medium text-primary" : "text-muted-foreground")}>
                        {previewCommitted} of {item.target_quantity}
                      </span>
                    )}
                  </label>
                )}

                {isSelected && (
                  <div className={cn("flex flex-wrap items-center gap-2 pb-4", INDENT)}>
                    {showStepper && (
                      <div className="flex shrink-0 items-center rounded-md border border-input bg-card">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="rounded-r-none"
                          disabled={selected <= 1}
                          onClick={() => onUpdateCount(item.id, selected - 1)}
                          aria-label={`Bring one fewer ${item.item_name}`}
                        >
                          <Minus aria-hidden="true" />
                        </Button>
                        <span className="w-6 text-center font-medium tabular-nums" aria-live="polite">{selected}</span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="rounded-l-none"
                          disabled={selected >= maxAllowed}
                          onClick={() => onUpdateCount(item.id, selected + 1)}
                          aria-label={`Bring one more ${item.item_name}`}
                        >
                          <Plus aria-hidden="true" />
                        </Button>
                      </div>
                    )}
                    <label htmlFor={`bring-note-${item.id}`} className="sr-only">Note for {item.item_name}</label>
                    <Input
                      id={`bring-note-${item.id}`}
                      placeholder="Add a note (optional)"
                      value={selectedNotes.get(item.id) ?? ""}
                      onChange={(e) => onUpdateNote(item.id, e.target.value)}
                      maxLength={150}
                      className="min-w-[12rem] flex-1"
                    />
                  </div>
                )}
              </li>
            );
          })}

          {customItems.map((ci, i) => (
            <li key={`custom-${i}`} className="flex min-h-14 items-center gap-3 py-1.5">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[0.25rem] bg-primary text-primary-foreground">
                <Check className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1 break-words font-medium">
                {ci.item_name}
                {ci.quantity > 1 && <span className="ml-2 type-support font-normal text-muted-foreground">×{ci.quantity}</span>}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="-mr-2.5 shrink-0"
                aria-label={`Remove ${ci.item_name}`}
                onClick={() => onRemoveCustomItem(i)}
              >
                <X aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      )}

      {mode === "open" && (
        <div className="mt-4">
          <label htmlFor="bring-custom-item" className="type-support text-muted-foreground">Bringing something else?</label>
          <div className="mt-1.5 flex gap-2">
            <Input
              id="bring-custom-item"
              placeholder="Add your own item…"
              value={customItemInput}
              enterKeyHint="done"
              onChange={(e) => onCustomItemInputChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  onAddCustomItem();
                }
              }}
            />
            <Button type="button" variant="outline" size="icon" className="shrink-0" aria-label="Add item" onClick={onAddCustomItem}>
              <Plus aria-hidden="true" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};

export default BringListSection;
