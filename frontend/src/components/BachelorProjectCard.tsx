import { useEffect, useState } from "react";
import {
    ActionIcon,
    Alert,
    Badge,
    Button,
    Checkbox,
    Grid,
    Group,
    Loader,
    Modal,
    Paper,
    Popover,
    Select,
    Stack,
    Text,
    Title,
    Tooltip,
} from "@mantine/core";
import {
    IconBook,
    IconSchool,
    IconArrowRight,
    IconAdjustmentsHorizontal,
    IconInfoCircle,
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
    const changeDisabled =
        Boolean(changeBlockedReason) ||
        (mode !== "project" && (!options?.eligibility.eligible || !options.courses.length));
    const planSummary =
        mode === "project"
            ? `${schedule.bachelorProject?.courseName} · ${season} · ${schedule.bachelorProject?.creditHours} project hours.${changeBlockedReason ? "" : " Next: request accompanying courses, obtain approval and settle their charges."}`
            : "Add required courses first, then use the remaining allowance for other eligible courses.";
    const planNotes = [
        changeBlockedReason,
        options &&
            !options.eligibility.eligible &&
            !schedule.bachelorProject &&
            `Bachelor project unavailable: ${options.eligibility.reason}`,
        options?.eligibility.eligible &&
            !options.courses.length &&
            `No published bachelor-project offering is available for this student in ${season}.`,
    ].filter((note): note is string => Boolean(note));

    return (
        <>
            {mode ? (
                <div className="semester-plan">
                    <div style={{ minWidth: 0 }}>
                        <Text fz="xs" c="dimmed" lh={1.3}>
                            Semester plan
                        </Text>
                        <Text fz="sm" fw={600} lh={1.3}>
                            {mode === "project" ? "Bachelor project" : "Coursework"}
                            {mode === "project" && schedule.bachelorProject && (
                                <Text span inherit fw={400} c="dimmed">
                                    {" "}
                                    · {season} · {schedule.bachelorProject.creditHours} hours
                                </Text>
                            )}
                        </Text>
                        {error && !dialog && (
                            <Text fz="xs" c="red.8" role="alert">
                                {error}
                            </Text>
                        )}
                    </div>
                    <Popover width={320} position="bottom-end" withArrow shadow="md">
                        <Popover.Target>
                            <ActionIcon
                                variant="subtle"
                                color="gray"
                                aria-label="About the semester plan"
                            >
                                <IconInfoCircle size={18} />
                            </ActionIcon>
                        </Popover.Target>
                        <Popover.Dropdown>
                            <Stack gap={8}>
                                {[planSummary, ...planNotes].map((note) => (
                                    <Text key={note} fz="sm">
                                        {note}
                                    </Text>
                                ))}
                            </Stack>
                        </Popover.Dropdown>
                    </Popover>
                    {editable && (
                        <Tooltip
                            label={planNotes.join(" ")}
                            disabled={!changeDisabled || planNotes.length === 0}
                            multiline
                            w={300}
                            withArrow
                        >
                            <span>
                                <Button
                                    variant="default"
                                    size="xs"
                                    leftSection={<IconAdjustmentsHorizontal size={15} />}
                                    loading={!options && !error}
                                    onClick={() => open(mode === "project" ? "normal" : "project")}
                                    disabled={changeDisabled}
                                >
                                    Change plan
                                </Button>
                            </span>
                        </Tooltip>
                    )}
                </div>
            ) : (
                <Paper p="lg">
                    <Stack gap="sm">
                        <div>
                            <Title order={3}>What are you planning this term?</Title>
                            <Text c="dimmed" size="sm" mt={4}>
                                Choose the semester plan first. Course selection will follow its
                                rules.
                            </Text>
                        </div>
                    <Grid>
                            <Grid.Col span={{ base: 12, sm: 6 }}>
                                <Paper withBorder p="md" h="100%">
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
                                <Paper withBorder p="md" h="100%">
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
                        {planNotes.map((note) => (
                            <Text key={note} size="sm" c="dimmed">
                                {note}
                            </Text>
                        ))}
                        {editable && !options && !error && <Loader size="xs" />}
                        {error && !dialog && <Alert color="red">{error}</Alert>}
                    </Stack>
                </Paper>
            )}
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
