import { useEffect, useState } from "react";
import { ActionIcon, Alert, Button, Combobox, Group, Modal, Stack, Text, TextInput, Tooltip, useCombobox } from "@mantine/core";
import { IconShare3 } from "@tabler/icons-react";
import {
    createAnalyticsShare,
    findAnalyticsShareRecipients,
    type AnalyticsShareRecipient,
} from "../../api/analytics.ts";

export function ShareAnalyticsAnswerButton({ submissionId }: { submissionId: string }) {
    const [opened, setOpened] = useState(false);
    const [search, setSearch] = useState("");
    const [recipient, setRecipient] = useState<AnalyticsShareRecipient | null>(null);
    const combobox = useCombobox({
        onDropdownClose: () => combobox.resetSelectedOption(),
    });
    const [directory, setDirectory] = useState<{ search: string; users?: AnalyticsShareRecipient[]; error?: string } | null>(null);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [sharedWith, setSharedWith] = useState("");

    const searchText = search.trim();
    const currentDirectory = directory?.search === searchText ? directory : null;

    useEffect(() => {
        if (!opened || recipient) return;
        let ignore = false;

        const timer = window.setTimeout(() => {
            void findAnalyticsShareRecipients(submissionId, searchText).then(
                ({ recipients }) => {
                    if (!ignore) setDirectory({ search: searchText, users: recipients });
                },
                (reason: unknown) => {
                    if (!ignore) setDirectory({ search: searchText, error: reason instanceof Error ? reason.message : "Could not load staff." });
                },
            );
        }, 250);

        return () => {
            ignore = true;
            window.clearTimeout(timer);
        };
    }, [opened, recipient, searchText, submissionId]);

    function open() {
        combobox.closeDropdown();
        setDirectory(null);
        setSearch("");
        setRecipient(null);
        setError("");
        setSharedWith("");
        setOpened(true);
    }

    async function save() {
        if (!recipient || saving) return;
        combobox.closeDropdown();

        setSaving(true);
        setError("");
        try {
            await createAnalyticsShare(submissionId, recipient.id);
            setSharedWith(recipient.name);
        } catch (reason) {
            setError(reason instanceof Error ? reason.message : "Could not share the answer. Please try again.");
        } finally {
            setSaving(false);
        }
    }

    return (
        <>
            <Tooltip label="Share answer" events={{ hover: true, focus: true, touch: false }}>
                <ActionIcon
                    type="button"
                    aria-label="Share answer"
                    variant="light"
                    color="brand"
                    size={32}
                    radius="md"
                    style={{ flexShrink: 0 }}
                    onClick={open}
                >
                    <IconShare3 size={19} aria-hidden="true" />
                </ActionIcon>
            </Tooltip>
            <Modal opened={opened} onClose={() => { if (!saving) setOpened(false); }} title="Share answer" centered>
                {sharedWith ? (
                    <Stack gap="sm">
                        <Alert color="green" role="status" title={`Shared with ${sharedWith}`}>
                            They can open the answer from their notifications.
                        </Alert>
                        <Group justify="flex-end">
                            <Button type="button" onClick={() => setOpened(false)}>Done</Button>
                        </Group>
                    </Stack>
                ) : (
                    <Stack gap="sm">
                        <Combobox
                            store={combobox}
                            withinPortal
                            zIndex={1000}
                            position="bottom-start"
                            shadow="md"
                            onOptionSubmit={(id) => {
                                const selected = currentDirectory?.users?.find((user) => user.id === id);
                                if (!selected) return;
                                setRecipient(selected);
                                combobox.closeDropdown();
                            }}
                        >
                            <Combobox.Target>
                                <TextInput
                                    label="Recipient"
                                    placeholder="Search by name or email"
                                    value={recipient?.name ?? search}
                                    maxLength={80}
                                    disabled={saving}
                                    autoComplete="off"
                                    rightSection={<Combobox.Chevron />}
                                    rightSectionPointerEvents="none"
                                    onClick={() => combobox.openDropdown()}
                                    onFocus={() => combobox.openDropdown()}
                                    onBlur={() => combobox.closeDropdown()}
                                    onChange={(event) => {
                                        setSearch(event.currentTarget.value);
                                        setRecipient(null);
                                        setError("");
                                        combobox.resetSelectedOption();
                                        combobox.openDropdown();
                                    }}
                                />
                            </Combobox.Target>
                            <Combobox.Dropdown>
                                <Combobox.Options mah={220} style={{ overflowY: "auto" }}>
                                    {currentDirectory === null ? (
                                        <Combobox.Empty>Finding staff…</Combobox.Empty>
                                    ) : currentDirectory.error ? (
                                        <Combobox.Empty>{currentDirectory.error}</Combobox.Empty>
                                    ) : currentDirectory.users?.length ? (
                                        currentDirectory.users.map(({ id, name, email, role }) => (
                                            <Combobox.Option key={id} value={id} active={recipient?.id === id}>
                                                <Text size="sm">{name}</Text>
                                                <Text size="xs" c="dimmed">{role} · {email}</Text>
                                            </Combobox.Option>
                                        ))
                                    ) : (
                                        <Combobox.Empty>No eligible staff match your search.</Combobox.Empty>
                                    )}
                                </Combobox.Options>
                            </Combobox.Dropdown>
                        </Combobox>
                        {error && <Alert color="red">{error}</Alert>}
                        <Group justify="flex-end">
                            <Button type="button" loading={saving} disabled={!recipient} onClick={() => void save()}>
                                Send
                            </Button>
                        </Group>
                    </Stack>
                )}
            </Modal>
        </>
    );
}
