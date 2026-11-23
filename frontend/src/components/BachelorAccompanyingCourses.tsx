import { useState } from "react";
import { Alert, Badge, Button, Checkbox, Group, Paper, Stack, Text, Title } from "@mantine/core";
import {
    requestExtraHours,
    type ExtraHoursOptions,
    type DraftExtraHoursRequest,
} from "../api/extraHours.ts";
import { LoadingState } from "./ui/PageStates.tsx";
export function BachelorAccompanyingCourses({
    studentId,
    termId,
    options,
    request,
    loading,
    error,
    readOnly,
    onSubmitted,
}: {
    studentId: string;
    termId: string;
    options: ExtraHoursOptions | null;
    request: DraftExtraHoursRequest | null;
    loading: boolean;
    error: string | null;
    readOnly: boolean;
    onSubmitted: () => Promise<void>;
}) {
    const [ids, setIds] = useState<string[]>([]),
        [saving, setSaving] = useState(false),
        [actionError, setActionError] = useState<string | null>(null),
        [submitted, setSubmitted] = useState(false);
    const selected = options?.courses.filter((c) => ids.includes(c._id)) ?? [];
    const hours = selected.reduce((sum, c) => sum + c.creditHours, 0);
    const cost = selected.reduce(
        (sum, c) => sum + c.creditHours * (c.status === "Failed" ? 1000 : 800),
        0,
    );
    async function submit() {
        if (!selected.length || saving || submitted || request) return;
        setSaving(true);
        setActionError(null);
        try {
            await requestExtraHours({
                studentId,
                termId,
                courses: selected.map((c) => ({ courseId: c._id })),
            });
            setSubmitted(true);
            await onSubmitted();
        } catch (err) {
            setActionError(err instanceof Error ? err.message : "Unable to submit request");
        } finally {
            setSaving(false);
        }
    }
    const shown = request
        ? request.courses.map((c) => ({
              _id: c.id,
              courseCode: c.courseCode,
              courseName: c.courseName,
              creditHours: c.creditHours ?? c.extraHours,
              category: c.category,
              status: "Requested",
          }))
        : (options?.courses ?? []);
    return (
        <Stack gap="lg">
            <div>
                <Text size="xs" fw={700} c="dimmed" tt="uppercase" mb={8}>
                    Bachelor-project semester
                </Text>
                <Title order={3}>Choose accompanying courses</Title>
                <Text size="sm" c="dimmed" mt={6}>
                    Select up to two core courses and two humanities, then submit one request here.
                    All accompanying hours require approval and settlement.
                </Text>
            </div>
            {request && (
                <Alert
                    color={request.activated ? "green" : "brand"}
                    title={
                        request.activated
                            ? "Courses active in this schedule"
                            : request.status === "Pending"
                              ? "Awaiting coordinator approval"
                              : "Awaiting settlement"
                    }
                >
                    {request.activated
                        ? "The approved courses are included in your schedule."
                        : "These courses are requested, not yet active. They will be added after successful payment or confirmed deferral. Continue to slots remains locked."}
                </Alert>
            )}
            {(error || actionError) && <Alert color="red">{actionError ?? error}</Alert>}
            {loading && !request ? (
                <LoadingState variant="list" rows={3} />
            ) : (
                (["core", "humanities"] as const).map((category) => {
                    const courses = shown.filter((c) => c.category === category);
                    const count = request
                        ? courses.length
                        : selected.filter((c) => c.category === category).length;
                    return (
                        <Stack gap="sm" key={category}>
                            <Group justify="space-between">
                                <Text fw={600}>
                                    {category === "core" ? "Core courses" : "Humanities"}
                                </Text>
                                <Badge variant="light" tt="none">
                                    {count} / 2 {request ? "requested" : "chosen"}
                                </Badge>
                            </Group>
                            {category === "humanities" && (
                                <Text size="xs" c="dimmed">
                                    German, Seminar, Introduction to Management and Project
                                    Management.
                                </Text>
                            )}
                            {courses.map((c) => {
                                const checked = request ? true : ids.includes(c._id);
                                const disabled =
                                    readOnly ||
                                    Boolean(request) ||
                                    saving ||
                                    submitted ||
                                    Boolean(error) ||
                                    (!checked &&
                                        (count >= 2 ||
                                            (options?.selectedHours ?? 0) + hours + c.creditHours >
                                                34));
                                return (
                                    <Paper
                                        withBorder
                                        radius="md"
                                        p="md"
                                        key={c._id}
                                        bg={checked ? "brand.0" : undefined}
                                    >
                                        <Group justify="space-between" wrap="nowrap">
                                            <Checkbox
                                                checked={checked}
                                                disabled={disabled}
                                                onChange={() =>
                                                    setIds((current) =>
                                                        checked
                                                            ? current.filter((id) => id !== c._id)
                                                            : [...current, c._id],
                                                    )
                                                }
                                                label={
                                                    <Stack gap={3}>
                                                        <Text size="sm" fw={600}>
                                                            {c.courseCode}
                                                        </Text>
                                                        <Text size="sm">{c.courseName}</Text>
                                                    </Stack>
                                                }
                                            />
                                            <Stack gap={4} align="flex-end">
                                                <Text size="sm" fw={600}>
                                                    {c.creditHours} h
                                                </Text>
                                                <Text size="xs" c="dimmed">
                                                    {request
                                                        ? request.activated
                                                            ? "Active"
                                                            : "Requested"
                                                        : c.status}
                                                </Text>
                                            </Stack>
                                        </Group>
                                    </Paper>
                                );
                            })}
                            {!courses.length && (
                                <Text size="sm" c="dimmed">
                                    {request
                                        ? "No courses in this category were requested."
                                        : "No eligible courses in this category are currently available."}
                                </Text>
                            )}
                        </Stack>
                    );
                })
            )}
            {request?.courses.some((c) => !c.category) && (
                <Alert color="orange">
                    Some older request courses have no category information. Refresh after the
                    backend updates.
                </Alert>
            )}
            {!request && !readOnly && (
                <Paper bg="gray.0" p="md" radius="md">
                    <Stack gap="sm">
                        <Group justify="space-between">
                            <Text fw={600}>
                                {selected.length} / 4 courses chosen · {hours} chargeable hours
                            </Text>
                            <Text fw={700}>EGP {cost.toLocaleString()}</Text>
                        </Group>
                        <Text size="xs" c="dimmed">
                            Submitting requests approval. It does not charge the student or activate
                            the courses.
                        </Text>
                        <Button
                            onClick={() => void submit()}
                            loading={saving}
                            disabled={
                                !selected.length ||
                                loading ||
                                Boolean(error) ||
                                !options ||
                                submitted
                            }
                        >
                            {submitted
                                ? "Request submitted"
                                : "Submit accompanying courses for approval"}
                        </Button>
                    </Stack>
                </Paper>
            )}
        </Stack>
    );
}
