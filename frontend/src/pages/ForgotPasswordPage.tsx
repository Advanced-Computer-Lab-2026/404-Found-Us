import { useEffect, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import {
    Alert,
    Anchor,
    Box,
    Button,
    Group,
    PasswordInput,
    PinInput,
    Stack,
    Text,
    TextInput,
} from "@mantine/core";
import { IconChevronLeft } from "@tabler/icons-react";
import { AuthLayout } from "../components/AuthLayout.tsx";
import { PASSWORD_REQUIREMENTS, passwordSchema } from "@404-found-us/shared";
import { PasswordStrengthMeter } from "../components/PasswordStrengthMeter.tsx";
import { requestPasswordReset, verifyPasswordReset } from "../api/auth.ts";
import { errorMessage } from "../utils/errors.ts";
import { showSuccess } from "../utils/feedback.ts";
import { useAuth } from "../context/AuthContext.tsx";

const RESEND_SECONDS = 60;

function formatCountdown(seconds: number): string {
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export function ForgotPasswordPage() {
    const navigate = useNavigate();
    const location = useLocation();
    const state = location.state as { email?: string; signOut?: boolean } | null;
    const prefilledEmail = state?.email ?? "";
    const { user, logout } = useAuth();
    const mustSignOut = Boolean(state?.signOut && user);
    const [step, setStep] = useState<"request" | "verify">("request");
    const [email, setEmail] = useState(prefilledEmail);
    const [otp, setOtp] = useState("");
    const [newPassword, setNewPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [resendIn, setResendIn] = useState(RESEND_SECONDS);
    const [error, setError] = useState<string | null>(null);
    const [isSubmitting, setIsSubmitting] = useState(false);

    useEffect(() => {
        if (step !== "verify" || resendIn <= 0) return;
        const timer = setTimeout(() => setResendIn((s) => s - 1), 1000);
        return () => clearTimeout(timer);
    }, [step, resendIn]);

    // Opened with "Change password" from the user menu.
    useEffect(() => {
        if (mustSignOut) void logout();
    }, [mustSignOut, logout]);

    async function sendCode() {
        setError(null);
        await requestPasswordReset({ email });
        setResendIn(RESEND_SECONDS);
    }

    async function handleRequest(e: FormEvent) {
        e.preventDefault();
        setIsSubmitting(true);
        try {
            await sendCode();
            setStep("verify");
        } catch (err) {
            setError(errorMessage(err));
        } finally {
            setIsSubmitting(false);
        }
    }

    async function handleResend() {
        setIsSubmitting(true);
        try {
            await sendCode();
        } catch (err) {
            setError(errorMessage(err));
        } finally {
            setIsSubmitting(false);
        }
    }

    async function handleVerify(e: FormEvent) {
        e.preventDefault();
        setError(null);
        setIsSubmitting(true);
        try {
            await verifyPasswordReset({ email, otp, newPassword });
            showSuccess("Password changed", "Sign in with your new password.");
            navigate("/login", { replace: true });
        } catch (err) {
            setError(errorMessage(err));
        } finally {
            setIsSubmitting(false);
        }
    }

    const passwordsMismatch = confirmPassword.length > 0 && confirmPassword !== newPassword;
    const verifyDisabled =
        otp.length !== 6 || !passwordSchema.safeParse(newPassword).success || passwordsMismatch;

    return (
        <AuthLayout>
            <Box component="form" onSubmit={step === "request" ? handleRequest : handleVerify}>
                <Stack gap={20}>
                    <Anchor component={Link} to="/login" fz="sm" fw={500} c="brand.7">
                        <Group gap={6} wrap="nowrap">
                            <IconChevronLeft size={16} />
                            Back to sign in
                        </Group>
                    </Anchor>

                    <Stack gap={6}>
                        <Text fz="xxs" fw={600} c="brand.7" tt="uppercase" lts={0.66}>
                            {step === "request" ? "Step 1 of 2" : "Step 2 of 2"}
                        </Text>
                        <Text component="h1" fz="xxl" fw={700} lh={1.2} m={0}>
                            {step === "request" ? "Forgot your password?" : "Reset your password"}
                        </Text>
                        <Text fz="sm" c="gray.7" lh={1.45}>
                            {step === "request"
                                ? "Enter your GUC email and we'll send you a 6-digit code."
                                : `We sent a 6-digit code to ${email}. It expires in 10 minutes.`}
                        </Text>
                    </Stack>

                    {error && (
                        <Alert color="red" role="alert">
                            {error}
                        </Alert>
                    )}

                    {step === "request" ? (
                        <>
                            <TextInput
                                label="GUC email"
                                type="email"
                                placeholder="you@student.guc.edu.eg"
                                value={email}
                                onChange={(e) => setEmail(e.currentTarget.value)}
                                size="md"
                                required
                                withAsterisk={false}
                            />
                            <Button
                                type="submit"
                                size="md"
                                fullWidth
                                color="brand.6"
                                loading={isSubmitting}
                            >
                                Send code
                            </Button>
                        </>
                    ) : (
                        <>
                            <Stack gap={8}>
                                <Text fz="xs" fw={500}>
                                    One-time code
                                </Text>
                                <PinInput
                                    length={6}
                                    type="number"
                                    oneTimeCode
                                    autoFocus
                                    value={otp}
                                    onChange={setOtp}
                                    gap={8}
                                    styles={{
                                        root: { width: "100%" },
                                        pinInput: { flex: 1, minWidth: 0, height: 52 },
                                        input: {
                                            width: "100%",
                                            height: 52,
                                            fontSize: 20,
                                            fontWeight: 600,
                                            borderRadius: "var(--mantine-radius-md)",
                                        },
                                    }}
                                />
                                <Text fz="xs" lh={1.35}>
                                    <Text component="span" c="dimmed" inherit>
                                        Didn&rsquo;t get it?{" "}
                                    </Text>
                                    {resendIn > 0 ? (
                                        <Text component="span" c="brand.7" inherit>
                                            Resend in {formatCountdown(resendIn)}
                                        </Text>
                                    ) : (
                                        <Anchor
                                            component="button"
                                            type="button"
                                            fz="xs"
                                            onClick={handleResend}
                                        >
                                            Resend code
                                        </Anchor>
                                    )}
                                </Text>
                            </Stack>

                            <PasswordInput
                                label="New password"
                                placeholder="New password"
                                description={PASSWORD_REQUIREMENTS}
                                value={newPassword}
                                onChange={(e) => setNewPassword(e.currentTarget.value)}
                                size="md"
                                required
                                withAsterisk={false}
                            />
                            <PasswordStrengthMeter password={newPassword} />
                            <PasswordInput
                                label="Confirm new password"
                                placeholder="Confirm new password"
                                value={confirmPassword}
                                onChange={(e) => setConfirmPassword(e.currentTarget.value)}
                                error={passwordsMismatch ? "Passwords do not match" : undefined}
                                size="md"
                                required
                                withAsterisk={false}
                            />

                            <Button
                                type="submit"
                                fullWidth
                                size="md"
                                color="brand.6"
                                loading={isSubmitting}
                                disabled={verifyDisabled}
                            >
                                Reset password
                            </Button>
                        </>
                    )}
                </Stack>
            </Box>
        </AuthLayout>
    );
}
