import type { Request, Response, NextFunction } from "express";
import type { ZodType } from "zod";

type ValidatedPart = "body" | "params" | "query";

/** Reads a path parameter that a params schema has already validated as a string. */
export function pathParam(params: Request["params"], name: string): string {
    const value = params[name];
    if (Array.isArray(value)) return value[0] ?? "";
    return value ?? "";
}

interface ValidationSchemas {
    body?: ZodType;
    params?: ZodType;
    query?: ZodType;
}

/**
 * validate({ body, params, query }) - middleware factory that parses the given
 * request parts against zod schemas, replacing them with the parsed (and
 * coerced/defaulted) values. Responds 400 with formatted zod issues on failure.
 */
export function validate(schemas: ValidationSchemas) {
    return (req: Request, res: Response, next: NextFunction) => {
        const parts: ValidatedPart[] = ["body", "params", "query"];

        for (const part of parts) {
            const schema = schemas[part];
            if (!schema) continue;

            const result = schema.safeParse(req[part]);
            if (!result.success) {
                res.status(400).json({
                    error: "Validation failed",
                    issues: result.error.issues.map((issue) => ({
                        path: issue.path.join("."),
                        message: issue.message,
                    })),
                });
                return;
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
