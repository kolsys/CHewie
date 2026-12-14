import { useNavigate, useLocation } from "react-router-dom";
import { metrics } from "@/features/metrics/config/metricsConfig";
import PillTabs from "@/components/common/PillTabs";

export default function MetricsNavTabs() {
  const navigate = useNavigate();
  const location = useLocation();
  const scope = new URLSearchParams(location.search).get("scope") || "overview";

  return (
    <PillTabs
      ariaLabel="Metric sections"
      className="min-w-0"
      value={scope}
      onChange={(next) => navigate(`/metrics?scope=${next}`)}
      options={metrics.map((m) => ({
        value: m.scope,
        label: m.title,
        icon: m.icon,
        title: m.description,
      }))}
    />
  );
}
