import { useEffect, useRef } from "react";
import DatabaseExplorer from "@/features/explorer/components/DataExplorer";
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable";
import WorkspaceTabs from "@/features/workspace/components//WorkspaceTabs";
import CreateTable from "@/features/explorer/components/CreateTable";
import CreateDatabase from "@/features/explorer/components/CreateDatabase";
import UploadFromFile from "@/features/explorer/components/UploadFile";
import { useTopBarSplit } from "@/components/common/TopBar";

function HomePage() {
  const explorerRef = useRef<HTMLDivElement>(null);
  useTopBarSplit(explorerRef);

  useEffect(() => {
    document.title = "CHewie | Home - Workspace";
  }, []);

  return (
    <div className="h-full w-full overflow-auto">
      <CreateTable />
      <CreateDatabase />
      <UploadFromFile />
      <ResizablePanelGroup direction="horizontal">
        <ResizablePanel className="overflow-scroll" defaultSize={25}>
          <div ref={explorerRef} className="h-full">
            <DatabaseExplorer />
          </div>
        </ResizablePanel>
        <ResizableHandle withHandle />
        <ResizablePanel
          className="overflow-scroll"
          defaultSize={75}
          minSize={40}
        >
          <WorkspaceTabs />
        </ResizablePanel>
      </ResizablePanelGroup>
    </div>
  );
}

export default HomePage;
