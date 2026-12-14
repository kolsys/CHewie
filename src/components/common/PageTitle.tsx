import { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Title row under the top bar, so page titles sit at the same spot on every page. */
export default function PageTitle({
  title,
  children,
  className,
}: {
  title: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex h-14 shrink-0 items-center gap-4 border-b px-4", className)}>
      <h1 className="shrink-0 text-[15px] font-semibold">{title}</h1>
      {children}
    </div>
  );
}
