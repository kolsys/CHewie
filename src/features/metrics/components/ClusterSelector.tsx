import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Boxes } from "lucide-react";
import useAppStore from "@/store";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface ClusterOption {
  cluster: string;
  shards: number;
  nodes: number;
}

// Default first: the {cluster} macro, then clusters holding this server, then the largest.
const CLUSTERS_QUERY = `
  SELECT cluster, uniqExact(shard_num) AS shards, count() AS nodes
  FROM system.clusters
  GROUP BY cluster
  ORDER BY cluster = (SELECT any(substitution) FROM system.macros WHERE macro = 'cluster') DESC,
    max(is_local) DESC, nodes DESC, cluster`;

export default function ClusterSelector() {
  const { runQuery } = useAppStore();
  const [searchParams, setSearchParams] = useSearchParams();
  const cluster = searchParams.get("cluster");
  const [clusters, setClusters] = useState<ClusterOption[] | null>(null);

  const select = useCallback(
    (next: string, replace = false) =>
      setSearchParams(
        (prev) => {
          const params = new URLSearchParams(prev);
          params.set("cluster", next);
          return params;
        },
        { replace }
      ),
    [setSearchParams]
  );

  useEffect(() => {
    let cancelled = false;
    runQuery(CLUSTERS_QUERY).then((result) => {
      if (cancelled) return;
      setClusters(result.error ? [] : ((result.data ?? []) as ClusterOption[]));
    });
    return () => {
      cancelled = true;
    };
  }, [runQuery]);

  useEffect(() => {
    if (!cluster && clusters?.length) select(clusters[0].cluster, true);
  }, [cluster, clusters, select]);

  return (
    <Select
      value={cluster ?? undefined}
      onValueChange={(value) => select(value)}
      disabled={!clusters?.length}
    >
      <SelectTrigger className="w-56 h-9">
        <Boxes className="mr-2 h-4 w-4 shrink-0" />
        <SelectValue
          placeholder={clusters === null ? "Loading clusters…" : "No clusters"}
        />
      </SelectTrigger>
      <SelectContent>
        {clusters?.map((c) => (
          <SelectItem key={c.cluster} value={c.cluster}>
            {c.cluster}
            <span className="ml-2 text-xs text-muted-foreground">
              {c.shards} sh · {c.nodes} {c.nodes === 1 ? "node" : "nodes"}
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
