import { useState } from "react";
import { useNavigate } from "react-router";
import { Button, Group, Paper, Text, ThemeIcon } from "@mantine/core";
import { IconBooks, IconClipboardList } from "@tabler/icons-react";
import { ActionCard } from "../ui/ActionCard.tsx";
import { getElectiveWindow, skipSurvey } from "../../api/electives.ts";
import { useLoad } from "../../hooks/useLoad.ts";
import { errorMessage } from "../../utils/errors.ts";
import { showError } from "../../utils/feedback.ts";
import { formatDate } from "../../utils/format.ts";
import "./electives.css";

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
                detail={`See your suggested electives · closes ${closes}`}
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
            <div className="elective-prompt">
                <ThemeIcon size={40} radius="md" variant="light" color="brand" aria-hidden>
                    <IconClipboardList size={22} />
                </ThemeIcon>
                <div>
                    <Text fw={650}>
                        {status === "draft"
                            ? "Finish your elective survey"
                            : "Get elective suggestions that fit you"}
                    </Text>
                    <Text fz="sm" c="dimmed">
                        {status === "draft" ? "Pick up where you left off" : "A 2-minute survey"} ·
                        closes {closes}
                    </Text>
                </div>
                <Group gap={8} className="elective-prompt-actions" wrap="nowrap">
                    {status === "not_started" && (
                        <Button variant="default" loading={skipping} onClick={() => void skip()}>
                            Skip for now
                        </Button>
                    )}
                    <Button onClick={() => navigate("/electives/survey")}>
                        {status === "draft" ? "Continue survey" : "Take the survey"}
                    </Button>
                </Group>
            </div>
        </Paper>
    );
}
