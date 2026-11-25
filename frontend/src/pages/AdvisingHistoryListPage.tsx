import { useNavigate } from "react-router";
import { Stack } from "@mantine/core";
import { getAdvisingStudentsForHistory } from "../api/advisors";
import { DataTable } from "../components/ui/DataTable.tsx";
import { FilterBar } from "../components/ui/FilterBar.tsx";
import { PersonCell } from "../components/ui/PersonCell.tsx";
import { useFilterParams } from "../hooks/useFilterParams.ts";
import { useLoad } from "../hooks/useLoad.ts";

interface AdvisingStudent {
    studentId: string;
    fullName: string;
    major: string;
    currentSemester: number;
    gpa: number | null;
    completedHours: number | null;
}

const DEFAULT_FILTERS = { search: "" };

export function AdvisingHistoryListPage() {
    const navigate = useNavigate();
    const { filters, setFilters, clear, active } = useFilterParams(DEFAULT_FILTERS);
    const { data, error, reload } = useLoad<AdvisingStudent[]>(getAdvisingStudentsForHistory, "", {
        fallback: "Failed to load advising students.",
    });

    const query = filters.search.toLowerCase().trim();
    const filtered = data?.filter((student) =>
        `${student.fullName} ${student.studentId} ${student.major}`.toLowerCase().includes(query),
    );

    return (
        <Stack gap={24}>
            <FilterBar
                search={filters.search}
                onSearch={(search) => setFilters({ search })}
                searchPlaceholder="Name, student ID or major"
                active={active}
                onClear={clear}
            />
            <DataTable<AdvisingStudent>
                rows={filtered}
                rowKey={(student) => student.studentId}
                error={error}
                onRetry={reload}
                noun="student"
                pageSize={10}
                resetKey={query}
                onRowClick={(student) =>
                    navigate(`/advising-history/${encodeURIComponent(student.studentId)}`)
                }
                rowLabel={(student) => `View academic history for ${student.fullName}`}
                empty={
                    active
                        ? {
                              title: "No students match your search",
                              text: "Try another name, student ID or major.",
                          }
                        : {
                              title: "No advising students yet",
                              text: "Advising student records will appear here.",
                          }
                }
                columns={[
                    {
                        key: "student",
                        header: "Student",
                        render: (student) => (
                            <PersonCell name={student.fullName} detail={student.studentId} />
                        ),
                    },
                    { key: "major", header: "Major", render: (student) => student.major },
                    {
                        key: "semester",
                        header: "Semester",
                        render: (student) => student.currentSemester,
                    },
                    { key: "gpa", header: "GPA", render: (student) => student.gpa ?? "—" },
                    {
                        key: "hours",
                        header: "Completed hours",
                        render: (student) => student.completedHours ?? "—",
                    },
                ]}
            />
        </Stack>
    );
}
