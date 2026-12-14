import { ElementType, ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface PillOption<T extends string> {
  value: T;
  label: ReactNode;
  icon?: ElementType;
  title?: string;
}

/** Track of full-height pills; the active one gets the gradient ring (.pill-active). */
export const pillTrackClass =
  "flex h-9 items-stretch gap-0.5 rounded-[9px] bg-[hsl(var(--pill-track))]";

export const pillClass = (active: boolean) =>
  cn(
    "flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[9px] border border-transparent px-3 text-[13px] transition-colors",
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
    <div role="tablist" aria-label={ariaLabel} className={cn(pillTrackClass, "overflow-x-auto", className)}>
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
  );
}
