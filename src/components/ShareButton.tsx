import { Share } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";

interface ShareButtonProps {
  url: string;
  title?: string;
  label?: string;
  variant?: ButtonProps["variant"];
  size?: ButtonProps["size"];
  className?: string;
}

/**
 * Opens the system share sheet, which is how people actually send a link from
 * a phone. Renders nothing where the browser has no share sheet: a button that
 * could only copy again would sit next to the copy button saying the same thing.
 */
const ShareButton = ({ url, title, label = "Share", variant = "outline", size, className }: ShareButtonProps) => {
  if (typeof navigator === "undefined" || typeof navigator.share !== "function") return null;

  const share = async () => {
    try {
      await navigator.share({ url, title });
    } catch {
      // Closing the sheet rejects too; there is nothing to tell anyone.
    }
  };

  return (
    <Button type="button" variant={variant} size={size} className={className} onClick={share}>
      <Share aria-hidden="true" />
      {label}
    </Button>
  );
};

export default ShareButton;
