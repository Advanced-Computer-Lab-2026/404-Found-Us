import { Alert, Badge, Button, Group, Modal, Stack, Text } from "@mantine/core";
import { IconEdit, IconUsers } from "@tabler/icons-react";
import { termNameOf, type ScheduleTemplate } from "../../api/scheduleTemplates.ts";
import { EmptyState } from "../ui/PageStates.tsx";
import { StatusBadge } from "../ui/StatusBadge.tsx";
import { TemplateTimetable } from "./TemplateTimetable.tsx";
import { plural, templateName, type TemplateDetails } from "./templateDetails.ts";

/** A template at a glance: its facts and the week its students will have. */
export function TemplatePreviewModal({
    template,
    details,
    required,
    onClose,
    onEdit,
    onStudents,
}: {
    template: ScheduleTemplate;
    details: TemplateDetails;
    required: number | null;
    onClose: () => void;
    onEdit: () => void;
    onStudents: () => void;
}) {
    const facts = [
        `Semester ${template.semester}`,
        termNameOf(template.term),
        required === null
            ? `${details.creditHours} credit hours`
            : `${details.creditHours} credit hours (${required} needed)`,
        plural(template.assignedStudentCount ?? 0, "student"),
        details.seatsLeft === null ? "" : `${plural(details.seatsLeft, "seat")} left`,
    ].filter(Boolean);

    return (
        <Modal
            opened
            onClose={onClose}
            size="min(1180px, 96vw)"
            title={
                <Group gap={10} component="span">
                    {templateName(template)}
                    <StatusBadge status={template.isPublished ? "Published" : "Unpublished"} />
                </Group>
            }
        >
            <Stack gap={16}>
                <Group justify="space-between" gap={12}>
                    <Text fz="sm" c="dimmed">
                        {facts.join(" · ")}
                    </Text>
                    <Group gap={8}>
                        <Button
                            size="xs"
                            variant="default"
                            leftSection={<IconEdit size={16} />}
                            onClick={onEdit}
                        >
                            Edit courses
                        </Button>
                        <Button
                            size="xs"
                            leftSection={<IconUsers size={16} />}
                            disabled={!template.isPublished}
                            title={
                                template.isPublished
                                    ? undefined
                                    : "Publish the template before assigning students"
                            }
                            onClick={onStudents}
                        >
                            Students
                        </Button>
                    </Group>
                </Group>

                {details.problemCount > 0 && (
                    <Alert color="red" title="Some courses can't be scheduled any more">
                        {details.courses
                            .filter((course) => course.problem)
                            .map(
                                ({ offering, problem }) =>
                                    `${offering?.course?.courseCode ?? "A removed offering"}: ${problem?.toLowerCase()}`,
                            )
                            .join(" · ")}
                    </Alert>
                )}

                <Group gap={6}>
                    {details.courses.map(({ offeringId, offering, problem }) => (
                        <Badge
                            key={offeringId}
                            variant="light"
                            color={problem ? "red" : "brand"}
                            radius="sm"
                            tt="none"
                        >
                            {offering
                                ? `${offering.course?.courseCode} · ${offering.course?.creditHours ?? 0} CH`
                                : "Removed offering"}
                        </Badge>
                    ))}
                </Group>

                {details.meetings.length > 0 ? (
                    <TemplateTimetable details={details} />
                ) : (
                    <EmptyState title="No sessions" text="This template has no scheduled slots." />
                )}
            </Stack>
        </Modal>
    );
}
