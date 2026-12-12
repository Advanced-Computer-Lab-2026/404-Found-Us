import { useEffect, useState } from "react";
import { useParams } from "react-router";
import { Button, Group, Modal, Paper, Stack, Text, Title } from "@mantine/core";
import { AppHeader } from "../components/AppHeader.tsx";
import { StudentDetailsView } from "../components/StudentDetailsView.tsx";
import { getStudentById, updateAccountStatus, type StudentDetails } from "../api/students.ts";
import { LoadingState, ErrorState } from "../components/ui/PageStates.tsx";
import { showSuccess, showError } from "../utils/feedback.ts";
import { errorMessage } from "../utils/errors.ts";
import { StudentInternships } from "../components/StudentInternships.tsx";
import { getStudentInternships, type StudentInternship } from "../api/internships.ts";

// Req 129: the internship postings linked to this student. Hidden when the
// viewer may not see them (for example an advisor who is not theirs).
function StudentInternshipsSection({ studentId }: { studentId: string }) {
    const [items, setItems] = useState<StudentInternship[] | null>(null);
    useEffect(() => {
        let active = true;
        getStudentInternships(studentId)
            .then((rows) => active && setItems(rows))
            .catch(() => active && setItems(null));
        return () => {
            active = false;
        };
    }, [studentId]);
    if (!items) return null;
    return (
        <Paper withBorder p="lg" radius="md" mt="lg">
            <Stack gap="md">
                <Title order={4}>Internships</Title>
                <StudentInternships
                    items={items}
                    emptyText="No internship posting has matched this student's major and semester yet."
                />
            </Stack>
        </Paper>
    );
}

export function StudentDetailsPage() {
    const { studentId } = useParams<{ studentId: string }>();
    const [student, setStudent] = useState<StudentDetails | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [updating, setUpdating] = useState(false);
    const [confirmOpened, setConfirmOpened] = useState(false);

    useEffect(() => {
        async function loadStudent() {
            try {
                setLoading(true);
                const data = await getStudentById(studentId!);
                setStudent(data);
            } catch (err) {
                setError(err instanceof Error ? err.message : "Failed to load student details.");
            } finally {
                setLoading(false);
            }
        }
        loadStudent();
    }, [studentId]);

    async function handleToggleStatus() {
        if (!student) return;
        const nextStatus = !student.isActive;

        if (nextStatus === false) {
            setConfirmOpened(true);
            return;
        }

        await performStatusUpdate(nextStatus);
    }

    async function confirmDeactivation() {
        setConfirmOpened(false);
        await performStatusUpdate(false);
    }

    async function performStatusUpdate(nextStatus: boolean) {
        if (!student) return; // This also fixes your 'possibly null' error
        try {
            setUpdating(true);
            await updateAccountStatus(student.id, nextStatus);
            setStudent((prev) => (prev ? { ...prev, isActive: nextStatus } : null));
            showSuccess(nextStatus ? "Account activated" : "Account deactivated");
        } catch (err) {
            showError("Account not updated", errorMessage(err));
        } finally {
            setUpdating(false);
        }
    }

    // The student's name is the title once it is known.
    const header = <AppHeader title={student?.fullName ?? "Student details"} />;

    if (loading) {
        return (
            <>
                {header}
                <LoadingState />
            </>
        );
    }

    if (error || !student) {
        return (
            <>
                {header}
                <ErrorState message={error || "Student not found"} />
            </>
        );
    }

    return (
        <>
            {header}
            <StudentDetailsView
                student={student}
                onToggleStatus={() => void handleToggleStatus()}
                updatingStatus={updating}
            />
            <StudentInternshipsSection studentId={studentId!} />
            <Modal
                opened={confirmOpened}
                onClose={() => setConfirmOpened(false)}
                title="Deactivate this account?"
                centered
                radius="lg"
            >
                <Stack gap="md">
                    <Text>
                        Are you sure you want to deactivate this account? The user will
                        no longer be able to log in.
                    </Text>
                    <Group justify="flex-end" mt="xl">
                        <Button
                            variant="subtle"
                            onClick={() => setConfirmOpened(false)}
                        >
                            Cancel
                        </Button>
                        <Button color="red" onClick={confirmDeactivation}>
                            Deactivate Account
                        </Button>
                    </Group>
                </Stack>
            </Modal>
        </>
    );
}
