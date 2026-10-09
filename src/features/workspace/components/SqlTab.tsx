import React, { useState, useMemo, useCallback, useEffect, useRef } from "react";
import { toast } from "sonner";
import { Loader2, FileX2, ListTree, Table2 } from "lucide-react";
import { AgGridReact } from "ag-grid-react";
import { ColDef } from "ag-grid-community";
import {
  DEFAULT_COL_DEF,
  GRID_MODULES,
  GRID_THEME_DARK,
  GRID_THEME_LIGHT,
  getTotalsRowStyle,
} from "@/lib/gridDefaults";

// Component imports
import SQLEditor from "@/features/workspace/editor/SqlEditor";
import {
  ResizablePanel,
  ResizablePanelGroup,
  ResizableHandle,
} from "@/components/ui/resizable";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";
import { useTheme } from "@/components/common/theme-provider";
import DownloadDialog, {
  NATIVE_FORMAT_CONTENT_TYPES,
  NativeExportFormat,
} from "@/components/common/DownloadDialog";
import EmptyQueryResult from "./EmptyQueryResult";
import StatisticsDisplay from "./StatisticsDisplay";
import { createGridCopyHandler } from "@/lib/gridClipboard";
import ChartColumnHeader, {
  ChartColumnHeaderParams,
} from "@/features/workspace/chart/ChartColumnHeader";
import ResultChart from "@/features/workspace/chart/ResultChart";
import { ChartConfig, effectiveColumns } from "@/features/workspace/chart/chartModel";
import { syncTabChartWithResult } from "@/features/workspace/chart/tabChart";
import ExplainView from "@/features/workspace/explain/ExplainView";
import {
  detectExplain,
  explainLines,
  isExplainResult,
} from "@/features/workspace/explain/explainModel";
import { cn } from "@/lib/utils";

// Store
import useAppStore from "@/store";

// Types
interface SqlTabProps {
  tabId: string;
}

interface IRow {
  [key: string]: any;
}

const META_COLUMN_DEFS: ColDef[] = [
  { headerName: "Column Name", field: "name", flex: 1 },
  { headerName: "Data Type", field: "type", flex: 1 },
];

/**
 * SqlTab component that provides a SQL editor and result viewer
 *
 * Displays a resizable split panel with SQL editor on top and
 * query results, metadata, and statistics tabs on the bottom.
 */
