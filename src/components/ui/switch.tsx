import * as React from "react";
import * as SwitchPrimitives from "@radix-ui/react-switch";

import { cn } from "@/lib/utils";

// The track is drawn by a pseudo-element across the middle of a 44px square, so
// the switch looks the usual size while the whole square takes the tap, and the negative margin
// keeps rows laid out as if it were 24px tall. Focus rings the thumb, because a
// ring around the square would not follow the track's shape. The ring offset
// is only set while focused: set always, it paints a 2px halo in the page
// colour that eats the track around the thumb.
const Switch = React.forwardRef<
  React.ElementRef<typeof SwitchPrimitives.Root>,
  React.ComponentPropsWithoutRef<typeof SwitchPrimitives.Root>
>(({ className, ...props }, ref) => (
  <SwitchPrimitives.Root
    className={cn(
      "group peer relative -my-2.5 inline-flex h-11 w-11 shrink-0 cursor-pointer items-center before:absolute before:inset-x-0 before:top-2.5 before:h-6 before:rounded-full before:transition-colors before:content-[''] data-[state=checked]:before:bg-primary data-[state=unchecked]:before:bg-input focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50",
      className,
    )}
    {...props}
    ref={ref}
  >
    <SwitchPrimitives.Thumb
      className={cn(
        "pointer-events-none relative block h-5 w-5 rounded-full bg-background shadow-lg ring-0 ring-ring ring-offset-background transition-transform group-focus-visible:ring-2 group-focus-visible:ring-offset-2 data-[state=checked]:translate-x-[1.375rem] data-[state=unchecked]:translate-x-0.5",
      )}
    />
  </SwitchPrimitives.Root>
));
Switch.displayName = SwitchPrimitives.Root.displayName;

export { Switch };
