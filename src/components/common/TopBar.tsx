import {
  createContext,
  ReactNode,
  RefObject,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { Check, ChevronDown, CogIcon } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  ENV_BADGE_CLASS,
  ENV_DOT_CLASS,
  ENV_LABEL,
  ENV_SOLID_CLASS,
} from "@/lib/environments";
import { withBasePath } from "@/lib/basePath";
import useAppStore from "@/store";
import { useConnectionSwitch } from "./useConnectionSwitch";

const Logo = withBasePath("logo.svg");

// Until Home measures the Explorer, assume its default 25% panel next to the collapsed sidebar.
const DEFAULT_SPLIT = "calc(4rem + (100vw - 4rem) / 4)";

interface SlotState {
  slot: HTMLElement | null;
  setSlot: (el: HTMLElement | null) => void;
  split: number | null;
  setSplit: (px: number) => void;
}

const SlotContext = createContext<SlotState>({
  slot: null,
  setSlot: () => {},
  split: null,
  setSplit: () => {},
});

export function TopBarProvider({ children }: { children: ReactNode }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const [split, setSplit] = useState<number | null>(null);
  const value = useMemo(() => ({ slot, setSlot, split, setSplit }), [slot, split]);
  return <SlotContext.Provider value={value}>{children}</SlotContext.Provider>;
}

/** Keeps the bar's left zone as wide as `ref`'s right edge (the Explorer), so tabs sit above the editor. */
export function useTopBarSplit(ref: RefObject<HTMLElement | null>) {
  const { setSplit } = useContext(SlotContext);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setSplit(Math.round(el.getBoundingClientRect().right));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    window.addEventListener("resize", update);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
    };
  }, [ref, setSplit]);
}

/** Renders page controls (tabs, date pickers, actions) into the top bar. */
export function TopBarPortal({ children }: { children: ReactNode }) {
  const { slot } = useContext(SlotContext);
  return slot ? createPortal(children, slot) : null;
}

export default function TopBar() {
  const { isServerAvailable, savedConnections, activeConnectionId } = useAppStore();
  const { setSlot, split } = useContext(SlotContext);
  const switchConnection = useConnectionSwitch();
  const navigate = useNavigate();

  if (!isServerAvailable) return null;

  const active = savedConnections.find((c) => c.id === activeConnectionId);
  const hasConnections = savedConnections.length > 0;

  const trigger = (
    <button
      type="button"
      disabled={!hasConnections}
      className="flex min-w-0 max-w-full items-center gap-2.5 rounded-md py-1 pr-2 enabled:hover:bg-secondary/60"
    >
      <img src={Logo} alt="CHewie" className="h-[30px] w-[30px] shrink-0" />
      <span className="truncate text-[15px] font-bold">{active?.name ?? "CHewie"}</span>
      {active && (
        <span
          className={`shrink-0 rounded-[5px] px-1.5 py-0.5 text-[10px] font-extrabold tracking-wide ${ENV_SOLID_CLASS[active.environment]}`}
        >
          {ENV_LABEL[active.environment]}
        </span>
      )}
      {hasConnections && <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />}
    </button>
  );

  return (
    <header className="flex h-12 shrink-0 items-stretch border-b">
      {/* Fixed to the Explorer's width so tabs never shift; a long name is truncated. */}
      <div
        className="flex min-w-0 shrink-0 items-center overflow-hidden pl-[17px] pr-3"
        style={{ width: split ?? DEFAULT_SPLIT }}
      >
        {hasConnections ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-72">
              <DropdownMenuLabel>Connections</DropdownMenuLabel>
              {savedConnections.map((conn) => (
                <DropdownMenuItem
                  key={conn.id}
                  onSelect={() => switchConnection(conn.id)}
                  className="gap-2"
                >
                  <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${ENV_DOT_CLASS[conn.environment]}`} />
                  <span className="flex min-w-0 flex-grow flex-col">
                    <span className="truncate text-sm">{conn.name}</span>
                    <span className="truncate font-mono text-xs text-muted-foreground">
                      {conn.credential.url}
                    </span>
                  </span>
                  <span
                    className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold ${ENV_BADGE_CLASS[conn.environment]}`}
                  >
                    {ENV_LABEL[conn.environment]}
                  </span>
                  {conn.id === activeConnectionId && <Check className="h-4 w-4 shrink-0" />}
                </DropdownMenuItem>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => navigate("/settings")}>
                <CogIcon className="mr-2 h-4 w-4" />
                Manage connections…
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          trigger
        )}
      </div>
      <div ref={setSlot} className="flex min-w-0 flex-1 items-center gap-2 pr-4" />
    </header>
  );
}