const SqlTab: React.FC<SqlTabProps> = ({ tabId }) => {
  const { getTabById, runQuery, fetchDatabaseInfo, runQueryWithFormat, updateTab } =
    useAppStore();
  const tab = getTabById(tabId);
  const { theme } = useTheme();
  const [activeTab, setActiveTab] = useState<string>("results");

  const gridTheme = theme === "light" ? GRID_THEME_LIGHT : GRID_THEME_DARK;

  const resultsGridRef = useRef<AgGridReact<IRow>>(null);
  const metaGridRef = useRef<AgGridReact>(null);
  const onResultsCopy = useMemo(
    () => createGridCopyHandler(() => resultsGridRef.current?.api),
    []
  );
  const onMetaCopy = useMemo(
    () => createGridCopyHandler(() => metaGridRef.current?.api),
    []
  );

  const [columnDefs, setColumnDefs] = useState<ColDef<IRow>[]>([]);
  const [rowData, setRowData] = useState<IRow[]>([]);
  // How an EXPLAIN result is shown in the Results tab
  const [resultView, setResultView] = useState<"tree" | "table">("tree");

  // Detect schema-changing queries to refresh database explorer
  const isSchemaModifyingQuery = (query: string): boolean => {
    return /^\s*(CREATE|DROP|ALTER|TRUNCATE|RENAME|INSERT|UPDATE|DELETE)\s+/i.test(
      query
    );
  };

  const handleNativeExport = useCallback(
    async (format: string): Promise<Blob> => {
      const query = typeof tab?.content === "string" ? tab.content : "";
      if (!query.trim()) {
        throw new Error("No query to export");
      }
      const buffer = await runQueryWithFormat(query, format);
      const contentType =
        NATIVE_FORMAT_CONTENT_TYPES[format as NativeExportFormat] ||
        "application/octet-stream";
      return new Blob([buffer], { type: contentType });
    },
    [tab?.content, runQueryWithFormat]
  );

  // Handle query execution
  const handleRunQuery = useCallback(
    async (query: string) => {
      try {
        const shouldRefresh = isSchemaModifyingQuery(query);
        await updateTab(tabId, { explain: detectExplain(query) ?? undefined });
        const result = await runQuery(query, tabId);

        if (!result.error) {
          const dropped = syncTabChartWithResult(tabId, result.meta);
          if (dropped.length) {
            toast.info(
              `Removed from chart (not in the new result): ${dropped.join(", ")}`
            );
          }
        }

        if (!result.error && shouldRefresh) {
          await fetchDatabaseInfo();
          toast.success("Data Explorer refreshed due to schema change");
        }
      } catch (error) {
        console.error("Error running query:", error);
        toast.error(
          "Failed to execute query. Please check the console for more details."
        );
      }
    },
    [runQuery, tabId, fetchDatabaseInfo, updateTab]
  );

  const explainInfo = tab?.explain;
  const showExplain =
    !!explainInfo &&
    tab?.result?.data?.length > 0 &&
    isExplainResult(tab?.result?.meta ?? []);

  // Process result data into grid-compatible format
  useMemo(() => {
    if (tab?.result?.data?.length && tab?.result?.meta?.length) {
      const colDefs: ColDef<IRow>[] = tab.result.meta.map((col: any) => ({
        headerName: col.name,
        valueGetter: (param: any) => param.data[col.name],
        headerComponentParams: {
          innerHeaderComponent: ChartColumnHeader,
          innerHeaderComponentParams: {
            tabId,
            columnName: col.name,
            columnType: col.type,
          } satisfies ChartColumnHeaderParams,
        },
      }));

      setRowData(tab.result.data);
      setColumnDefs(colDefs);
    } else {
      setColumnDefs([]);
      setRowData([]);
    }
  }, [tab?.result?.data, tab?.result?.meta, tabId]);

  const totals = tab?.result?.totals;
  const pinnedBottomRowData = useMemo(
    () => (totals ? [totals] : undefined),
    [totals]
  );

  const chartConfig = tab?.chart;
  const handleChartChange = useCallback(
    (chart: ChartConfig) => updateTab(tabId, { chart }),
    [updateTab, tabId]
  );

  // The Chart tab exists only while some picked column is in the result
  const chartColumnCount = tab?.result?.data?.length
    ? effectiveColumns(chartConfig, tab.result.meta).length
    : 0;

  // When the chart falls apart (e.g. a new query lost its columns), really
  // leave the tab; otherwise picking the first new column would jump back.
  useEffect(() => {
    if (activeTab === "chart" && !chartColumnCount && !tab?.isLoading) {
      setActiveTab("results");
    }
  }, [activeTab, chartColumnCount, tab?.isLoading]);

  // UI rendering functions
  const renderLoading = () => (
    <div className="h-full w-full flex items-center justify-center">
      <Loader2 size={24} className="animate-spin mr-2" />
      <p>Running query...</p>
    </div>
  );

  const renderError = (errorMessage: string) => (
    <div className="m-4">
      <Alert variant="destructive">
        <AlertTitle>Error</AlertTitle>
        <AlertDescription>{errorMessage}</AlertDescription>
      </Alert>
    </div>
  );

  const renderEmpty = () => (
    <div className="h-full flex items-center justify-center">
      <div className="flex flex-col items-center">
        <FileX2 size={48} className="text-muted-foreground mb-4" />
        <p className="text-sm text-muted-foreground">
          There's no data yet! Run a query to get started.
        </p>
      </div>
    </div>
  );

  const renderResultsTab = () => {
    if (explainInfo && showExplain && resultView === "tree") {
      return <ExplainView lines={explainLines(tab?.result?.data ?? [])} info={explainInfo} />;
    }
    if (!columnDefs.length || !rowData.length) {
      return tab?.result?.statistics ? (
        <EmptyQueryResult statistics={tab.result.statistics} />
      ) : null;
    }

    return (
      <div className="h-full flex flex-col">
        <div className="flex-1" onCopy={onResultsCopy}>
          <AgGridReact
            ref={resultsGridRef}
            rowData={rowData}
            columnDefs={columnDefs}
            defaultColDef={DEFAULT_COL_DEF}
            pinnedBottomRowData={pinnedBottomRowData}
            getRowStyle={getTotalsRowStyle}
            modules={GRID_MODULES}
            theme={gridTheme}
            pagination={true}
            paginationPageSize={100}
            enableCellTextSelection={true}
            // Rendered rows stay in display order so a text selection can be
            // mapped back to a row/column range (see gridClipboard.ts)
            ensureDomOrder={true}
            suppressMovableColumns={false}
          />
        </div>
      </div>
    );
  };

  const renderMetadataTab = () => {
    if (!tab?.result?.meta?.length) return null;

    return (
      <div className="h-full flex flex-col">
        <div className="flex-1" onCopy={onMetaCopy}>
          <AgGridReact
            ref={metaGridRef}
            rowData={tab.result.meta}
            columnDefs={META_COLUMN_DEFS}
            defaultColDef={DEFAULT_COL_DEF}
            modules={GRID_MODULES}
            theme={gridTheme}
            pagination={true}
            enableCellTextSelection={true}
          />
        </div>
      </div>
    );
  };

  const renderStatisticsResults = () => {
    if (!tab?.result?.statistics) return null;
    return <StatisticsDisplay statistics={tab.result.statistics} />;
  };

  const renderChartTab = () => {
    if (!chartConfig) return null;
    return (
      <ResultChart
        tabId={tabId}
        data={tab?.result?.data ?? []}
        meta={tab?.result?.meta ?? []}
        config={chartConfig}
        onChange={handleChartChange}
      />
    );
  };

  const renderResultTabs = () => {
    const hasData = tab?.result?.data?.length > 0;
    const hasMeta = tab?.result?.meta?.length > 0;
    const currentTab =
      activeTab === "chart" && !chartColumnCount ? "results" : activeTab;

    return (
      <Tabs
        value={currentTab}
        onValueChange={setActiveTab}
        className="h-full flex flex-col"
      >
        <TabsList className="rounded-none border-b px-4">
          <TabsTrigger value="results">
            Results
            {hasData && (
              <div className="ml-2 text-muted-foreground items-center flex">
                ({tab?.result.data.length} rows)
                <DownloadDialog
                  data={
                    tab?.result?.totals
                      ? [...tab.result.data, tab.result.totals]
                      : tab?.result.data
                  }
                  onExport={handleNativeExport}
                />
              </div>
            )}
          </TabsTrigger>
          <TabsTrigger value="metadata">
            Metadata
            {hasMeta && (
              <div className="ml-2 text-muted-foreground items-center flex">
                ({tab?.result.meta.length} columns)
                <DownloadDialog data={tab?.result.meta} />
              </div>
            )}
          </TabsTrigger>
          <TabsTrigger value="statistics">Statistics</TabsTrigger>
          {chartColumnCount > 0 && (
            <TabsTrigger value="chart">
              Chart
              <span className="ml-2 text-muted-foreground">
                ({chartColumnCount} {chartColumnCount === 1 ? "column" : "columns"})
              </span>
            </TabsTrigger>
          )}
          {showExplain && (
            <div
              className="ml-auto flex items-center gap-0.5 rounded-md border p-0.5 text-xs"
              role="group"
              aria-label="Explain view"
            >
              {(["tree", "table"] as const).map((view) => (
                <button
                  key={view}
                  type="button"
                  aria-pressed={resultView === view}
                  onClick={() => setResultView(view)}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-sm px-2 py-0.5",
                    resultView === view
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {view === "tree" ? <ListTree size={13} /> : <Table2 size={13} />}
                  {view === "tree" ? "Tree" : "Table"}
                </button>
              ))}
            </div>
          )}
        </TabsList>
        <div className="flex-1 min-h-0">
          {/* Kept mounted while other tabs are shown: rebuilding the grid on
              every switch was slow and dropped its sort/filter state. */}
          <TabsContent
            value="results"
            forceMount
            className="h-full m-0 data-[state=inactive]:hidden"
          >
            {renderResultsTab()}
          </TabsContent>
          <TabsContent value="metadata" className="h-full m-0">
            {renderMetadataTab()}
          </TabsContent>
          <TabsContent value="statistics" className="h-full m-0">
            {renderStatisticsResults()}
          </TabsContent>
          {chartColumnCount > 0 && (
            <TabsContent value="chart" className="h-full m-0">
              {renderChartTab()}
            </TabsContent>
          )}
        </div>
      </Tabs>
    );
  };

  // Render main results section based on current state
  const renderResults = () => {
    if (tab?.isLoading) return renderLoading();
    if (tab?.error) return renderError(tab.error);
    if (!tab?.result) return renderEmpty();
    if (tab.result.error) return renderError(tab.result.error);

    return renderResultTabs();
  };

  // Return null if tab doesn't exist
  if (!tab) return null;

  return (
    <div className="h-full">
      <ResizablePanelGroup direction="vertical">
        <ResizablePanel defaultSize={50} minSize={25}>
          <SQLEditor tabId={tabId} onRunQuery={handleRunQuery} />
        </ResizablePanel>
        <ResizableHandle withHandle />
        <ResizablePanel defaultSize={50} minSize={25}>
          {renderResults()}
        </ResizablePanel>
      </ResizablePanelGroup>
    </div>
  );
};

export default SqlTab;
