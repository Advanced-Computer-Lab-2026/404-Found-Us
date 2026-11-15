import { Group, Progress, Text } from "@mantine/core";
import { passwordSchema } from "@404-found-us/shared";

type Strength = { level: 1 | 2 | 3; label: string; color: string };

// Red: fails a requirement. Once requirements are met, one point each for 10+ chars,
// 14+ chars and a symbol: yellow for 0-1 points, green for 2+.
function getStrength(password: string): Strength {
    if (!passwordSchema.safeParse(password).success) {
        return { level: 1, label: "Weak", color: "red" };
    }
    const points =
        Number(password.length >= 10) +
        Number(password.length >= 14) +
        Number(/[^A-Za-z0-9]/.test(password));
    return points >= 2
        ? { level: 3, label: "Strong", color: "green" }
        : { level: 2, label: "Okay", color: "yellow" };
}

export function PasswordStrengthMeter({ password }: { password: string }) {
    if (password.length === 0) return null;

    const { level, label, color } = getStrength(password);

    return (
        <div aria-live="polite">
            <Group gap={4} grow>
                {[1, 2, 3].map((segment) => (
                    <Progress
                        key={segment}
                        size={6}
                        value={segment <= level ? 100 : 0}
                        color={color}
                    />
                ))}
            </Group>
            <Text fz={12} mt={4} c={color}>
                {label}
                {level === 2 && " – make it longer or add a symbol"}
            </Text>
        </div>
    );
}
