import { Alert, Anchor } from "@mantine/core";
import { IconInfoCircle } from "@tabler/icons-react";
import { Link } from "react-router";

export function ExtraHoursWalletBanner({ showWalletLink = false }: { showWalletLink?: boolean }) {
    return (
        <Alert
            color="brand"
            radius="lg"
            icon={<IconInfoCircle size={18} />}
            title="Extra credit hours"
        >
            Please check your wallet balance to pay for extra credit hours.
            {showWalletLink && (
                <>
                    {" "}
                    <Anchor component={Link} to="/wallet" fw={600}>
                        View wallet
                    </Anchor>
                </>
            )}
        </Alert>
    );
}
