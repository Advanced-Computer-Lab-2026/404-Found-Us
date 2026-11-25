import {
    Suspense,
    lazy,
    useEffect,
    useRef,
    useState,
    type CSSProperties,
    type FormEvent,
    type PointerEvent,
} from "react";
import { Link, Navigate, useLocation } from "react-router";
import {
    ActionIcon,
    Alert,
    Anchor,
    Box,
    Button,
    Center,
    Group,
    Loader,
    PasswordInput,
    Stack,
    Text,
    TextInput,
} from "@mantine/core";
import { useReducedMotion } from "@mantine/hooks";
import {
    IconAlertCircle,
    IconArrowRight,
    IconChevronLeft,
    IconChevronRight,
    IconLock,
    IconMail,
    IconSchool,
} from "@tabler/icons-react";
import { useAuth } from "../context/AuthContext.tsx";
import { ApiError } from "../api/client.ts";
import { homePath, type SignInState } from "../utils/homePath.ts";
import { startVisits } from "../utils/pageHistory.ts";
import motivation from "../assets/motivation-messages.json";
import gucBus from "../assets/guc-bus.png";
import "./LoginPage.css";

// Test sign-ins for local work; a deployed build does not include them.
const DevTestAccounts = import.meta.env.DEV
    ? lazy(() => import("../components/DevTestAccounts.tsx"))
    : null;

/** One board in the slideshow: the projected slide on the screen, the lecture in chalk. */
type BoardSlide = {
    screenTitle: string;
    screenText: string;
    chalkTitle: string;
    chalkLines: string[];
};

/** What the system does, one area per board, for every role. */
const featureBoards: BoardSlide[] = [
    {
        screenTitle: "Build a semester that works",
        screenText:
            "Pick your offerings, catch clashes before they happen, and see every lecture, tutorial and lab in one week.",
        chalkTitle: "Today’s lecture: your schedule",
        chalkLines: [
            "Clash-free semester schedules",
            "Swap slots with classmates",
            "Request slot changes",
            "Add your classes to your calendar",
        ],
    },
    {
        screenTitle: "See your degree take shape",
        screenText:
            "Your transcript, academic history and graduation plan, always up to date and in one place.",
        chalkTitle: "Today’s lecture: your degree",
        chalkLines: [
            "Transcript and academic history",
            "Graduation plan, sent for review",
            "Exit-exam and course-removal requests",
            "Bachelor topics",
        ],
    },
    {
        screenTitle: "Guidance when it matters",
        screenText:
            "Students and advisors share plans, requests and sessions, so decisions are made together.",
        chalkTitle: "Today’s lecture: advising",
        chalkLines: [
            "Your assigned advisor",
            "Advising sessions and history",
            "Extra-hours requests",
            "A notification when anything changes",
        ],
    },
    {
        screenTitle: "Run the term from one place",
        screenText:
            "Coordinators and admins set up offerings, terms and approvals without paper forms.",
        chalkTitle: "Today’s lecture: running the term",
        chalkLines: [
            "Course offerings, rooms and slots",
            "Terms and the course catalogue",
            "Slot-change and extra-hours review",
            "Users and financial records",
        ],
    },
];

type Note = {
    id: string;
    title: string;
    text: string;
    types?: string[];
    gpaBands?: string[];
    stages?: string[];
};

/**
 * Today's note: one of the general messages (no name placeholder, no student
 * targeting, so it suits every role), the same one all day.
 */
function noteOfTheDay(): Note | undefined {
    const general = (motivation.messages as Note[]).filter(
        (note) => !note.text.includes("{") && !note.types && !note.gpaBands && !note.stages,
    );
    const start = new Date(new Date().getFullYear(), 0, 0).getTime();
    const day = Math.floor((Date.now() - start) / 86_400_000);
    return general[day % general.length];
}

/** The feature boards, then a last board carrying today's note. */
function buildBoards(): BoardSlide[] {
    const note = noteOfTheDay();
    if (!note) return featureBoards;
    return [
        ...featureBoards,
        {
            screenTitle: "A note before class",
            screenText: "Something to take into your day, whatever your role.",
            chalkTitle: note.title,
            chalkLines: [note.text],
        },
    ];
}

const SLIDE_MS = 8000;
const SWIPE_PX = 40;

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

/** A delay for the nth chalk line, so the lines are written one after another. */
const lineDelay = (index: number) => ({ "--i": index }) as CSSProperties;

