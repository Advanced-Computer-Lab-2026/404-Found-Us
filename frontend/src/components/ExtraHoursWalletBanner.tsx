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
            Settle approved extra hours here using your wallet, Paymob sandbox checkout, or a configured next university installment.
            {showWalletLink && (
                <>
                    {" "}
                    <Anchor component={Link} to="/wallet" fw={600}>
                        Wallet & payments
                    </Anchor>
                </>
            )}
        </Alert>
    );
}
