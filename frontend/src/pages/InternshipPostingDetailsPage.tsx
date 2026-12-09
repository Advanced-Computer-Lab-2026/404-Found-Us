import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { Alert, Badge, Button, Group, Modal, Stack, Tabs, Text, Tooltip } from "@mantine/core";
import { IconChevronLeft, IconPencil, IconTrash, IconUsers } from "@tabler/icons-react";
import { InternshipPost } from "../components/StudentInternships.tsx";
import { showSuccess } from "../utils/feedback.ts";
import { AppHeader } from "../components/AppHeader.tsx";
import { DataTable } from "../components/ui/DataTable.tsx";
import { ErrorState, LoadingState, NoAccess } from "../components/ui/PageStates.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import { formatDateTime } from "../utils/format.ts";
import {
    deleteInternship,
    getInternship,
    getInternshipStudents,
    type InternshipPosting,
    type InternshipStudentRow,
} from "../api/internships.ts";

// Req 130: a Coordinator opens a posting to see its details, its capacity and
// remaining seats, and the students who signed up. Administrators and the
// posting's supervisor see the same, read-only.
export function InternshipPostingDetailsPage() {
    const { user } = useAuth();
    // Advisors (and Instructors) open the postings they supervise, read-only;
    // the server answers 404 for anyone else's.
    const staff =
        user?.role === "Coordinator" ||
        user?.role === "Administrator" ||
        user?.role === "Advisor" ||
        user?.role === "Instructor";
    return staff ? (
        <PostingDetails canManage={user.role === "Coordinator"} />
    ) : (
        <NoAccess text="Only staff can view internship posting details." />
    );
}