export function LoginPage() {
    const { user, isLoading, login } = useAuth();
    const location = useLocation();
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [showTestAccounts, setShowTestAccounts] = useState(false);
    const reducedMotion = useReducedMotion();
    const [busPauseOverride, setBusPauseOverride] = useState<boolean | null>(null);
    const busPaused = busPauseOverride ?? reducedMotion;
    const passwordRef = useRef<HTMLInputElement>(null);

    const [boards] = useState(buildBoards);
    const [active, setActive] = useState(0);
    // Hovering or focusing the board holds the slideshow; reduced motion never advances it.
    const [held, setHeld] = useState(false);
    // Once someone picks a board themselves (arrow, dot or swipe), it stays put.
    const [picked, setPicked] = useState(false);
    const swipeStart = useRef<number | null>(null);
    const autoplay = !held && !picked && !reducedMotion;

    useEffect(startVisits, []);
    useEffect(() => {
        if (!autoplay) return;
        const timer = window.setTimeout(
            () => setActive((current) => (current + 1) % boards.length),
            SLIDE_MS,
        );
        return () => window.clearTimeout(timer);
    }, [autoplay, active, boards.length]);

    const move = (direction: number) => {
        setPicked(true);
        setActive((current) => (current + direction + boards.length) % boards.length);
    };
    const pick = (index: number) => {
        setPicked(true);
        setActive(index);
    };

    const onPointerDown = (event: PointerEvent) => {
        swipeStart.current = event.clientX;
    };
    const onPointerUp = (event: PointerEvent) => {
        if (swipeStart.current === null) return;
        const distance = event.clientX - swipeStart.current;
        swipeStart.current = null;
        if (Math.abs(distance) >= SWIPE_PX) move(distance < 0 ? 1 : -1);
    };

    async function handleSubmit(e: FormEvent) {
        e.preventDefault();
        setError(null);
        setIsSubmitting(true);
        try {
            await login({ email: email.trim(), password });
        } catch (err) {
            setError(signInError(err));
            passwordRef.current?.select();
        } finally {
            setIsSubmitting(false);
        }
    }

    if (isLoading)
        return (
            <Center h="100vh">
                <Loader />
            </Center>
        );

    if (user) {
        const { from, userId } = (location.state as SignInState | null) ?? {};
        return (
            <Navigate
                to={from && (!userId || userId === user.id) ? from : homePath(user.role)}
                replace
            />
        );
    }

    const board = boards[active] ?? featureBoards[0]!;
    const isNote = active === featureBoards.length;

    return (
        <Box component="main" className="login-page">
            {/* Chalk grain: thins the chalk strokes with noise, like chalk on a slate. */}
            <svg className="chalk-defs" aria-hidden="true" focusable="false">
                <filter id="chalk-grain">
                    <feTurbulence
                        type="fractalNoise"
                        baseFrequency="1.1"
                        numOctaves="2"
                        seed="7"
                        result="noise"
                    />
                    <feColorMatrix
                        in="noise"
                        type="matrix"
                        values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 -1.1 1.32"
                        result="grain"
                    />
                    <feComposite in="SourceGraphic" in2="grain" operator="in" />
                </filter>
            </svg>

            <div className="login-frame">
                {/* The bus laps the whole card, in the lane around it. */}
                <button
                    className="login-bus"
                    type="button"
                    aria-label={busPaused ? "Resume bus" : "Pause bus"}
                    title={busPaused ? "Resume bus" : "Pause bus"}
                    style={{ animationPlayState: busPaused ? "paused" : "running" }}
                    onClick={() => setBusPauseOverride(!busPaused)}
                >
                    <img src={gucBus} alt="" draggable={false} />
                </button>

                <div className="login-shell">
                    <section
                        className="login-showcase"
                        aria-roledescription="carousel"
                        aria-label="What GUC Schedule does"
                        onMouseEnter={() => setHeld(true)}
                        onMouseLeave={() => setHeld(false)}
                        onFocus={() => setHeld(true)}
                        onBlur={(event) => {
                            if (!event.currentTarget.contains(event.relatedTarget)) setHeld(false);
                        }}
                    >
                        <div
                            className="board"
                            onPointerDown={onPointerDown}
                            onPointerUp={onPointerUp}
                            onPointerCancel={() => (swipeStart.current = null)}
                        >
                            {/* The name plate over the screen corner. Outside the keyed slide so it never
                                remounts mid double-click, and not a link, so a double-click
                                opens the dev test accounts. */}
                            <span
                                className="board-badge"
                                onDoubleClick={() => DevTestAccounts && setShowTestAccounts(true)}
                            >
                                <IconSchool size={13} stroke={2} aria-hidden />
                                GUC Schedule
                            </span>

                            {/* Keyed by slide, so each board unrolls and is written afresh. */}
                            <div
                                className="board-slide"
                                key={active}
                                role="group"
                                aria-roledescription="slide"
                                aria-label={`${active + 1} of ${boards.length}`}
                                aria-live={autoplay ? "off" : "polite"}
                            >
                                <div className="board-screen">
                                    <div className="screen-roll">
                                        <div className="screen-sheet">
                                            <span className="screen-count" aria-hidden="true">
                                                {active + 1} / {boards.length}
                                            </span>
                                            {/* Not a heading: "Welcome back" is the page's first heading. */}
                                            <p className="screen-title">{board.screenTitle}</p>
                                            <p className="screen-text">{board.screenText}</p>
                                        </div>
                                        <div className="screen-bar" aria-hidden="true" />
                                    </div>
                                </div>

                                {/* The aluminium ledge that joins the screen to the slate. */}

                                <div className="board-rail" aria-hidden="true" />

                                <div className={`board-chalk${isNote ? " is-note" : ""}`}>
                                    <p className="chalk-line chalk-title" style={lineDelay(0)}>
                                        {board.chalkTitle}
                                    </p>
                                    <svg
                                        className="chalk-underline chalk-line"
                                        style={lineDelay(1)}
                                        viewBox="0 0 300 10"
                                        preserveAspectRatio="none"
                                        aria-hidden="true"
                                    >
                                        <path d="M2 6 C 60 2, 120 9, 180 5 S 270 3, 298 6" />
                                    </svg>
                                    {isNote ? (
                                        <p className="chalk-line chalk-note" style={lineDelay(2)}>
                                            {board.chalkLines[0]}
                                        </p>
                                    ) : (
                                        <ul className="chalk-list">
                                            {board.chalkLines.map((line, index) => (
                                                <li
                                                    key={line}
                                                    className="chalk-line"
                                                    style={lineDelay(index + 2)}
                                                >
                                                    {line}
                                                </li>
                                            ))}
                                        </ul>
                                    )}
                                </div>
                            </div>
                        </div>

                        <div className="board-controls">
                            <ActionIcon
                                variant="subtle"
                                color="gray"
                                size={34}
                                radius="xl"
                                onClick={() => move(-1)}
                                aria-label="Previous board"
                            >
                                <IconChevronLeft size={19} />
                            </ActionIcon>
                            <div className="board-dots">
                                {boards.map((slide, index) => (
                                    <button
                                        key={slide.screenTitle}
                                        type="button"
                                        className={index === active ? "is-active" : ""}
                                        aria-current={index === active ? "true" : undefined}
                                        aria-label={`Board ${index + 1}: ${slide.screenTitle}`}
                                        onClick={() => pick(index)}
                                    />
                                ))}
                            </div>
                            <ActionIcon
                                variant="subtle"
                                color="gray"
                                size={34}
                                radius="xl"
                                onClick={() => move(1)}
                                aria-label="Next board"
                            >
                                <IconChevronRight size={19} />
                            </ActionIcon>
                        </div>
                    </section>

                    <section className="login-panel" aria-labelledby="login-heading">
                        {/* Development builds only: invisible until hovered or tabbed to. */}
                        {DevTestAccounts && (
                            <ActionIcon
                                type="button"
                                size={32}
                                radius="xl"
                                variant="subtle"
                                color="gray"
                                className="login-test-accounts"
                                aria-label="Show test accounts"
                                aria-haspopup="dialog"
                                title="Show test accounts"
                                onClick={() => setShowTestAccounts(true)}
                            >
                                <IconLock size={16} />
                            </ActionIcon>
                        )}
                        <Box
                            component="form"
                            className="login-form"
                            onSubmit={(event) => void handleSubmit(event)}
                        >
                            <Stack gap={28}>
                                <h1 id="login-heading" className="login-title">
                                    Welcome back
                                </h1>

                                {error && (
                                    <Alert
                                        color="red"
                                        icon={<IconAlertCircle size={18} />}
                                        role="alert"
                                    >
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
                                        leftSection={<IconMail size={18} />}
                                        size="md"
                                        required
                                        withAsterisk={false}
                                    />
                                    <PasswordInput
                                        ref={passwordRef}
                                        label="Password"
                                        placeholder="Your password"
                                        name="password"
                                        autoComplete="current-password"
                                        value={password}
                                        onChange={(e) => setPassword(e.currentTarget.value)}
                                        leftSection={<IconLock size={18} />}
                                        size="md"
                                        withAsterisk={false}
                                        required
                                    />
                                    <Group justify="flex-end" mt={-4}>
                                        <Anchor
                                            component={Link}
                                            to="/forgot-password"
                                            state={{ email: email.trim() }}
                                            className="login-forgot"
                                        >
                                            Forgot password?
                                        </Anchor>
                                    </Group>
                                </Stack>

                                <Button
                                    type="submit"
                                    fullWidth
                                    h={46}
                                    color="brand.8"
                                    loading={isSubmitting}
                                    rightSection={<IconArrowRight size={18} />}
                                >
                                    Sign in
                                </Button>
                            </Stack>
                        </Box>
                        <Text className="login-copyright">
                            © {new Date().getFullYear()} German University in Cairo
                        </Text>
                    </section>
                </div>
            </div>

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
        </Box>
    );
}
