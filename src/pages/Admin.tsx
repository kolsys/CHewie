import { useState } from "react";
import UserTable from "@/features/admin/components/UserManagement/index";
import { InfoIcon } from "lucide-react";
import InfoDialog from "@/components/common/InfoDialog";
import ActivateSavedQueries from "@/features/admin/components/ActivateSavedQueries";
import ClickhouseDefaultConfiguration from "@/features/admin/components/ClickhouseDefaultConfiguration";
import PageTitle from "@/components/common/PageTitle";
import PillTabs from "@/components/common/PillTabs";

type Section = "users" | "queries" | "config";

export default function Admin() {
  const [isInfoOpen, setIsInfoOpen] = useState(false);
  const [activeSection, setActiveSection] = useState<Section>("config");

  return (
    <div className="flex h-full w-full min-w-0 flex-col">
      <PageTitle title="Administration">
        <button
          type="button"
          onClick={() => setIsInfoOpen(true)}
          className="flex shrink-0 items-center gap-1 rounded-md border border-purple-500 bg-purple-500/40 px-2 py-1 text-xs text-purple-600"
        >
          ALPHA <InfoIcon className="w-4 h-4" />
        </button>
        <PillTabs
          ariaLabel="Administration sections"
          className="min-w-0"
          value={activeSection}
          onChange={setActiveSection}
          options={[
            { value: "users", label: "Users & Roles" },
            { value: "queries", label: "Saved Queries" },
            { value: "config", label: "Configuration" },
          ]}
        />
      </PageTitle>

      <div className="min-h-0 flex-1 overflow-y-auto p-6">
        {activeSection === "users" && <UserTable />}

        {activeSection === "queries" && (
          <div>
            <h2 className="text-2xl font-medium mb-2">Saved Queries</h2>
            <p className="text-gray-400 mb-6">
              Manage and activate saved queries.
            </p>
            <ActivateSavedQueries />
          </div>
        )}

        {activeSection === "config" && (
          <div>
            <h2 className="text-2xl font-medium  mb-2">Configuration</h2>
            <p className="text-gray-400 mb-6">
              Manage ClickHouse configuration settings.
            </p>
            <ClickhouseDefaultConfiguration />
          </div>
        )}
      </div>

      <InfoDialog
        title="Administration Page"
        isOpen={isInfoOpen}
        onClose={() => setIsInfoOpen(false)}
        variant="info"
      >
        <div className="flex flex-col gap-2">
          <ul className="list-disc list-inside">
            <li>Here you can manage users, roles, and settings.</li>
            <li className="text-sm">
              This page is only accessible to administrators.
            </li>
            <li>
              All the actions you take here run queries directly on your
              ClickHouse system database, be aware that those can be{" "}
              <strong className="text-red-500">irreversible.</strong>
            </li>
          </ul>
          <p className="text-xs font-bold">
            This is an <span className="text-purple-500">ALPHA</span> feature
            and is subject to change.
          </p>
        </div>
      </InfoDialog>
    </div>
  );
}
