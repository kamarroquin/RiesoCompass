import { cn } from "@/lib/utils";

/**
 * The application's own mark (three facets around a negative-space P), served from public/brand/.
 * "inverse" is for dark backgrounds. It is decorative: the name always goes next to it as text.
 */
export function PrismaMark({ inverse = false, className }: { inverse?: boolean; className?: string }) {
  return <img src={inverse ? "/brand/prisma-mark-inverse.svg" : "/brand/prisma-mark.svg"} alt="" aria-hidden="true" width={100} height={114} className={cn("h-8 w-auto shrink-0", className)} />;
}

/** Small mark in front of a dialog's title. */
export function TitleMark() {
  return <PrismaMark className="mr-2 inline-block h-5 align-[-0.25rem]" />;
}
