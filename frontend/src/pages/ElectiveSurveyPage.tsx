import { useRef, useState } from "react";
import { useNavigate } from "react-router";
import {
    ActionIcon,
    Alert,
    Badge,
    Button,
    Checkbox,
    Group,
    Paper,
    Radio,
    SimpleGrid,
    Stack,
    Text,
    ThemeIcon,
} from "@mantine/core";
import { ElectiveSection } from "../components/electives/ElectiveSection.tsx";
import {
    IconArrowDown,
    IconArrowUp,
    IconCalendarEvent,
    IconListCheck,
    IconLock,
    IconSparkles,
} from "@tabler/icons-react";
import { AppHeader } from "../components/AppHeader.tsx";
import { ErrorState, LoadingState } from "../components/ui/PageStates.tsx";
import { UnsavedChangesGuard } from "../components/ui/UnsavedChangesGuard.tsx";
import "../components/electives/electives.css";
import {
    getSurvey,
    saveSurvey,
    type StudentSurvey,
    type SurveyQuestion,
} from "../api/electives.ts";
import { useLoad } from "../hooks/useLoad.ts";
import { errorMessage } from "../utils/errors.ts";
import { showError, showSuccess } from "../utils/feedback.ts";
import { formatDate, formatDateTime } from "../utils/format.ts";

type Answers = Record<string, string[]>;

function initialAnswers(survey: StudentSurvey): Answers {
    return Object.fromEntries(survey.questions.map((question) => [question.key, question.answer]));
}

function QuestionInput({
    question,
    value,
    onChange,
    disabled,
}: {
    question: SurveyQuestion;
    value: string[];
    onChange: (value: string[]) => void;
    disabled: boolean;
}) {
    if (question.type === "multiple") {
        const max = question.maxChoices;
        return (
            <Checkbox.Group value={value} onChange={onChange}>
                <Stack gap={8}>
                    {question.options.map((option) => (
                        <Checkbox
                            key={option.value}
                            value={option.value}
                            label={option.label}
                            disabled={
                                disabled ||
                                (max !== null &&
                                    value.length >= max &&
                                    !value.includes(option.value))
                            }
                        />
                    ))}
                </Stack>
            </Checkbox.Group>
        );
    }

    if (question.type === "ranking") {
        const order = value.length > 0 ? value : question.options.map((option) => option.value);
        const labelOf = (key: string) =>
            question.options.find((option) => option.value === key)?.label ?? key;
        function move(index: number, by: number) {
            const next = [...order];
            [next[index], next[index + by]] = [next[index + by]!, next[index]!];
            onChange(next);
        }
        return (
            <Stack gap={6}>
                {value.length === 0 && (
                    <Text fz="xs" c="dimmed">
                        Not ranked yet. Use the arrows to put the most important first.
                    </Text>
                )}
                {order.map((key, index) => (
                    <div key={key} className="elective-ranking-row">
                        <Text className="elective-question-number" fw={700} w={20}>
                            {index + 1}
                        </Text>
                        <Text fz="sm" style={{ flex: 1 }}>
                            {labelOf(key)}
                        </Text>
                        <ActionIcon
                            variant="subtle"
                            color="gray"
                            aria-label={`Move ${labelOf(key)} up`}
                            disabled={disabled || index === 0}
                            onClick={() => move(index, -1)}
                        >
                            <IconArrowUp size={16} />
                        </ActionIcon>
                        <ActionIcon
                            variant="subtle"
                            color="gray"
                            aria-label={`Move ${labelOf(key)} down`}
                            disabled={disabled || index === order.length - 1}
                            onClick={() => move(index, 1)}
                        >
                            <IconArrowDown size={16} />
                        </ActionIcon>
                    </div>
                ))}
                {value.length > 0 && !disabled && (
                    <Button variant="subtle" size="xs" w="fit-content" onClick={() => onChange([])}>
                        Clear ranking
                    </Button>
                )}
            </Stack>
        );
    }

    // "single" and "rating": one answer.
    return (
        <Radio.Group value={value[0] ?? null} onChange={(choice) => onChange([choice])}>
            {question.type === "rating" ? (
                <Group gap={18}>
                    {question.options.map((option) => (
                        <Radio
                            key={option.value}
                            value={option.value}
                            label={option.label}
                            disabled={disabled}
                        />
                    ))}
                </Group>
            ) : (
                <Stack gap={8}>
                    {question.options.map((option) => (
                        <Radio
                            key={option.value}
                            value={option.value}
                            label={option.label}
                            disabled={disabled}
                        />
                    ))}
                </Stack>
            )}
        </Radio.Group>
    );
}

