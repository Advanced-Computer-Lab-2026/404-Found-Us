import { useState } from "react";
import { Alert, Anchor, Button, Group, List, Modal, Stack, Text } from "@mantine/core";
import { Link } from "react-router";
import { IconWand } from "@tabler/icons-react";
import {
    autoAssignElectives,
    type AutoAssignResult,
    type ElectiveStudentList,
} from "../../api/electiveSelection.ts";
import { formatDate } from "../../utils/format.ts";
import { showError, showSuccess } from "../../utils/feedback.ts";
import { ElectiveSection } from "./ElectiveSection.tsx";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Where elective selection stands this term, in one sentence. */
function windowLine({ window, term }: Pick<ElectiveStudentList, "window" | "term">) {
    switch (window.state) {
        case "open":
            return `Selection is open until ${formatDate(window.closesAt!)}.`;
        case "not-open":
            return `Selection opens on ${formatDate(window.opensAt!)}.`;
        case "closed":
            return `Selection closed on ${formatDate(window.closesAt!)}.`;
        default:
            return `Elective selection is not set up for ${term.name}.`;
    }
}

const studentLink = (studentId: string, advising = false) =>
    `/students/${encodeURIComponent(studentId)}${advising ? "?tab=electives" : ""}`;

/**
 * Req 143 (Coordinator): once the window has closed, gives electives to the
 * Normal Students who did not choose, then lists who still needs handling.
 */
export function ElectiveAutoAssign({
    list,
    onDone,
}: {
    list: ElectiveStudentList;
    onDone: () => void;
}) {
    const [confirming, setConfirming] = useState(false);
    const [running, setRunning] = useState(false);
    const [result, setResult] = useState<AutoAssignResult | null>(null);
    const { ready, students } = list.autoAssign;

    async function run() {
        setRunning(true);
        try {
            const outcome = await autoAssignElectives();
            setResult(outcome);
            setConfirming(false);
            showSuccess(
                "Auto-assign finished",
                `${plural(outcome.assigned.length, "student")} assigned, ${outcome.manual.length} to handle manually.`,
            );
            onDone();
        } catch (error) {
            showError("Could not auto-assign", error instanceof Error ? error.message : undefined);
        } finally {
            setRunning(false);
        }
    }

    const description = !ready
        ? `${windowLine(list)} Normal Students who have not chosen by then can be auto-assigned afterwards.`
        : students > 0
          ? `${windowLine(list)} ${plural(students, "Normal Student")} did not choose electives.`
          : `${windowLine(list)} Every Normal Student has electives.`;

    return (
        <ElectiveSection
            title={`${list.term.name} electives`}
            description={description}
            actions={
                ready && students > 0 ? (
                    <Button
                        leftSection={<IconWand size={16} />}
                        onClick={() => setConfirming(true)}
                    >
                        Auto-assign electives
                    </Button>
                ) : undefined
            }
        >
            {result && <AutoAssignOutcome result={result} />}

            <Modal
                opened={confirming}
                onClose={() => setConfirming(false)}
                title="Auto-assign electives?"
                centered
            >
                <Stack gap={16}>
                    <Text fz="sm">
                        {plural(students, "Normal Student")} will each get electives from their top
                        recommendations that still have seats, priority electives first. Seats are
                        taken and students are notified. Advising Students are left to their
                        Advisors.
                    </Text>
                    <Group justify="flex-end">
                        <Button
                            variant="default"
                            onClick={() => setConfirming(false)}
                            disabled={running}
                        >
                            Cancel
                        </Button>
                        <Button onClick={run} loading={running}>
                            Auto-assign
                        </Button>
                    </Group>
                </Stack>
            </Modal>
        </ElectiveSection>
    );
}

function AutoAssignOutcome({ result }: { result: AutoAssignResult }) {
    const { assigned, manual, advising } = result;
    return (
        <Stack gap={12}>
            <Alert color="green" title={`${plural(assigned.length, "student")} auto-assigned`}>
                {assigned.length > 0
                    ? "Filter by the Auto-assigned status below to see them."
                    : "Nobody new could be assigned."}
            </Alert>
            {manual.length > 0 && (
                <Alert
                    color="orange"
                    title={`${plural(manual.length, "student")} need manual handling`}
                >
                    <List size="sm" spacing={4}>
                        {manual.map((m) => (
                            <List.Item key={m.studentId}>
                                <Anchor component={Link} to={studentLink(m.studentId)} fz="sm">
                                    {m.fullName} ({m.studentId})
                                </Anchor>
                                : {m.reason}
                                {m.electives.length > 0 && `. Given ${m.electives.join(", ")}`}
                            </List.Item>
                        ))}
                    </List>
                </Alert>
            )}
            {advising.length > 0 && (
                <Alert
                    color="gray"
                    title={`${plural(advising.length, "Advising Student")} without approved electives`}
                >
                    <Text fz="sm" mb={6}>
                        Advising Students are not auto-assigned. Their Advisors choose with them.
                    </Text>
                    <List size="sm" spacing={4}>
                        {advising.map((a) => (
                            <List.Item key={a.studentId}>
                                <Anchor
                                    component={Link}
                                    to={studentLink(a.studentId, true)}
                                    fz="sm"
                                >
                                    {a.fullName} ({a.studentId})
                                </Anchor>
                                : {a.status}
                            </List.Item>
                        ))}
                    </List>
                </Alert>
            )}
        </Stack>
    );
}
