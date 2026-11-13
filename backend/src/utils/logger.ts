import morgan from "morgan";

// The OAuth callback's query string holds a one-time authorization code and state.
morgan.token("url", (req) => {
    const url = (req as { originalUrl?: string }).originalUrl ?? req.url ?? "";
    return url.includes("/api/calendar/") || url.includes("/api/payments/paymob/") ? url.split("?")[0] : url;
});

export const requestLogger = morgan("dev");
