import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router";
import { Button, Group, Stack, Text } from "@mantine/core";
import { AppHeader } from "../components/AppHeader.tsx";
import { DataTable } from "../components/ui/DataTable.tsx";
import { formatDate } from "../utils/format.ts";
import { getMyInternships, type StudentInternship } from "../api/internships.ts";

// Req 129 and 132: a student sees the internal internships open to their major
// and semester, as a list like the app's other lists. Postings past their
// sign-up deadline are hidden by the server. A row opens its details (Req 133).
export function MyInternshipsPage() {
    const navigate = useNavigate();
    const [params] = useSearchParams();
    // A notification links to ?posting=<id>; open that posting's details.
    const postingId = params.get("posting");
    const [items, setItems] = useState<StudentInternship[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        let active = true;
        getMyInternships()
            .then((rows) => {
                if (!active) return;
                setError(null);
                setItems(rows);
            })
            .catch((e) => {
                if (active)
                    setError(e instanceof Error ? e.message : "Unable to load internal internships");
            });
        return () => {
            active = false;
        };
    }, [attempt]);

    if (postingId) return <Navigate to={`/my-internships/${postingId}`} replace />;

    return (
        <Stack gap={24}>
            <AppHeader
                title="Internal internships"
                subtitle="Internal internships for your major and semester that are still open for sign-up"
            />
            <Group justify="space-between">
                <Text fz="sm" c="dimmed">
                    {items
                        ? `${items.length} available internal internship${items.length === 1 ? "" : "s"}`
                        : ""}
                </Text>
                {/* Req 135: the internal internships I signed up for */}
                <Button component={Link} to="/my-internship-signups" variant="light">
                    My sign-ups
                </Button>
            </Group>
            <DataTable<StudentInternship>
                rows={items}
                rowKey={(item) => item.posting._id}
                error={error}
                onRetry={() => setAttempt((a) => a + 1)}
                noun="internal internship"
                pageSize={10}
                minWidth={640}
                onRowClick={(item) => navigate(`/my-internships/${item.posting._id}`)}
                rowLabel={(item) => `Open ${item.posting.title}`}
                empty={{
                    title: "No internal internships",
                    text: "When a coordinator posts an internal internship for your major and semester, it appears here until its sign-up deadline.",
                }}
                columns={[
                    {
                        key: "title",
                        header: "Title",
                        render: (item) => (
                            <Text fz="sm" fw={600}>
                                {item.posting.title}
                            </Text>
                        ),
                    },
                    {
                        key: "supervisor",
                        header: "Supervisor",
                        render: (item) => item.posting.supervisorName,
                    },
                    {
                        key: "majors",
                        header: "Majors",
                        render: (item) => item.posting.eligibleMajors.join(", "),
                    },
                    {
                        key: "deadline",
                        header: "Sign-up deadline",
                        nowrap: true,
                        render: (item) => formatDate(item.posting.signUpDeadline),
                    },
                    {
                        key: "seats",
                        header: "Seats left",
                        nowrap: true,
                        render: (item) => {
                            const left = item.posting.remainingSeats ?? item.posting.capacity;
                            return left === 0 ? "Full" : left;
                        },
                    },
                ]}
            />
        </Stack>
    );
}
