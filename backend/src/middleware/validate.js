/**
 * validate({ body, params, query }) - middleware factory that parses the given
 * request parts against zod schemas, replacing them with the parsed (and
 * coerced/defaulted) values. Responds 400 with formatted zod issues on failure.
 */
export function validate(schemas) {
    return (req, res, next) => {
        for (const part of ["body", "params", "query"]) {
            const schema = schemas[part];
            if (!schema) continue;

            const result = schema.safeParse(req[part]);
            if (!result.success) {
                return res.status(400).json({
                    error: "Validation failed",
                    issues: result.error.issues.map((issue) => ({
                        path: issue.path.join("."),
                        message: issue.message,
                    })),
                });
            }

            if (part === "query") {
                // Express 5 exposes req.query as a getter-only accessor, so it can't
                // be reassigned directly like req.body/req.params.
                Object.defineProperty(req, "query", {
                    value: result.data,
                    writable: true,
                    configurable: true,
                });
            } else {
                req[part] = result.data;
            }
        }

        next();
    };
}
