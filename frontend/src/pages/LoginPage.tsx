import { Suspense, lazy, useRef, useState, type FormEvent } from "react";
import { Link, Navigate, useLocation } from "react-router";
import {
    Alert,
    Anchor,
    Button,
    Center,
    Group,
    Loader,
    PasswordInput,
    Stack,
    Text,
    TextInput,
} from "@mantine/core";
import { IconAlertCircle } from "@tabler/icons-react";
import { AuthLayout } from "../components/AuthLayout.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import { ApiError } from "../api/client.ts";
import { homePath, type SignInState } from "../utils/homePath.ts";

// Test sign-ins for local work; a deployed build does not include them.
const DevTestAccounts = import.meta.env.DEV
    ? lazy(() => import("../components/DevTestAccounts.tsx"))
    : null;

/** What went wrong, and what to do about it. */
function signInError(error: unknown): string {
    if (!(error instanceof ApiError)) {
        return "We couldn't reach the server. Check your connection and try again.";
    }
    switch (error.status) {
        case 401:
            return "That email and password don't match. Check them, or reset your password.";
        case 403:
            return "This account is inactive. Contact your administrator.";
        default:
            return error.message;
    }
}

export function LoginPage() {
    const { user, isLoading, login } = useAuth();
    const location = useLocation();
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [showTestAccounts, setShowTestAccounts] = useState(false);
    const passwordRef = useRef<HTMLInputElement>(null);

    async function handleSubmit(e: FormEvent) {
        e.preventDefault();
        setError(null);
        setIsSubmitting(true);
        try {
            // Signed in, this page sends the user on (see below).
            await login({ email: email.trim(), password });
        } catch (err) {
            setError(signInError(err));
            // Ready for another try: typing replaces the password.
            passwordRef.current?.select();
        } finally {
            setIsSubmitting(false);
        }
    }

    if (isLoading) {
        return (
            <Center h="100vh">
                <Loader />
            </Center>
        );
    }

    if (user) {
        const { from, userId } = (location.state as SignInState | null) ?? {};
        const ownPage = !userId || userId === user.id;
        return <Navigate to={from && ownPage ? from : homePath(user.role)} replace />;
    }

    return (
        <AuthLayout
            onLogoDoubleClick={DevTestAccounts ? () => setShowTestAccounts(true) : undefined}
        >
            <form onSubmit={(event) => void handleSubmit(event)}>
                <Stack gap={24}>
                    <Stack gap={6}>
                        <Text component="h1" fz="xxl" fw={600} lh={1.2} m={0}>
                            Welcome back
                        </Text>
                        <Text fz="xs" c="gray.7" lh={1.45}>
                            Sign in with your GUC email and password.
                        </Text>
                    </Stack>

                    {error && (
                        <Alert color="red" icon={<IconAlertCircle size={18} />} role="alert">
                            {error}
                        </Alert>
                    )}

                    <Stack gap={16}>
                        <TextInput
                            label="GUC email"
                            type="email"
                            name="email"
                            autoComplete="username"
                            autoFocus
                            placeholder="you@student.guc.edu.eg"
                            value={email}
                            onChange={(e) => setEmail(e.currentTarget.value)}
                            size="md"
                            required
                            withAsterisk={false}
                        />
                        <Stack gap={8}>
                            <PasswordInput
                                ref={passwordRef}
                                label="Password"
                                placeholder="Your password"
                                name="password"
                                autoComplete="current-password"
                                value={password}
                                onChange={(e) => setPassword(e.currentTarget.value)}
                                size="md"
                                withAsterisk={false}
                                required
                            />
                            <Group justify="flex-end">
                                <Anchor
                                    component={Link}
                                    to="/forgot-password"
                                    state={{ email: email.trim() }}
                                    fz="sm"
                                    fw={500}
                                    c="brand.7"
                                >
                                    Forgot password?
                                </Anchor>
                            </Group>
                        </Stack>
                    </Stack>

                    <Button
                        type="submit"
                        size="md"
                        fullWidth
                        color="brand.6"
                        loading={isSubmitting}
                    >
                        Sign in
                    </Button>

                    <Text fz="xs" c="gray.7" ta="center">
                        Can&rsquo;t sign in? Contact your administrator.
                    </Text>
                </Stack>
            </form>

            {DevTestAccounts && showTestAccounts && (
                <Suspense>
                    <DevTestAccounts
                        opened
                        onClose={() => setShowTestAccounts(false)}
                        onPick={(account) => {
                            setEmail(account.email);
                            setPassword(account.password);
                            setError(null);
                            setShowTestAccounts(false);
                        }}
                    />
                </Suspense>
            )}
        </AuthLayout>
    );
}
