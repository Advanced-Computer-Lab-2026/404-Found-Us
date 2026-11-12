import { useEffect, useState } from "react";
import { useParams, useSearchParams } from "react-router";
import { Alert, Group, Loader, Paper, Stack, Title } from "@mantine/core";
import { AdvisingScheduleWorkflowHeader } from "../../components/AdvisingScheduleWorkflowHeader.tsx";
import {
    getAdvisingScheduleDetails,
    type AdvisingValidationIssue,
    validateAdvisingSchedule,
} from "../../api/advisingSchedules.ts";
import { getActiveTerm, getTerm } from "../../api/terms.ts";

export function AdvisingScheduleReviewPage() {
    const { studentId } = useParams<{ studentId: string }>();
    const [params] = useSearchParams();
    const requestedTermId = params.get("termId");
    const [termId, setTermId] = useState<string | null>(null);
    const [issues, setIssues] = useState<AdvisingValidationIssue[] | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;
        void (async () => {
            try {
                if (!studentId) throw new Error("Student ID is missing.");
                const term = requestedTermId
                    ? await getTerm(requestedTermId)
                    : await getActiveTerm();
                if (!term) throw new Error("No active academic term is configured.");
                const details = await getAdvisingScheduleDetails(studentId, term._id);
                if (!details)
                    throw new Error("No advising draft exists for this student and term.");
                const result = await validateAdvisingSchedule(studentId, term._id);
                if (!cancelled) {
                    setTermId(term._id);
                    setIssues(result.issues);
                }
            } catch (reason) {
                if (!cancelled)
                    setError(
                        reason instanceof Error ? reason.message : "Unable to validate the draft.",
                    );
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [requestedTermId, studentId]);

    const resolvedTermId = termId ?? requestedTermId;
    const slotsPath = `/advising-students/${encodeURIComponent(studentId ?? "")}/advising-schedule/slots${resolvedTermId ? `?termId=${encodeURIComponent(resolvedTermId)}` : ""}`;
    return (
        <Stack gap="lg">
            <AdvisingScheduleWorkflowHeader
                studentId={studentId ?? ""}
                step={3}
                backTo={slotsPath}
            />
            {error ? (
                <Alert color="red">{error}</Alert>
            ) : issues === null ? (
                <Group justify="center" py={60}>
                    <Loader />
                </Group>
            ) : (
                <Paper withBorder p="lg">
                    <Stack>
                        <Title order={3}>
                            {issues.length ? "Issues to resolve" : "Schedule is ready for review"}
                        </Title>
                        {issues.length === 0 ? (
                            <Alert color="green">No blocking validation issues were found.</Alert>
                        ) : (
                            issues.map((issue, index) => (
                                <Alert
                                    key={`${issue.code}-${index}`}
                                    color={issue.severity === "blocking" ? "red" : "yellow"}
                                    title={issue.code}
                                >
                                    {issue.message}
                                </Alert>
                            ))
                        )}
                    </Stack>
                </Paper>
            )}
        </Stack>
    );
}
