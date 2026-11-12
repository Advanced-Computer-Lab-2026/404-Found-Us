import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { Alert, Button, Group, Loader, Paper, Stack, Title } from "@mantine/core";
import { IconArrowLeft } from "@tabler/icons-react";
import { AppHeader } from "../../components/AppHeader.tsx";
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

    const slotsPath = `/advising-students/${encodeURIComponent(studentId ?? "")}/advising-schedule/slots${termId ? `?termId=${encodeURIComponent(termId)}` : ""}`;
    return (
        <Stack gap="lg">
            <Button
                component={Link}
                to={slotsPath}
                variant="subtle"
                color="gray"
                size="compact-sm"
                leftSection={<IconArrowLeft size={16} />}
                style={{ alignSelf: "flex-start" }}
            >
                Back to slots
            </Button>
            <AppHeader
                title="Review advising schedule."
                subtitle="Resolve blocking validation issues before processing."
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
