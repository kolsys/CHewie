import { ElementType, ReactNode } from "react";
import { cn } from "@/lib/utils";
import FadeScroller from "./FadeScroller";

export interface PillOption<T extends string> {
  value: T;
  label: ReactNode;
  icon?: ElementType;
  title?: string;
}

/** Track of full-height pills; the active one gets the gradient ring (.pill-active). */
export const pillTrackClass =
  "flex h-9 w-max items-stretch gap-0.5 rounded-[9px] bg-[hsl(var(--pill-track))]";

export const pillClass = (active: boolean) =>
  cn(
    // No transitions: the ring and fill are gradients, which snap anyway and looked like a blink.
    "pill flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[9px] border border-transparent px-3 text-[13px] transition-none",
    active
      ? "pill-active font-semibold text-foreground"
      : "font-medium text-muted-foreground hover:text-foreground"
  );

interface PillTabsProps<T extends string> {
  options: PillOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  className?: string;
}

export default function PillTabs<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  className,
}: PillTabsProps<T>) {
  return (
    <FadeScroller className={cn("min-w-0", className)} activeKey={value}>
      <div role="tablist" aria-label={ariaLabel} className={pillTrackClass}>
        {options.map((o) => {
          const active = o.value === value;
          return (
            <button
              key={o.value}
              type="button"
              role="tab"
              aria-selected={active}
              title={o.title}
              onClick={() => onChange(o.value)}
              className={pillClass(active)}
            >
              {o.icon && <o.icon className="h-4 w-4" />}
              {o.label}
            </button>
          );
        })}
      </div>
    </FadeScroller>
  );
}
