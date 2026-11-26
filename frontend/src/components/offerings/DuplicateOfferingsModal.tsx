import { useState } from "react";
import {
    Modal,
    Button,
    Select,
    Stack,
    Group,
    Text,
    Box,
    Divider,
    Alert,
    ScrollArea,
} from "@mantine/core";
import { IconCopy, IconAlertCircle, IconCheck, IconX } from "@tabler/icons-react";
import { duplicateOfferings, type DuplicateOfferingsResponse } from "../../api/offerings";
import { listTerms, type Term } from "../../api/terms";
import { type TermSeason } from "@404-found-us/shared";
import { Paged } from "../ui/Paged.tsx";

interface DuplicateOfferingsModalProps {
    onCompleted?: () => void;
}

export function DuplicateOfferingsModal({ onCompleted }: DuplicateOfferingsModalProps) {
    const [opened, setOpened] = useState(false);
    const [loading, setLoading] = useState(false);
    const [terms, setTerms] = useState<Term[]>([]);
    const [result, setResult] = useState<DuplicateOfferingsResponse | null>(null);
    const [error, setError] = useState<string | null>(null);

    // One "Source Term" pick; its year and season are what the API takes.
    const [sourceTermId, setSourceTermId] = useState("");
    const [formData, setFormData] = useState({
        sourceAcademicYear: "",
        sourceSeason: "" as TermSeason,
        targetTermId: "",
    });

    const handleOpen = async () => {
        setOpened(true);
        setResult(null);
        setError(null);
        try {
            const data = await listTerms();
            setTerms(data);
        } catch {
            setError("Failed to load terms");
        }
    };

    const handleSubmit = async () => {
        if (!formData.sourceAcademicYear || !formData.sourceSeason || !formData.targetTermId)
            return;

        setLoading(true);
        setError(null);
        try {
            const res = await duplicateOfferings(formData);
            setResult(res);
            onCompleted?.();
        } catch (error: unknown) {
            setError(error instanceof Error ? error.message : "An unexpected error occurred");
        } finally {
            setLoading(false);
        }
    };

    const reset = () => {
        setResult(null);
        setError(null);
        setSourceTermId("");
        setFormData({ sourceAcademicYear: "", sourceSeason: "" as TermSeason, targetTermId: "" });
    };

    const getZeroCopyReason = (duplicateResult: DuplicateOfferingsResponse) => {
        if (duplicateResult.sourceCount === 0) {
            return "No offerings were copied because the source term has no course offerings.";
        }

        if (duplicateResult.skipped.length === duplicateResult.sourceCount) {
            return "No offerings were copied because all source offerings already exist in the target term.";
        }

        return "No offerings were copied.";
    };

    return (
        <>
            <Button variant="outline" leftSection={<IconCopy size={16} />} onClick={handleOpen}>
                Duplicate offerings
            </Button>

            <Modal
                opened={opened}
                onClose={() => {
                    setOpened(false);
                    reset();
                }}
                title={
                    <Text fw={700} size="xl">
                        Duplicate Course Offerings
                    </Text>
                }
                centered
            >
                {!result && !error && (
                    <Stack gap="md">
                        <Text size="sm">
                            Select the source term and the target term to duplicate offerings into.
                        </Text>

                        {loading && (
                            <Text size="sm" c="dimmed">
                                Duplicating offerings and checking timetable conflicts…
                            </Text>
                        )}

                        <Select
                            label="Source Term"
                            placeholder="Pick source term"
                            data={terms.map((t) => ({ value: t._id, label: t.name }))}
                            value={sourceTermId || null}
                            onChange={(value) => {
                                const term = terms.find((t) => t._id === value);
                                setSourceTermId(value || "");
                                setFormData({
                                    ...formData,
                                    sourceAcademicYear: term?.academicYear ?? "",
                                    sourceSeason: (term?.season ?? "") as TermSeason,
                                    // A term cannot be copied into itself.
                                    targetTermId:
                                        formData.targetTermId === value ? "" : formData.targetTermId,
                                });
                            }}
                        />

                        <Select
                            label="Target Term"
                            placeholder="Pick target term"
                            data={terms
                                .filter((t) => t._id !== sourceTermId)
                                .map((t) => ({
                                    value: t._id,
                                    label: t.name,
                                }))}
                            value={formData.targetTermId}
                            onChange={(val) =>
                                setFormData({ ...formData, targetTermId: val || "" })
                            }
                        />

                        <Group justify="flex-end" mt="md">
                            <Button
                                variant="subtle"
                                onClick={() => setOpened(false)}
                                disabled={loading}
                            >
                                Cancel
                            </Button>
                            <Button
                                onClick={handleSubmit}
                                loading={loading}
                                disabled={
                                    !formData.sourceAcademicYear ||
                                    !formData.sourceSeason ||
                                    !formData.targetTermId
                                }
                            >
                                Duplicate
                            </Button>
                        </Group>
                    </Stack>
                )}

                {error && (
                    <Stack gap="md">
                        <Alert color="red" icon={<IconAlertCircle size={16} />} title="Error">
                            {error}
                        </Alert>
                        <Button onClick={reset}>Try Again</Button>
                    </Stack>
                )}

                {result && (
                    <Stack gap="md">
                        <Box>
                            <Group gap="xs">
                                <IconCheck color="var(--mantine-color-green-6)" size={16} />
                                <Text fw={600}>
                                    Copied: {result.copied} · Skipped: {result.skipped.length}
                                </Text>
                            </Group>
                            {result.copied === 0 && (
                                <Text size="sm" c="dimmed">
                                    {getZeroCopyReason(result)}
                                </Text>
                            )}
                        </Box>

                        {result.skipped.length > 0 && (
                            <Box>
                                <Divider mb="xs" />
                                <Group gap="xs" mb="xs">
                                    <IconX color="var(--mantine-color-orange-6)" size={16} />
                                    <Text fw={600}>Skipped ({result.skipped.length})</Text>
                                </Group>
                                <Text size="sm" c="dimmed">
                                    Skipped offerings already exist in the target term.
                                </Text>
                            </Box>
                        )}

                        {result.conflicts.length > 0 && (
                            <Box>
                                <Divider mb="xs" />
                                <Group gap="xs" mb="xs">
                                    <IconAlertCircle color="var(--mantine-color-red-6)" size={16} />
                                    <Text fw={600}>Conflicts ({result.conflicts.length})</Text>
                                </Group>
                                <Paged items={result.conflicts} noun="conflict">
                                    {(shown) => (
                                        <ScrollArea h={150}>
                                            <Stack gap="xs">
                                                {shown.map((s, i) => (
                                                    <Text key={i} size="xs" c="dimmed">
                                                        • {s.course}: {s.reason}
                                                    </Text>
                                                ))}
                                            </Stack>
                                        </ScrollArea>
                                    )}
                                </Paged>
                            </Box>
                        )}

                        <Group justify="flex-end" mt="md">
                            <Button
                                onClick={() => {
                                    setOpened(false);
                                    reset();
                                }}
                            >
                                Close
                            </Button>
                        </Group>
                    </Stack>
                )}
            </Modal>
        </>
    );
}
