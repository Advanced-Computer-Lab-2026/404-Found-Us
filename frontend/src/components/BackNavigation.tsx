import { Button } from "@mantine/core";
import { IconArrowLeft } from "@tabler/icons-react";
import { useNavigate } from "react-router";

interface BackNavigationProps {
    label?: string;
    to?: string;
}

export function BackNavigation({ label = "My profile", to = "/profile" }: BackNavigationProps) {
    const navigate = useNavigate();

    return (
        <Button
            variant="subtle"
            color="gray"
            leftSection={<IconArrowLeft size={16} />}
            onClick={() => navigate(to)}
            style={{ width: "fit-content" }}
        >
            {label}
        </Button>
    );
}