/** What the survey is, in three short facts the student can take in at a glance. */
function SurveyIntro({ survey }: { survey: StudentSurvey }) {
    const required = survey.questions.filter((question) => question.required).length;
    const optional = survey.questions.length - required;
    const facts = [
        {
            icon: IconListCheck,
            title: `${survey.questions.length} short questions`,
            text: optional > 0 ? `${required} required, ${optional} optional` : "All required",
        },
        {
            icon: IconSparkles,
            title: "Shapes your suggestions",
            text: "It never chooses a course for you",
        },
        {
            icon: IconCalendarEvent,
            title: "You can change it later",
            text: survey.window.closesAt
                ? `Until ${formatDate(survey.window.closesAt)}`
                : "While elective selection is open",
        },
    ];
    return (
        <Paper p={20}>
            <SimpleGrid cols={{ base: 1, sm: 3 }} spacing={16}>
                {facts.map(({ icon: Icon, title, text }) => (
                    <Group key={title} gap={12} wrap="nowrap" align="flex-start">
                        <ThemeIcon size={36} radius="md" variant="light" color="brand" aria-hidden>
                            <Icon size={20} />
                        </ThemeIcon>
                        <div>
                            <Text fw={600} fz="sm">
                                {title}
                            </Text>
                            <Text fz="sm" c="dimmed">
                                {text}
                            </Text>
                        </div>
                    </Group>
                ))}
            </SimpleGrid>
        </Paper>
    );
}

