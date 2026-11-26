import { Button, Group, ThemeIcon } from "@mantine/core";
import { IconCheck } from "@tabler/icons-react";

interface CourseAddActionProps {
    courseCode: string;
    selected: boolean;
    disabled: boolean;
    loading: boolean;
    onAdd: () => void;
}

export function CourseAddAction({
    courseCode,
    selected,
    disabled,
    loading,
    onAdd,
}: CourseAddActionProps) {
    return (
        <Group justify="center" mih={28} miw={64}>
            {selected ? (
                <ThemeIcon
                    variant="light"
                    color="brand"
                    radius="sm"
                    size={28}
                    role="img"
                    aria-label={`${courseCode} added to draft`}
                >
                    <IconCheck size={16} aria-hidden="true" />
                </ThemeIcon>
            ) : (
                <Button
                    type="button"
                    aria-label={loading ? `Adding ${courseCode} to draft` : `Add ${courseCode} to draft`}
                    disabled={disabled}
                    loading={loading}
                    onClick={onAdd}
                    variant="light"
                    color="brand"
                    radius="sm"
                    size="compact-sm"
                    h={28}
                    w={64}
                >
                    Add
                </Button>
            )}
        </Group>
    );
}
