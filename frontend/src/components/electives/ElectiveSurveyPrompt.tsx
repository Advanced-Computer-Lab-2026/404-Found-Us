import { useState } from "react";
import { useNavigate } from "react-router";
import { Button, Group, Paper, Stack, Text, ThemeIcon } from "@mantine/core";
import { IconBooks, IconClipboardList } from "@tabler/icons-react";
import { ActionCard } from "../ui/ActionCard.tsx";
import { getElectiveWindow, skipSurvey } from "../../api/electives.ts";
import { useLoad } from "../../hooks/useLoad.ts";
import { errorMessage } from "../../utils/errors.ts";
import { showError } from "../../utils/feedback.ts";
import { formatDate } from "../../utils/format.ts";

/**
 * Req 129: on a 9th- or 10th-semester student's home page while elective
 * selection is open. Before the survey: a prompt to take it or skip it. After
 * it: a link to the recommended electives.
 */
export function ElectiveSurveyPrompt() {
    const navigate = useNavigate();
    const info = useLoad(() => getElectiveWindow());
    const [skipping, setSkipping] = useState(false);

    const data = info.data;
    if (!data?.eligible || data.status !== "open") return null;
    const closes = formatDate(data.closesAt);
    const status = data.survey?.status ?? "not_started";

    if (status === "submitted" || status === "skipped") {
        return (
            <ActionCard
                icon={<IconBooks size={22} />}
                title="Choose your electives"
                detail={`See the electives recommended for you. Selection closes on ${closes}.`}
                onClick={() => navigate("/electives")}
            />
        );
    }

    async function skip() {
        setSkipping(true);
        try {
            await skipSurvey();
            info.reload();
        } catch (error) {
            showError("Survey not skipped", errorMessage(error));
        } finally {
            setSkipping(false);
        }
    }

    return (
        <Paper p={20} withBorder role="region" aria-label="Elective survey">
            <Group justify="space-between" align="center" gap={16} wrap="wrap">
                <Group gap={14} wrap="nowrap" align="flex-start" style={{ flex: 1, minWidth: 260 }}>
                    <ThemeIcon size={40} radius="md" variant="light" color="brand" aria-hidden>
                        <IconClipboardList size={22} />
                    </ThemeIcon>
                    <Stack gap={2}>
                        <Text fw={650}>
                            {status === "draft"
                                ? "Finish your elective survey"
                                : "Help us suggest your electives"}
                        </Text>
                        <Text fz="sm" c="dimmed">
                            Answer a few questions about how you like to learn and what interests
                            you. Together with your academic record, they decide which electives we
                            recommend. Elective selection closes on {closes}.
                        </Text>
                    </Stack>
                </Group>
                <Group gap={8}>
                    {status === "not_started" && (
                        <Button
                            variant="subtle"
                            color="gray"
                            loading={skipping}
                            onClick={() => void skip()}
                        >
                            Skip for now
                        </Button>
                    )}
                    <Button onClick={() => navigate("/electives/survey")}>
                        {status === "draft" ? "Continue the survey" : "Take the survey"}
                    </Button>
                </Group>
            </Group>
        </Paper>
    );
}
