import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { Badge, Button, Group, Stack, Text } from "@mantine/core";
import { IconPlus } from "@tabler/icons-react";
import { AppHeader } from "../components/AppHeader.tsx";
import { DataTable } from "../components/ui/DataTable.tsx";
import { ErrorState, NoAccess } from "../components/ui/PageStates.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import { formatDate } from "../utils/format.ts";
import { getInternships, type InternshipPosting } from "../api/internships.ts";

// Req 129-130: the list of internship postings. Creating and editing happen on
// their own page (InternshipPostingFormPage).
export function InternshipPostingsPage() {
    const { user } = useAuth();
    // Administrators view postings; only Coordinators create them.
    if (user?.role === "Coordinator") return <PostingsList canCreate />;
    if (user?.role === "Administrator") return <PostingsList canCreate={false} />;
    return <NoAccess text="Only coordinators and administrators can view internship postings." />;
}

function PostingsList({ canCreate }: { canCreate: boolean }) {
    const [postings, setPostings] = useState<InternshipPosting[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);
    const navigate = useNavigate();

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
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => {
            active = false;
        };
    }, [attempt]);

    return (
        <Stack gap={24}>
            <AppHeader
                title="Internship postings"
                subtitle="Internal internships, shown to every eligible student as soon as they are posted"
            />
            {error && <ErrorState message={error} onRetry={() => setAttempt((a) => a + 1)} />}
            {canCreate && (
                <Group justify="flex-end">
                    <Button
                        component={Link}
                        to="/internships/new"
                        leftSection={<IconPlus size={16} />}
                    >
                        Create posting
                    </Button>
                </Group>
            )}
            <DataTable<InternshipPosting>
                rows={postings}
                loading={loading}
                rowKey={(p) => p._id}
                noun="posting"
                pageSize={10}
                minWidth={900}
                empty={{
                    title: "No internship postings yet",
                    text: canCreate
                        ? "Create a posting and it will be shown to every eligible student."
                        : "Postings appear here once a coordinator creates them.",
                }}
                columns={[
                    {
                        key: "posting",
                        header: "Posting",
                        render: (p) => (
                            <>
                                <Text fz="sm" fw={600}>
                                    {p.title}
                                </Text>
                                <Text fz="xs" c="dimmed">
                                    {p.supervisorName}
                                </Text>
                            </>
                        ),
                    },
                    {
                        key: "dates",
                        header: "Dates",
                        render: (p) => (
                            <>
                                <Text fz="sm">
                                    {formatDate(p.startDate)} – {formatDate(p.endDate)}
                                </Text>
                                <Text fz="xs" c="dimmed">
                                    {p.durationWeeks} weeks · sign up by{" "}
                                    {formatDate(p.signUpDeadline)}
                                </Text>
                            </>
                        ),
                    },
                    {
                        key: "eligibility",
                        header: "Eligibility",
                        render: (p) => (
                            <>
                                <Text fz="sm">{p.eligibleMajors.join(", ")}</Text>
                                <Text fz="xs" c="dimmed">
                                    Semester {p.eligibleSemesters.join(", ")}
                                </Text>
                            </>
                        ),
                    },
                    {
                        // Req 130: capacity and remaining seats
                        key: "seats",
                        header: "Seats",
                        sort: (p) => p.remainingSeats ?? p.capacity,
                        render: (p) => {
                            const left = p.remainingSeats ?? p.capacity;
                            return (
                                <>
                                    <Badge variant="light" color={left === 0 ? "orange" : "green"}>
                                        {left} of {p.capacity} left
                                    </Badge>
                                    <Text fz="xs" c="dimmed" mt={4}>
                                        {p.signedUpCount ?? 0} signed up
                                    </Text>
                                </>
                            );
                        },
                    },
                    {
                        key: "eligible",
                        header: "Eligible",
                        sort: (p) => p.eligibleCount ?? 0,
                        render: (p) => p.eligibleCount ?? 0,
                    },
                ]}
                onRowClick={(p) => navigate(`/internships/${p._id}`)}
                rowLabel={(p) => `Open ${p.title}`}
            />
        </Stack>
    );
}
