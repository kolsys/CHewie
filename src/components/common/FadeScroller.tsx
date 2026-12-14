import { ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

const FADE = 32;

/** Horizontal scroller without a scrollbar: edges fade while more content hides there (like Firefox tabs). */
export default function FadeScroller({
  children,
  className,
  activeKey,
}: {
  children: ReactNode;
  className?: string;
  // Changing it scrolls the selected item ([aria-selected="true"]) into view.
  activeKey?: string | null;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });

  const update = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const left = el.scrollLeft > 0;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
    setEdges((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    // Vertical wheel scrolls sideways, as a tab strip does.
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX) || el.scrollWidth <= el.clientWidth) return;
      el.scrollLeft += e.deltaY;
      e.preventDefault();
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      observer.disconnect();
      el.removeEventListener("wheel", onWheel);
    };
  }, [update]);

  useEffect(() => {
    const el = ref.current;
    const active = el?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!el || !active) return;
    const box = el.getBoundingClientRect();
    const item = active.getBoundingClientRect();
    if (item.left < box.left) el.scrollLeft -= box.left - item.left + FADE;
    else if (item.right > box.right) el.scrollLeft += item.right - box.right + FADE;
  }, [activeKey]);

  const stops = [
    edges.left ? `transparent, #000 ${FADE}px` : "#000",
    edges.right ? `#000 calc(100% - ${FADE}px), transparent` : "#000",
  ].join(", ");
  const mask = edges.left || edges.right ? `linear-gradient(to right, ${stops})` : undefined;

  return (
    <div
      ref={ref}
      onScroll={update}
      className={cn("no-scrollbar overflow-x-auto overscroll-x-contain", className)}
      style={{ maskImage: mask, WebkitMaskImage: mask }}
    >
      {children}
    </div>
  );
}
