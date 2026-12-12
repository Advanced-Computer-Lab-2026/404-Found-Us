import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router";
import { Button, Progress, Stack, Text } from "@mantine/core";
import { IconPlus } from "@tabler/icons-react";
import { AppHeader } from "../components/AppHeader.tsx";
import { PostingStatusBadge } from "../components/InternshipParts.tsx";
import { DataTable } from "../components/ui/DataTable.tsx";
import { FilterBar } from "../components/ui/FilterBar.tsx";
import { NoAccess } from "../components/ui/PageStates.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import { formatDate } from "../utils/format.ts";
import { semesterText } from "../utils/internships.ts";
import { getInternships, type InternshipPosting } from "../api/internships.ts";

// Req 129-131: every internship posting as the app's standard list: search
// above, one row per posting, a row opens its details and students.
// Coordinators create postings; Administrators view every posting; Advisors
// and Instructors see the ones they supervise. All read the same list.
export function InternshipPostingsPage() {
    const { user } = useAuth();
    if (user?.role === "Coordinator") return <PostingsList canManage />;
    if (user?.role === "Administrator") return <PostingsList canManage={false} />;
    // The server returns only the postings they supervise.
    if (user?.role === "Advisor" || user?.role === "Instructor")
        return <PostingsList canManage={false} supervising />;
    return <NoAccess text="Only staff can view internship postings." />;
}

function PostingsList({
    canManage,
    supervising = false,
}: {
    canManage: boolean;
    supervising?: boolean;
}) {
    const navigate = useNavigate();
    const [postings, setPostings] = useState<InternshipPosting[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);
    const [search, setSearch] = useState("");

    useEffect(() => {
        let active = true;
        getInternships()
            .then((rows) => {
                if (!active) return;
                setError(null);
                setPostings(rows);
            })
            .catch((e) => {
                if (active)
                    setError(e instanceof Error ? e.message : "Unable to load internship postings");
            });
        return () => {
            active = false;
        };
    }, [attempt]);

    const query = search.trim().toLowerCase();
    const rows = useMemo(
        () =>
            postings?.filter((p) =>
                `${p.title} ${p.supervisorName} ${p.eligibleMajors.join(" ")}`
                    .toLowerCase()
                    .includes(query),
            ),
        [postings, query],
    );

    return (
        <Stack gap={24}>
            <AppHeader
                title={supervising ? "Internships you supervise" : "Internship postings"}
                subtitle={
                    supervising
                        ? "Internal internships where a coordinator named you as the supervisor"
                        : "Internal internships, shown to every eligible student as soon as they're posted"
                }
            />
            <FilterBar
                search={search}
                onSearch={setSearch}
                searchPlaceholder="Title, supervisor or major"
                active={query !== ""}
                onClear={() => setSearch("")}
                actions={
                    canManage ? (
                        <Button
                            component={Link}
                            to="/internships/new"
                            leftSection={<IconPlus size={16} />}
                        >
                            Create posting
                        </Button>
                    ) : undefined
                }
            />
            <DataTable<InternshipPosting>
                rows={rows}
                rowKey={(p) => p._id}
                error={error}
                onRetry={() => setAttempt((a) => a + 1)}
                noun="posting"
                pageSize={10}
                resetKey={query}
                onRowClick={(p) => navigate(`/internships/${p._id}`)}
                rowLabel={(p) => `Open ${p.title}`}
                defaultSort={{ key: "deadline", direction: "asc" }}
                empty={
                    query
                        ? { title: "No posting matches", text: "Try another title or supervisor." }
                        : supervising
                          ? {
                                title: "You supervise no internships yet",
                                text: "When a coordinator names you as the supervisor of an internal internship, it appears here.",
                            }
                          : {
                                title: "No internship postings yet",
                                text: canManage
                                    ? "Create a posting and it's shown to every eligible student."
                                    : "Postings appear here once a coordinator creates them.",
                            }
                }
                columns={[
                    {
                        key: "title",
                        header: "Internship",
                        sort: (p) => p.title,
                        render: (p) => (
                            <>
                                <Text fz="sm" fw={600}>
                                    {p.title}
                                </Text>
                                <Text fz="xs" c="dimmed">
                                    {p.eligibleMajors.join(", ")} · semesters{" "}
                                    {semesterText(p.eligibleSemesters)}
                                </Text>
                            </>
                        ),
                    },
                    {
                        key: "supervisor",
                        header: "Supervisor",
                        sort: (p) => p.supervisorName,
                        render: (p) => p.supervisorName,
                    },
                    {
                        key: "duration",
                        header: "Duration",
                        nowrap: true,
                        sort: (p) => p.durationWeeks,
                        render: (p) => `${p.durationWeeks} week${p.durationWeeks === 1 ? "" : "s"}`,
                    },
                    {
                        key: "seats",
                        header: "Seats",
                        width: 150,
                        sort: (p) => p.remainingSeats ?? p.capacity,
                        render: (p) => {
                            const left = p.remainingSeats ?? p.capacity;
                            return (
                                <Stack gap={4}>
                                    <Progress
                                        value={
                                            p.capacity
                                                ? ((p.capacity - left) / p.capacity) * 100
                                                : 0
                                        }
                                        color={left === 0 ? "red" : "green"}
                                        size="sm"
                                        radius="xl"
                                        aria-hidden
                                    />
                                    <Text fz="xs" c="dimmed">
                                        {left === 0 ? "Full" : `${left} of ${p.capacity} left`}
                                    </Text>
                                </Stack>
                            );
                        },
                    },
                    {
                        key: "deadline",
                        header: "Deadline",
                        nowrap: true,
                        sort: (p) => p.signUpDeadline,
                        render: (p) => (
                            // Centred in the column, under its "Deadline" heading.
                            <Stack gap={4} align="center">
                                <Text fz="sm">{formatDate(p.signUpDeadline)}</Text>
                                <PostingStatusBadge posting={p} />
                            </Stack>
                        ),
                    },
                ]}
            />
        </Stack>
    );
}
