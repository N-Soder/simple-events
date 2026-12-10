import { lazy, Suspense, type ComponentProps } from "react";

// The editor brings Tiptap and ProseMirror with it, the largest code in the
// app, so the form appears without waiting for it and the editor fills in.
const MarkdownEditor = lazy(() => import("@/components/MarkdownEditor"));

type MarkdownEditorProps = ComponentProps<typeof MarkdownEditor>;

/**
 * While the editor loads, a box the same size as the finished one: the same
 * frame, a toolbar strip of the toolbar's height, and the text so far, so
 * nothing below it moves when the real editor arrives.
 */
const EditorPlaceholder = ({ value, placeholder, rows = 6 }: MarkdownEditorProps) => (
  <div className="mt-1.5 overflow-hidden rounded-md border border-input bg-background" aria-hidden="true">
    <div className="h-[41px] border-b border-border bg-muted/40 touch:h-[53px]" />
    <div
      className="whitespace-pre-wrap px-3 py-2.5 text-sm leading-6 text-muted-foreground"
      style={{ minHeight: `${Math.max(rows, 2) * 1.5 + 1}rem` }}
    >
      {value || placeholder}
    </div>
  </div>
);

const LazyMarkdownEditor = (props: MarkdownEditorProps) => (
  <Suspense fallback={<EditorPlaceholder {...props} />}>
    <MarkdownEditor {...props} />
  </Suspense>
);

export default LazyMarkdownEditor;
