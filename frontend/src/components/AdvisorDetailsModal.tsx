import { Button, Group, Modal, Stack, Text } from "@mantine/core";
import { IconUserMinus, IconUsers } from "@tabler/icons-react";
import { useNavigate } from "react-router";
import type { AdvisorSummary } from "../api/advisorManagement.ts";
import "./advisorDetails.css";

/**
 * One advisor in the advising system: how many students are assigned to them, a way to
 * reassign those students, and removing the advisor (Req 12).
 */
export function AdvisorDetailsModal({
    advisor,
    onClose,
    onRemove,
}: {
    advisor: AdvisorSummary | null;
    onClose: () => void;
    /** Opens the confirmation; removing happens there. */
    onRemove: (advisor: AdvisorSummary) => void;
}) {
    const navigate = useNavigate();
    const count = advisor?.caseload ?? 0;

    return (
        <Modal
            opened={advisor !== null}
            onClose={onClose}
            title={
                advisor && (
                    <div>
                        <Text fw={700} fz="lg" lh={1.25}>
                            {advisor.fullName}
                        </Text>
                        <Text fz="sm" c="dimmed">
                            {advisor.email}
                        </Text>
                    </div>
                )
            }
            size={480}
            centered
        >
            {advisor && (
                <Stack gap={18}>
                    {/* How many students would need a new advisor */}
                    <Group justify="space-between" className="advisor-count">
                        <Group gap={10}>
                            <IconUsers size={20} color="var(--mantine-color-dimmed)" />
                            <div>
                                <Text fz={22} fw={700} lh={1.1}>
                                    {count}
                                </Text>
                                <Text fz="xs" c="dimmed">
                                    assigned {count === 1 ? "student" : "students"}
                                </Text>
                            </div>
                        </Group>
                        {count > 0 && (
                            <Button
                                variant="default"
                                onClick={() =>
                                    navigate(
                                        `/advisor-assignments?status=assigned&advisor=${encodeURIComponent(advisor.id)}`,
                                    )
                                }
                            >
                                Reassign students
                            </Button>
                        )}
                    </Group>

                    {/* Req 12: removing keeps the advisor's past actions. */}
                    <div className="advisor-danger">
                        <div>
                            <Text fz="sm" fw={600} c="red.8">
                                Remove from the advising system
                            </Text>
                            <Text fz="xs" c="dimmed">
                                Their previous actions are kept.
                                {count > 0 &&
                                    ` ${count === 1 ? "1 student" : `${count} students`} will need a new advisor.`}
                            </Text>
                        </div>
                        <Button
                            variant="outline"
                            color="red"
                            leftSection={<IconUserMinus size={16} />}
                            onClick={() => onRemove(advisor)}
                        >
                            Remove advisor
                        </Button>
                    </div>
                </Stack>
            )}
        </Modal>
    );
}
