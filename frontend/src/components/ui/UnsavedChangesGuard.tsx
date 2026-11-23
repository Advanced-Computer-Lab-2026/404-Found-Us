import { useEffect, type RefObject } from "react";
import { useBlocker } from "react-router";
import { Button, Group, Modal, Stack, Text } from "@mantine/core";

/**
 * Asks before leaving a form with unsaved changes: for links, Back, switching a
 * tab kept in the URL, and closing or reloading the browser tab. Set `allow` to
 * true just before navigating away on purpose, such as after saving.
 */
export function UnsavedChangesGuard({
    when,
    allow,
    what = "changes",
}: {
    when: boolean;
    allow?: RefObject<boolean>;
    /** What would be lost, such as "graduation plan changes". */
    what?: string;
}) {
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

    return (
        <Modal
            opened={blocked}
            onClose={() => blocker.reset?.()}
            title="Leave without saving?"
            size="sm"
        >
            <Stack gap={16}>
                <Text fz={14}>Your unsaved {what} will be lost if you leave now.</Text>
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
