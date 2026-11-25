import type { AdvisorHistoryEntry } from "../api/students.ts";
import { formatDate } from "../utils/format.ts";
import { DataTable } from "./ui/DataTable.tsx";
import { PersonCell } from "./ui/PersonCell.tsx";
import { StatusBadge } from "./ui/StatusBadge.tsx";

/** Every advisor the student has had, newest first. */
export function AdvisorHistory({ history }: { history: AdvisorHistoryEntry[] }) {
    return (
        <DataTable<AdvisorHistoryEntry>
            rows={history}
            rowKey={(entry) => `${entry.advisorId}-${entry.assignedAt}`}
            noun="advisor"
            pageSize={10}
            minWidth={560}
            empty={{ title: "No previous advisors" }}
            columns={[
                {
                    key: "advisor",
                    header: "Advisor",
                    render: (entry) => <PersonCell name={entry.fullName} detail={entry.email} />,
                },
                {
                    key: "from",
                    header: "Assigned",
                    nowrap: true,
                    render: (entry) => formatDate(entry.assignedAt),
                },
                {
                    key: "to",
                    header: "Until",
                    nowrap: true,
                    render: (entry) =>
                        entry.unassignedAt ? (
                            formatDate(entry.unassignedAt)
                        ) : (
                            <StatusBadge status="current" />
                        ),
                },
            ]}
        />
    );
}
