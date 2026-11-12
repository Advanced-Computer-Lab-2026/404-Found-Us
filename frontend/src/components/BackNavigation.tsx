import { Button } from "@mantine/core";
import { IconArrowLeft } from "@tabler/icons-react";
import { useNavigate } from "react-router";

interface BackNavigationProps {
    label?: string;
    to?: string;
}

export function BackNavigation({ label = "Back", to }: BackNavigationProps) {
    const navigate = useNavigate();

    return (
        <Button
            variant="subtle"
            color="gray"
            leftSection={<IconArrowLeft size={16} />}
            onClick={() => (to ? navigate(to) : navigate(-1))}
            style={{ width: "fit-content" }}
        >
            {label}
        </Button>
    );
}
