import { useEffect, useState, type RefObject } from "react";
import { useBlocker } from "react-router";
import { Alert, Button, Group, Modal, Stack, Text } from "@mantine/core";
import { errorMessage } from "../../utils/errors.ts";

/**
 * Asks before leaving a form with unsaved changes: for links, Back, switching a
 * tab kept in the URL, and closing or reloading the browser tab. Set `allow` to
 * true just before navigating away on purpose, such as after saving.
 *
 * With `onSave`, the first choice is to save and then go where the user was going.
 */
export function UnsavedChangesGuard({
    when,
    allow,
    what = "changes",
    onSave,
    saveHint,
}: {
    when: boolean;
    allow?: RefObject<boolean>;
    /** What would be lost, such as "graduation plan changes". */
    what?: string;
    /** Saves the form; throws when it cannot, and the dialog then shows why. */
    onSave?: () => Promise<void>;
    /** Why saving matters, under the question, such as who sees the saved version. */
    saveHint?: string;
}) {
    const [saving, setSaving] = useState(false);
    const [saveError, setSaveError] = useState<string | null>(null);

    const blocker = useBlocker(
        ({ currentLocation, nextLocation }) =>
            when &&
            !allow?.current &&
            (currentLocation.pathname !== nextLocation.pathname ||
                currentLocation.search !== nextLocation.search),
    );

    useEffect(() => {
        if (!when) return;
        const warn = (event: BeforeUnloadEvent) => event.preventDefault();
        window.addEventListener("beforeunload", warn);
        return () => window.removeEventListener("beforeunload", warn);
    }, [when]);

    const blocked = blocker.state === "blocked";

    function stay() {
        if (saving) return;
        setSaveError(null);
        blocker.reset?.();
    }

    async function saveAndLeave() {
        if (!onSave) return;
        setSaving(true);
        setSaveError(null);
        try {
            await onSave();
            blocker.proceed?.();
        } catch (err) {
            // Nothing is lost: the dialog stays open with the form untouched behind it.
            setSaveError(errorMessage(err));
        } finally {
            setSaving(false);
        }
    }

    if (onSave) {
        return (
            <Modal
                opened={blocked}
                onClose={stay}
                title={`You have unsaved ${what}`}
                size="sm"
                centered
                radius="lg"
                closeOnClickOutside={!saving}
                closeOnEscape={!saving}
                withCloseButton={!saving}
            >
                <Stack gap={16}>
                    <Text fz="sm">
                        Save them before you go?{saveHint ? ` ${saveHint}` : ""}
                    </Text>
                    {saveError && <Alert color="red">{saveError}</Alert>}
                    <Group justify="space-between" gap={8}>
                        <Button
                            variant="light"
                            color="red"
                            disabled={saving}
                            onClick={() => {
                                setSaveError(null);
                                blocker.proceed?.();
                            }}
                        >
                            Discard
                        </Button>
                        <Group gap={8}>
                            <Button variant="default" disabled={saving} onClick={stay}>
                                Keep editing
                            </Button>
                            <Button loading={saving} onClick={() => void saveAndLeave()}>
                                Save &amp; leave
                            </Button>
                        </Group>
                    </Group>
                </Stack>
            </Modal>
        );
    }

    return (
        <Modal
            opened={blocked}
            onClose={() => blocker.reset?.()}
            title="Leave without saving?"
            size="sm"
        >
            <Stack gap={16}>
                <Text fz="sm">Your unsaved {what} will be lost if you leave now.</Text>
                <Group justify="flex-end" gap={8}>
                    <Button variant="default" onClick={() => blocker.reset?.()}>
                        Keep editing
                    </Button>
                    <Button color="red" onClick={() => blocker.proceed?.()}>
                        Leave without saving
                    </Button>
                </Group>
            </Stack>
        </Modal>
    );
}
