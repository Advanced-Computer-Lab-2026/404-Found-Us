# Merge and bachelor-topic verification

Branch: `feature/bachelor-project`.

- Original branch: `8f0da4c`; backup: `backup/bachelor-project-before-main-20261115`.
- Incoming main: `4a72a6a`; local merge commit: `f376971`.
- Preserve requirements 59–60, 65–69, 83–88, 90–94, 96–102, and 116.
- Keep automatic course saving; adopt main's published-offerings-only mandatory list.
- Use main's Slots calendar and Review page with the existing bachelor eligibility,
  approved extra-hours settlement, and final-processing checks.
- Integrate class-seat reservation counts, including normal bachelor activation;
  full capacity rolls back payment and schedule changes.
- Keep bachelor project registrations separate from weekly taught sessions.

The subsequent feature adds topic records under a Bachelor Project course, with
a supervising advisor and a capacity. Assignment is transactional and separate
from the student's academic advisor. Existing schedules can still omit topics.

## Checks

- Backend TypeScript: passed.
- Frontend TypeScript / production build: passed (existing bundle-size warning).
- Lint of the new topic module, API, component, and page: passed.
- 33 backend test files / 366 tests: passed, including 8 topic tests.
- Two incoming suites were also attempted and fail in setup:
  - `offeringDuplicate.route.test.ts`: `admin@test.com` does not satisfy the
    existing staff-email domain rule.
  - `swap.route.test.ts`: fixture inserts duplicate offerings under the unique
    `(term, course)` index.
  Their fixture problems are outside the resolved functionality changes.

Commands (from repository root):

```powershell
npx tsc -p backend/tsconfig.json --noEmit
npm run build -w frontend
npm run test -w backend -- --maxWorkers=2 --exclude=src/modules/swaps/swap.route.test.ts --exclude=src/modules/offerings/offeringDuplicate.route.test.ts
```

The three PNG previews render the actual frontend components using isolated
sample data. They do not show or modify database records.
