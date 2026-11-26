import { useEffect, useState } from "react";
import {
    Alert,
    Button,
    Group,
    Modal,
    Select,
    Stack,
    Text,
    TextInput,
    Textarea,
} from "@mantine/core";
import {
    getExitExamEligibility,
    requestExitExam,
    type ExitExamEligibility,
} from "../api/exitExams.ts";
import { errorMessage } from "../utils/errors.ts";
import { LoadingState } from "./ui/PageStates.tsx";

/** A few words on why a student cannot get an exit exam now, for the dropdown. */
function shortReason(item: ExitExamEligibility): string {
    if (item.request?.status === "pending") return "request pending";
    if (item.request?.status === "approved") return "already approved";
    const several = /has (\d+) remaining failed courses/.exec(item.reason);
    if (several) return `${several[1]} failed courses`;
    if (/no remaining failed course/.test(item.reason)) return "no failed course";
    if (/can be repeated/.test(item.reason)) return "can be placed in a term";
    return "not eligible";
}

/**
 * Req 108: the Advisor picks one of their 8th-semester students and explains
 * why the student's only failed course cannot be placed. Students who do not
 * qualify are listed but disabled, with a short reason beside their name.
 */
export function RequestExitExamModal({
    opened,
    onClose,
    onRequested,
}: {
    opened: boolean;
    onClose: () => void;
    onRequested: () => void;
}) {
    const [students, setStudents] = useState<ExitExamEligibility[] | null>(null);
    const [studentId, setStudentId] = useState<string | null>(null);
    const [justification, setJustification] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [sending, setSending] = useState(false);

    // Mounted only while open (see the requests page), so each opening starts
    // fresh and loads the current eligibility.
    useEffect(() => {
        if (!opened) return;
        let cancelled = false;
        getExitExamEligibility()
            .then(({ items }) => {
                if (cancelled) return;
                setStudents(items);
                // Preselect when exactly one student qualifies.
                const eligible = items.filter((item) => item.canRequest);
                setStudentId(eligible.length === 1 ? eligible[0]!.studentId : null);
            })
            .catch((err: unknown) => {
                if (!cancelled) setError(errorMessage(err, "Could not load your students."));
            });
        return () => {
            cancelled = true;
        };
    }, [opened]);

    const selected = students?.find((item) => item.studentId === studentId) ?? null;
    const eligibleCount = students?.filter((item) => item.canRequest).length ?? 0;

    async function handleSend() {
        if (!selected) return;
        setSending(true);
        setError(null);
        try {
            await requestExitExam(selected.studentId, justification.trim());
            setJustification("");
            setStudentId(null);
            onRequested();
            onClose();
        } catch (err) {
            setError(errorMessage(err, "Could not send the request."));
        } finally {
            setSending(false);
        }
    }

    return (
        <Modal
            opened={opened}
            onClose={onClose}
            title="Request an exit exam"
            size="lg"
            styles={{ title: { fontWeight: 600 } }}
        >
            <Stack gap={16}>
                <Text fz="sm" c="dimmed">
                    For a student whose only failed course can&apos;t be placed in Winter, Spring
                    or Summer.
                </Text>

                {error && <Alert color="red">{error}</Alert>}

                {!students && !error && (
                    <LoadingState variant="list" rows={3} />
                )}

                {students && students.length === 0 && (
                    <Alert color="gray">You have no advising students in their 8th semester.</Alert>
                )}

                {students && students.length > 0 && (
                    <>
                        <Select
                            label="Student"
                            placeholder={eligibleCount === 0 ? "No eligible students" : "Choose a student"}
                            data={students.map((item) => ({
                                value: item.studentId,
                                label: item.canRequest
                                    ? `${item.fullName} · ${item.studentId}`
                                    : `${item.fullName} · ${shortReason(item)}`,
                                disabled: !item.canRequest,
                            }))}
                            value={studentId}
                            onChange={setStudentId}
                            searchable
                            allowDeselect={false}
                        />

                        {/* The course is the student's only failed one; the server chooses it. */}
                        {selected?.course && (
                            <TextInput
                                label="Course"
                                description={selected.reason}
                                value={`${selected.course.courseCode} · ${selected.course.courseName} · ${selected.course.creditHours} credit hours`}
                                readOnly
                                variant="filled"
                            />
                        )}

                        <Textarea
                            label="Justification"
                            description="Why the course can't be placed. At least 10 characters."
                            placeholder="e.g. Not offered in any remaining term"
                            value={justification}
                            onChange={(event) => setJustification(event.currentTarget.value)}
                            autosize
                            minRows={3}
                            maxRows={8}
                            maxLength={2000}
                            disabled={!selected}
                            required
                        />
                    </>
                )}

                <Group justify="flex-end" gap={10}>
                    <Button variant="default" onClick={onClose}>
                        Cancel
                    </Button>
                    <Button
                        color="brand"
                        loading={sending}
                        disabled={!selected || justification.trim().length < 10}
                        onClick={() => void handleSend()}
                    >
                        Send request
                    </Button>
                </Group>
            </Stack>
        </Modal>
    );
}
