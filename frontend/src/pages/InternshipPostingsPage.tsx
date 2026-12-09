import { useEffect, useState } from "react";
import { Link } from "react-router";
import { Badge, Button, Group, Stack, Text } from "@mantine/core";
import { IconArrowRight, IconPencil, IconPlus, IconUsers } from "@tabler/icons-react";
import { AppHeader } from "../components/AppHeader.tsx";
import { InternshipPost } from "../components/StudentInternships.tsx";
import { EmptyState, ErrorState, LoadingState, NoAccess } from "../components/ui/PageStates.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import { daysUntil } from "../utils/format.ts";
import { getInternships, type InternshipPosting } from "../api/internships.ts";

// Req 129-130: every internship posting, shown as a feed of full posts (the
// same design students see). Creating and editing happen on their own page
// (InternshipPostingFormPage); each post opens its details and students.
export function InternshipPostingsPage() {
    const { user } = useAuth();
    // Administrators view postings; only Coordinators create them.
    if (user?.role === "Coordinator") return <PostingsFeed canManage />;
    if (user?.role === "Administrator") return <PostingsFeed canManage={false} />;
    // Advisors (and Instructors) see the postings they supervise, read-only.
    if (user?.role === "Advisor" || user?.role === "Instructor")
        return <PostingsFeed canManage={false} supervising />;
    return <NoAccess text="Only staff can view internship postings." />;
}

/** "Open for sign-up" until the deadline day ends, then "Sign-up closed". */
function DeadlineBadge({ deadline }: { deadline: string }) {
    const days = daysUntil(deadline);
    const open = days === null || days >= 0;
    return (
        <Badge variant="light" color={open ? "green" : "gray"}>
            {open ? "Open for sign-up" : "Sign-up closed"}
        </Badge>
    );
}

function PostingsFeed({
    canManage,
    supervising = false,
}: {
    canManage: boolean;
    /** The server returns only the postings this user supervises. */
    supervising?: boolean;
}) {
    const [postings, setPostings] = useState<InternshipPosting[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);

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

    return (
        <Stack gap={24}>
            <AppHeader
                title={supervising ? "Internships you supervise" : "Internship postings"}
                subtitle={
                    supervising
                        ? "Internal internships where a coordinator named you as the supervisor, and the students who signed up"
                        : "Internal internships, shown to every eligible student as soon as they are posted"
                }
            />
            <Group justify="space-between" maw={760}>
                <Text fz="sm" c="dimmed">
                    {postings
                        ? `${postings.length} posting${postings.length === 1 ? "" : "s"}`
                        : ""}
                </Text>
                {canManage && (
                    <Button
                        component={Link}
                        to="/internships/new"
                        leftSection={<IconPlus size={16} />}
                    >
                        Create posting
                    </Button>
                )}
            </Group>

            {error ? (
                <ErrorState message={error} onRetry={() => setAttempt((a) => a + 1)} />
            ) : !postings ? (
                <LoadingState />
            ) : postings.length === 0 ? (
                <EmptyState
                    framed
                    title={
                        supervising
                            ? "You supervise no internships yet"
                            : "No internship postings yet"
                    }
                    text={
                        canManage
                            ? "Create a posting and it will be shown to every eligible student."
                            : supervising
                              ? "When a coordinator names you as the supervisor of an internal internship, it appears here."
                              : "Postings appear here once a coordinator creates them."
                    }
                />
            ) : (
                <Stack gap="lg" maw={760}>
                    {postings.map((p) => (
                        <InternshipPost
                            key={p._id}
                            posting={p}
                            badge={<DeadlineBadge deadline={p.signUpDeadline} />}
                            footer={
                                <>
                                    <Group gap={6}>
                                        <IconUsers size={16} aria-hidden />
                                        <Text fz="sm" c="dimmed">
                                            Shown to {p.eligibleCount ?? 0} eligible student
                                            {p.eligibleCount === 1 ? "" : "s"}
                                        </Text>
                                    </Group>
                                    <Group gap="xs">
                                        {canManage && (
                                            <Button
                                                component={Link}
                                                to={`/internships/${p._id}/edit`}
                                                variant="subtle"
                                                size="sm"
                                                leftSection={<IconPencil size={16} />}
                                            >
                                                Edit
                                            </Button>
                                        )}
                                        <Button
                                            component={Link}
                                            to={`/internships/${p._id}`}
                                            variant="light"
                                            size="sm"
                                            rightSection={<IconArrowRight size={16} />}
                                        >
                                            Details and students
                                        </Button>
                                    </Group>
                                </>
                            }
                        />
                    ))}
                </Stack>
            )}
        </Stack>
    );
}