function PostingDetails({ canManage }: { canManage: boolean }) {
    const { id = "" } = useParams<{ id: string }>();
    const navigate = useNavigate();
    const [confirmDelete, setConfirmDelete] = useState(false);
    const [deleting, setDeleting] = useState(false);
    const [deleteError, setDeleteError] = useState<string | null>(null);

    // Req 131: a posting with signed-up students cannot be deleted.
    async function remove() {
        setDeleting(true);
        setDeleteError(null);
        try {
            await deleteInternship(id);
            showSuccess("Posting deleted");
            navigate("/internships");
        } catch (e) {
            setDeleteError(e instanceof Error ? e.message : "Unable to delete the posting");
        } finally {
            setDeleting(false);
        }
    }
    const [posting, setPosting] = useState<InternshipPosting | null>(null);
    const [students, setStudents] = useState<InternshipStudentRow[]>([]);
    const [error, setError] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);
    // Read the clock once per mount, not on every render.
    const [now] = useState(() => Date.now());

    useEffect(() => {
        let active = true;
        Promise.all([getInternship(id), getInternshipStudents(id)])
            .then(([p, rows]) => {
                if (!active) return;
                setError(null);
                setPosting(p);
                setStudents(rows);
            })
            .catch((e) => {
                if (active) setError(e instanceof Error ? e.message : "Unable to load the posting");
            });
        return () => {
            active = false;
        };
    }, [id, attempt]);

    const back = (
        <Group>
            <Button
                component={Link}
                to="/internships"
                variant="subtle"
                size="xs"
                leftSection={<IconChevronLeft size={16} />}
            >
                All postings
            </Button>
        </Group>
    );

    if (error)
        return (
            <Stack gap={24}>
                <AppHeader title="Internship posting" />
                {back}
                <ErrorState message={error} onRetry={() => setAttempt((a) => a + 1)} />
            </Stack>
        );
    if (!posting)
        return (
            <Stack gap={24}>
                <AppHeader title="Internship posting" />
                <LoadingState />
            </Stack>
        );

    const signedUp = students.filter((s) => s.status === "Signed Up");
    const signedUpCount = posting.signedUpCount ?? signedUp.length;
    const remaining = posting.remainingSeats ?? Math.max(0, posting.capacity - signedUpCount);
    const full = remaining === 0;
    const closed = new Date(posting.signUpDeadline).getTime() < now;

    return (
        <Stack gap={24}>
            <AppHeader title={posting.title} subtitle={`Supervised by ${posting.supervisorName}`} />
            <Group justify="space-between">
                {back}
                {canManage && (
                    <Group gap="xs">
                        <Button
                            component={Link}
                            to={`/internships/${posting._id}/edit`}
                            variant="light"
                            leftSection={<IconPencil size={16} />}
                        >
                            Edit
                        </Button>
                        <Tooltip
                            label="Students have signed up, so this posting cannot be deleted"
                            disabled={signedUpCount === 0}
                        >
                            {/* A disabled button gets no hover events; the span shows the tooltip. */}
                            <span>
                                <Button
                                    color="red"
                                    variant="light"
                                    leftSection={<IconTrash size={16} />}
                                    disabled={signedUpCount > 0}
                                    onClick={() => {
                                        setDeleteError(null);
                                        setConfirmDelete(true);
                                    }}
                                >
                                    Delete
                                </Button>
                            </span>
                        </Tooltip>
                    </Group>
                )}
            </Group>
            <Modal
                opened={confirmDelete}
                onClose={() => setConfirmDelete(false)}
                title="Delete this posting?"
                centered
            >
                <Stack>
                    {deleteError && <Alert color="red">{deleteError}</Alert>}
                    <Text fz="sm">
                        "{posting.title}" will be removed, and the{" "}
                        {posting.eligibleCount ?? students.length} eligible student(s) will no
                        longer see it. This cannot be undone.
                    </Text>
                    <Group justify="flex-end">
                        <Button variant="default" onClick={() => setConfirmDelete(false)}>
                            Cancel
                        </Button>
                        <Button color="red" loading={deleting} onClick={() => void remove()}>
                            Delete posting
                        </Button>
                    </Group>
                </Stack>
            </Modal>

            {/* Req 130: the posting itself, with capacity and remaining seats */}
            <Stack maw={760}>
                <InternshipPost
                    posting={{ ...posting, remainingSeats: remaining }}
                    badge={
                        full ? (
                            <Badge variant="light" color="red">
                                Full
                            </Badge>
                        ) : (
                            <Badge variant="light" color={closed ? "gray" : "green"}>
                                {closed ? "Sign-up closed" : "Open for sign-up"}
                            </Badge>
                        )
                    }
                    footer={
                        <Group gap={6}>
                            <IconUsers size={16} aria-hidden />
                            <Text fz="sm" c="dimmed">
                                Shown to {posting.eligibleCount ?? students.length} eligible student
                                {(posting.eligibleCount ?? students.length) === 1 ? "" : "s"} ·
                                posted {formatDateTime(posting.createdAt)}
                            </Text>
                        </Group>
                    }
                />
            </Stack>

            <Tabs defaultValue="signed-up" keepMounted={false}>
                <Tabs.List>
                    <Tabs.Tab value="signed-up">Signed up ({signedUp.length})</Tabs.Tab>
                    <Tabs.Tab value="eligible">All eligible ({students.length})</Tabs.Tab>
                </Tabs.List>
                <Tabs.Panel value="signed-up" pt="md">
                    <StudentTable
                        rows={signedUp}
                        signedUp
                        empty="No student has signed up for this internship yet."
                    />
                </Tabs.Panel>
                <Tabs.Panel value="eligible" pt="md">
                    <StudentTable
                        rows={students}
                        empty="No students matched this posting's majors and semesters."
                    />
                </Tabs.Panel>
            </Tabs>
        </Stack>
    );
}

function StudentTable({
    rows,
    signedUp = false,
    empty,
}: {
    rows: InternshipStudentRow[];
    signedUp?: boolean;
    empty: string;
}) {
    return (
        <DataTable<InternshipStudentRow>
            rows={rows}
            rowKey={(r) => r._id}
            noun="student"
            pageSize={10}
            minWidth={640}
            empty={{ title: "No students", text: empty }}
            columns={[
                {
                    key: "student",
                    header: "Student",
                    render: (r) => (
                        <>
                            <Text fz="sm" fw={600}>
                                {r.student?.fullName ?? "Unavailable student"}
                            </Text>
                            <Text fz="xs" c="dimmed">
                                {r.student?.email}
                            </Text>
                        </>
                    ),
                },
                { key: "id", header: "Student ID", render: (r) => r.student?.student.studentId },
                {
                    key: "program",
                    header: "Major · semester",
                    render: (r) =>
                        r.student
                            ? `${r.student.student.major} · ${r.student.student.currentSemester}`
                            : "",
                },
                signedUp
                    ? {
                          key: "when",
                          header: "Signed up",
                          render: (r) => (r.signedUpAt ? formatDateTime(r.signedUpAt) : "—"),
                      }
                    : {
                          key: "status",
                          header: "Status",
                          render: (r) => (
                              <Badge
                                  variant="light"
                                  color={r.status === "Signed Up" ? "blue" : "green"}
                              >
                                  {r.status}
                              </Badge>
                          ),
                      },
            ]}
        />
    );
}
