import { useCallback } from "react";
import { toast } from "sonner";
import useAppStore from "@/store";
import { ENV_LABEL } from "@/lib/environments";
import { reinitializeMonacoClient } from "@/features/workspace/editor/monacoConfig";

/** Switches the active connection and re-points the editor's completion client. */
export function useConnectionSwitch() {
  const { savedConnections, activeConnectionId, switchConnection } = useAppStore();

  return useCallback(
    async (id: string) => {
      if (id === activeConnectionId) return;
      const target = savedConnections.find((c) => c.id === id);
      await switchConnection(id);
      reinitializeMonacoClient();
      if (target) {
        toast.success(`Switched to ${target.name} (${ENV_LABEL[target.environment]})`);
      }
    },
    [activeConnectionId, savedConnections, switchConnection]
  );
}