function SurveyForm({
    survey,
    onSaved,
}: {
    survey: StudentSurvey;
    onSaved: (s: StudentSurvey) => void;
}) {
    const navigate = useNavigate();
    const [answers, setAnswers] = useState<Answers>(() => initialAnswers(survey));
    const [saved, setSaved] = useState<Answers>(() => initialAnswers(survey));
    const [missing, setMissing] = useState<Set<string>>(new Set());
    const [saving, setSaving] = useState<"draft" | "submit" | null>(null);
    const leaving = useRef(false);

    const submitted = survey.status === "submitted";
    const readOnly = !survey.editable;
    const dirty = JSON.stringify(answers) !== JSON.stringify(saved);

    function setAnswer(key: string, value: string[]) {
        setAnswers((current) => ({ ...current, [key]: value }));
        if (value.length > 0) {
            setMissing((current) => {
                const next = new Set(current);
                next.delete(key);
                return next;
            });
        }
    }

    async function save(submit: boolean) {
        if (submit) {
            const unanswered = survey.questions.filter(
                (question) => question.required && (answers[question.key] ?? []).length === 0,
            );
            if (unanswered.length > 0) {
                setMissing(new Set(unanswered.map((question) => question.key)));
                document
                    .getElementById(`question-${unanswered[0]!.key}`)
                    ?.scrollIntoView({ behavior: "smooth", block: "center" });
                showError(
                    "Some questions need an answer",
                    "Answer every question marked required.",
                );
                return;
            }
        }
        setSaving(submit ? "submit" : "draft");
        try {
            const result = await saveSurvey(
                Object.entries(answers).map(([questionKey, values]) => ({ questionKey, values })),
                submit,
            );
            const stored = initialAnswers(result);
            setAnswers(stored);
            setSaved(stored);
            onSaved(result);
            if (submit) {
                showSuccess(
                    submitted ? "Answers updated" : "Survey submitted",
                    "Your elective recommendations now use your answers.",
                );
                leaving.current = true;
                navigate("/electives");
            } else {
                showSuccess(
                    "Draft saved",
                    "You can finish the survey any time before the window closes.",
                );
            }
        } catch (error) {
            showError(submit ? "Survey not submitted" : "Draft not saved", errorMessage(error));
        } finally {
            setSaving(null);
        }
    }

    return (
        <Stack gap={16}>
            <UnsavedChangesGuard when={dirty && !readOnly} allow={leaving} what="survey answers" />
            {readOnly ? (
                <Alert color="gray" icon={<IconLock size={18} />} title="This survey is closed">
                    Elective selection is not open, so these answers can no longer change.
                </Alert>
            ) : (
                <SurveyIntro survey={survey} />
            )}

            {survey.questions.map((question, index) => (
                <div key={question.key} id={`question-${question.key}`}>
                    <ElectiveSection>
                        <Stack gap={12}>
                            <Group gap={8} align="baseline" wrap="nowrap">
                                <Text className="elective-question-number" fw={700}>
                                    {index + 1}.
                                </Text>
                                <Text fw={600} style={{ flex: 1 }}>
                                    {question.text}
                                </Text>
                                {question.required ? (
                                    <Badge variant="light" color="gray" size="sm">
                                        Required
                                    </Badge>
                                ) : (
                                    <Badge variant="outline" color="gray" size="sm">
                                        Optional
                                    </Badge>
                                )}
                            </Group>
                            <QuestionInput
                                question={question}
                                value={answers[question.key] ?? []}
                                onChange={(value) => setAnswer(question.key, value)}
                                disabled={readOnly}
                            />
                            {missing.has(question.key) && (
                                <Text fz="sm" c="red.8" role="alert">
                                    Answer this question to submit the survey.
                                </Text>
                            )}
                        </Stack>
                    </ElectiveSection>
                </div>
            ))}

            <Group justify="space-between" align="center" wrap="wrap" gap={12}>
                <Text fz="sm" c="dimmed">
                    {survey.submittedAt
                        ? `Last submitted ${formatDateTime(survey.submittedAt)}`
                        : survey.status === "draft" && survey.updatedAt
                          ? `Draft saved ${formatDateTime(survey.updatedAt)}`
                          : "Not submitted yet"}
                </Text>
                {!readOnly && (
                    <Group gap={8}>
                        <Button
                            variant="default"
                            onClick={() => {
                                leaving.current = true;
                                navigate("/electives");
                            }}
                        >
                            Cancel
                        </Button>
                        {!submitted && (
                            <Button
                                variant="default"
                                loading={saving === "draft"}
                                disabled={saving !== null || !dirty}
                                onClick={() => void save(false)}
                            >
                                Save draft
                            </Button>
                        )}
                        <Button
                            loading={saving === "submit"}
                            disabled={saving !== null || (submitted && !dirty)}
                            onClick={() => void save(true)}
                        >
                            {submitted ? "Update answers" : "Submit survey"}
                        </Button>
                    </Group>
                )}
            </Group>
        </Stack>
    );
}

/** Req 130-131: answer, save and update the elective-preference survey. */
export function ElectiveSurveyPage() {
    const result = useLoad(() => getSurvey());
    const [latest, setLatest] = useState<StudentSurvey | null>(null);
    const survey = latest ?? result.data;

    const header = <AppHeader title="Elective survey" titleSize={27} />;
    if (result.error) {
        return (
            <Stack gap={16}>
                {header}
                <ErrorState message={result.error} onRetry={result.reload} />
            </Stack>
        );
    }
    if (!survey) {
        return (
            <Stack gap={16}>
                {header}
                <LoadingState />
            </Stack>
        );
    }
    return (
        <Stack gap={16}>
            {header}
            <SurveyForm survey={survey} onSaved={setLatest} />
        </Stack>
    );
}
