import { useEffect, useState } from "react";
import {
    Alert,
    Badge,
    Button,
    Checkbox,
    Grid,
    Group,
    Loader,
    Modal,
    Paper,
    Select,
    Stack,
    Text,
    Title,
} from "@mantine/core";
import {
    IconBook,
    IconSchool,
    IconArrowRight,
    IconAdjustmentsHorizontal,
} from "@tabler/icons-react";
import { apiRequest } from "../api/client.ts";
import {
    addBachelorProject,
    removeBachelorProject,
    type AdvisingSchedule,
} from "../api/advisingSchedules.ts";
interface Options {
    eligibility: { eligible: boolean; reason: string };
    courses: { _id: string; courseName: string; courseCode: string; creditHours: number }[];
}
export function BachelorProjectCard({
    studentId,
    termId,
    season,
    schedule,
    editable,
    onChanged,
    mode,
    onChooseNormal,
    changeBlockedReason,
}: {
    studentId: string;
    termId: string;
    season: string;
    schedule: AdvisingSchedule;
    editable: boolean;
    onChanged: () => void | Promise<void>;
    mode: "normal" | "project" | null;
    onChooseNormal: () => void;
    changeBlockedReason?: string | null;
}) {
    const [options, setOptions] = useState<Options | null>(null),
        [course, setCourse] = useState<string | null>(null),
        [error, setError] = useState<string | null>(null),
        [saving, setSaving] = useState(false),
        [dialog, setDialog] = useState<"project" | "normal" | null>(null),
        [confirmed, setConfirmed] = useState(false);
    const existing = [...schedule.mandatoryCourses, ...schedule.additionalCourses];
    useEffect(() => {
        let active = true;
        if (editable)
            apiRequest<Options>(
                `/advising-schedules/${encodeURIComponent(studentId)}/bachelor-project?termId=${encodeURIComponent(termId)}`,
            )
                .then((data) => {
                    if (active) {
                        setOptions(data);
                        if (data.courses.length === 1) setCourse(data.courses[0]._id);
                    }
                })
                .catch((err) => {
                    if (active) setError(err.message);
                });
        return () => {
            active = false;
        };
    }, [studentId, termId, editable, schedule.bachelorProject?.course]);
    function open(value: "project" | "normal") {
        setConfirmed(false);
        setError(null);
        setDialog(value);
    }
    async function apply() {
        setSaving(true);
        setError(null);
        try {
            if (dialog === "normal") {
                await removeBachelorProject(studentId, termId);
                onChooseNormal();
            } else if (course) {
                await addBachelorProject(
                    studentId,
                    termId,
                    course,
                    season as "Winter" | "Spring",
                    existing.length
                        ? { replaceCourses: true, expectedUpdatedAt: schedule.updatedAt }
                        : undefined,
                );
            }
            await onChanged();
            setDialog(null);
        } catch (err) {
            setError(err instanceof Error ? err.message : "Unable to change semester plan");
        } finally {
            setSaving(false);
        }
    }
    return (
        <>
            <Paper radius="xl" p={24} withBorder>
                <Stack gap="md">
                    <Group justify="space-between" align="flex-start" gap="sm">
                        <div style={{ flex: 1, minWidth: 220 }}>
                            <Text size="xs" c="dimmed" fw={700} tt="uppercase">
                                Semester plan
                            </Text>
                            <Title order={3} mt={5}>
                                {mode
                                    ? mode === "project"
                                        ? "Bachelor-project semester"
                                        : "Coursework semester"
                                    : "What are you planning this term?"}
                            </Title>
                        </div>
                        {mode && editable && (
                            <Button
                                variant="subtle"
                                color="gray"
                                size="compact-sm"
                                radius="md"
                                leftSection={<IconAdjustmentsHorizontal size={15} />}
                                onClick={() => open(mode === "project" ? "normal" : "project")}
                                disabled={
                                    Boolean(changeBlockedReason) ||
                                    (mode !== "project" &&
                                        (!options?.eligibility.eligible || !options.courses.length))
                                }
                            >
                                Change semester plan
                            </Button>
                        )}
                    </Group>
                    {!mode ? (
                        <>
                            <Text c="dimmed" size="sm">
                                Choose the semester plan first. Course selection will follow its
                                rules.
                            </Text>
                            <Grid>
                                <Grid.Col span={{ base: 12, sm: 6 }}>
                                    <Paper withBorder radius="lg" p="lg" h="100%">
                                        <Stack h="100%">
                                            <IconBook size={26} />
                                            <Text fw={600}>Coursework semester</Text>
                                            <Text size="sm" c="dimmed">
                                                Choose mandatory and additional courses within the
                                                student's credit allowance.
                                            </Text>
                                            <Button
                                                mt="auto"
                                                variant="light"
                                                disabled={!editable}
                                                onClick={onChooseNormal}
                                            >
                                                Choose coursework semester
                                            </Button>
                                        </Stack>
                                    </Paper>
                                </Grid.Col>
                                <Grid.Col span={{ base: 12, sm: 6 }}>
                                    <Paper withBorder radius="lg" p="lg" h="100%">
                                        <Stack h="100%">
                                            <Group justify="space-between">
                                                <IconSchool size={26} />
                                                {options && (
                                                    <Badge
                                                        color={
                                                            options.eligibility.eligible
                                                                ? "green"
                                                                : "gray"
                                                        }
                                                    >
                                                        {options.eligibility.eligible
                                                            ? "Eligible"
                                                            : "Not eligible"}
                                                    </Badge>
                                                )}
                                            </Group>
                                            <Text fw={600}>Bachelor-project semester</Text>
                                            <Text size="sm" c="dimmed">
                                                Project plus up to 2 core courses and 2 humanities.
                                                Accompanying courses require approval and
                                                settlement.
                                            </Text>
                                            <Button
                                                mt="auto"
                                                disabled={
                                                    !editable || Boolean(changeBlockedReason) ||
                                                    !options?.eligibility.eligible ||
                                                    !options.courses.length
                                                }
                                                onClick={() => open("project")}
                                            >
                                                Choose bachelor-project semester
                                            </Button>
                                        </Stack>
                                    </Paper>
                                </Grid.Col>
                            </Grid>
                        </>
                    ) : (
                        <Group justify="space-between" align="flex-start">
                            <Stack gap={5}>
                                <Text size="sm">
                                    {mode === "project"
                                        ? `${schedule.bachelorProject?.courseName} · ${season} · ${schedule.bachelorProject?.creditHours} project hours`
                                        : "Add required courses first, then use the remaining allowance for other eligible courses."}
                                </Text>
                                {mode === "project" && !changeBlockedReason && (
                                    <Text size="sm" c="dimmed">
                                        Next: request accompanying courses, obtain approval and
                                        settle their charges.
                                    </Text>
                                )}
                            </Stack>
                        </Group>
                    )}
                    {changeBlockedReason && (
                        <Text size="sm" c="dimmed">
                            {changeBlockedReason}
                        </Text>
                    )}
                    {editable && !options && !error && <Loader size="xs" />}
                    {options && !options.eligibility.eligible && !schedule.bachelorProject && (
                        <Text size="sm" c="dimmed">
                            Bachelor project unavailable: {options.eligibility.reason}
                        </Text>
                    )}
                    {options?.eligibility.eligible && !options.courses.length && (
                        <Text size="sm" c="dimmed">
                            No published bachelor-project offering is available for this student in{" "}
                            {season}.
                        </Text>
                    )}
                    {error && !dialog && <Alert color="red">{error}</Alert>}
                </Stack>
            </Paper>
            <Modal
                opened={Boolean(dialog)}
                onClose={() => {
                    if (!saving) setDialog(null);
                }}
                title={
                    dialog === "project"
                        ? "Set up bachelor-project semester"
                        : "Switch to coursework semester"
                }
                centered
                radius="lg"
                closeOnClickOutside={!saving}
                closeOnEscape={!saving}
            >
                <Stack gap="md">
                    {error && <Alert color="red">{error}</Alert>}
                    {dialog === "project" ? (
                        <>
                            <Select
                                label={`Bachelor project · ${season}`}
                                value={course}
                                onChange={setCourse}
                                data={
                                    options?.courses.map((c) => ({
                                        value: c._id,
                                        label: `${c.courseCode} · ${c.courseName} · ${c.creditHours} hours`,
                                    })) ?? []
                                }
                                disabled={saving}
                            />
                            <Text size="sm" c="dimmed">
                                All accompanying courses require extra-hours approval and payment or
                                confirmed deferral.
                            </Text>
                            {existing.length > 0 && (
                                <Alert
                                    color="orange"
                                    title={`${existing.length} courses are already selected`}
                                >
                                    <Text size="sm">
                                        Switching clears these draft selections and any draft slot
                                        choices. They are not automatically approved as accompanying
                                        courses.
                                    </Text>
                                    <Stack gap={4} mt="sm">
                                        {existing.map((c) => (
                                            <Text size="sm" key={c.course}>
                                                {c.courseCode} · {c.courseName}
                                            </Text>
                                        ))}
                                    </Stack>
                                    <Text size="sm" mt="sm">
                                        After switching, request eligible courses again under the
                                        project rules. Failed/unattended obligations remain
                                        mandatory.
                                    </Text>
                                </Alert>
                            )}
                            {existing.length > 0 && (
                                <Checkbox
                                    label="Clear the listed course selections and draft slots, and switch to a bachelor-project semester."
                                    checked={confirmed}
                                    onChange={(e) => setConfirmed(e.currentTarget.checked)}
                                    disabled={saving}
                                />
                            )}
                        </>
                    ) : (
                        <>
                            <Text size="sm">
                                Remove the bachelor project and return to the coursework semester
                                allowance. Pending or settled extra-hours requests must be resolved
                                or reversed first.
                            </Text>
                            <Checkbox
                                label="Remove the project and reset draft slot choices."
                                checked={confirmed}
                                onChange={(e) => setConfirmed(e.currentTarget.checked)}
                                disabled={saving}
                            />
                        </>
                    )}
                    <Group justify="flex-end">
                        <Button variant="default" disabled={saving} onClick={() => setDialog(null)}>
                            Keep current schedule
                        </Button>
                        <Button
                            loading={saving}
                            disabled={
                                dialog === "project"
                                    ? !course || (existing.length > 0 && !confirmed)
                                    : !confirmed
                            }
                            rightSection={<IconArrowRight size={16} />}
                            onClick={() => void apply()}
                        >
                            {dialog === "project"
                                ? "Use bachelor-project semester"
                                : "Use coursework semester"}
                        </Button>
                    </Group>
                </Stack>
            </Modal>
        </>
    );
}
