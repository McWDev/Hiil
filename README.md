# Hiil Aid Management System (HAMS)

Multi-branch education management platform — Next.js, Node.js, Neon PostgreSQL.

Project specification lives in [`docs/`](docs/README.md).

## Development

```bash
npm install
cp .env.example .env.local   # fill in values
npm run dev                  # http://localhost:3000
```

## Roles and permissions

Roles and permissions are defined in `src/modules/identity/rbac/catalog.ts` and
copied into the database with:

```bash
npm run db:seed                                    # sync roles/permissions (safe to re-run)
npm run db:seed -- --grant <username> SUPER_ADMIN  # bootstrap the first administrator
```

Institution roles (Super Admin, Main Center Admin, Auditor) apply to every
branch and only work on Main Center accounts. Branch roles apply only to the
branches assigned to the user. An account with no role can sign in and change
its password, nothing else.

## Users

Administrators manage accounts under **Settings → Users** (`/settings/users`):

- **Invite**: creates the account as *Invited* and shows a one-time link
  (valid 72 hours) to send to the person, who opens it and sets a password.
  Set `APP_URL` so links point at the right address.
- **Roles and branches**: each role lists which roles its holders may assign
  (`delegates` in the catalogue): Super Admin → Main Center Admin → Branch
  Admin → branch staff. Branch Admins work only inside their own branches.
- **Suspend / deactivate / reactivate**: suspending signs the person out
  everywhere immediately. Every change is audited with before/after values.
- **Password reset link**: a 24-hour one-time link for people who forgot their password.

**Settings → Roles** (`/settings/roles`) shows what each role can do, who it can
appoint and how many people hold it, plus a permission comparison table. It
warns Super Admins if the database no longer matches the catalogue.

## Branches

**Branches** (`/branches`):

- **Only Main Center admins** (Super Admin, Main Center Admin) create branches. A new
  branch is **Active** at once; there is no approval step. Branch Admins can't create branches.
- A branch left over from the old approval flow (Pending or Approved) still shows
  Approve/Reject or Activate on its page, so it can be finished.
- Main Center suspends, reactivates and archives branches. A reason is required
  to suspend or archive, and every step is kept in the branch history.
- Branch roles only work in **Active** and **Suspended** branches. Pending,
  approved, rejected and archived branches grant nothing.
- Codes are never reused, and a branch can only be archived once its users,
  active enrollments and staff have been moved out.
- **Delete** (Main Center admins, with a reason) removes a branch that is no
  longer needed, but only if it was **never used**: no students, classes,
  enrollments, staff, assigned users, transfers, change requests, charges or
  payments. A used branch can't be deleted, because its records must keep their
  branch; archive it instead. The deletion stays in the audit trail with the
  branch's code and name.

### Change requests (BR-07)

A branch’s name and contact details are controlled by Main Center, which edits
them directly. A Branch Admin of an active or suspended branch uses **Request a change**
on the branch page instead and must give a reason.

- One open request per branch; the requester can cancel it.
- Main Center sees it under **Waiting for you** and as *Change requested* in the
  branch list. Approving applies the change; rejecting needs a reason.
- Approval is refused if those details were edited after the request was made,
  so nobody overwrites a change they never saw. Archiving a branch closes its open request.
- Every step is in the branch history.

### Central dashboard

The dashboard shows every figure for the whole institution or only the viewer’s
branches, depending on their role:

- **Branch filter** (`?branch=`): narrows every figure to one operating branch.
  It is offered to people who can see more than one branch, and the server
  ignores a branch outside the viewer’s scope.
- **Branches at a glance**: one row per active or suspended branch, showing active students,
  staff, fees collected this month, outstanding fees and users. A column only
  appears if the viewer’s role allows that figure.
- **Waiting for you**: branch requests to approve or activate (Main Center approvers only).

## Students

**Students** (`/students`):

- **Register** (Branch Admin, Academic Manager) only in an **active** branch.
  - **Student ID** is typed in by staff. The form suggests the next one (this year's
    highest `YYYY-NNNNN` plus one, such as `2026-00001`), which can be kept or replaced.
    It must be unique across the institution, ignoring upper/lower case, and may use
    letters, digits, `-` and `/`. It can be corrected later on the student's profile.
  - **Required:** Student ID, full name (one field, at least two names), date of birth, gender,
    and the guardian's name and phone.
  - **Age** is calculated from the date of birth, both on the form and on the student page.
  - **Optional:** place of birth, blood type, orphan status (not an orphan, father
    deceased, mother deceased, both parents deceased, unknown), education level
    (none, kindergarten, primary, intermediate, secondary, vocational, university),
    institution (the previous school), contact details and address.
  - **Photo:** JPEG, PNG or WebP, up to 2 MB. The type is checked from the file
    itself. Photos are stored in the database and shown only to people who can see
    the student. A photo can be replaced or removed when editing.
- **Possible duplicates** (same name and date of birth anywhere in the
  institution) must be confirmed before registering. A branch is told that a
  match exists, but not who it is in another branch.
- **Owning branch** is fixed at registration. Only an approved transfer moves a student.
- **Search** by name, student number, guardian or phone. Branch staff see their
  own branches’ students; Main Center searches the whole institution and can filter by branch.
- **Status**: active, inactive, graduated (final) or withdrawn, always with a reason.
  Students in a suspended branch are read-only.
- The audit trail records which fields changed, never the personal values.

### Transfers (ST-07, ST-08)

- The student's branch (Branch Admin or Academic Manager) **requests** a transfer
  from the student page: pick an active destination branch and give a reason.
  - Only active students in an active branch can be transferred.
  - A student can have only one transfer waiting at a time.
- **Main Center decides.** The request appears in the dashboard's "Waiting for you"
  list and on the student page.
  - **Approve**: the student moves at once and keeps the same record, number and
    history. Their current class ends (marked *transferred*). They can be placed in
    a class of the new branch in the same step.
  - **Reject**: a reason is required, and the student stays where they are.
  - A decision is final; it can't be changed afterwards.
- The asking branch (or Main Center) can **withdraw** a request before it is decided.
  A request is also withdrawn automatically when:
  - the student stops being active, or
  - the destination branch is archived.
- **Transfers** (`/students/transfers`) lists the requests a user can see: Main Center
  sees all of them, and a branch sees those leaving or arriving at it. After a move,
  the old branch keeps the transfer record but can no longer open the student.

## Academics

**Academics** (`/academics`) has three tabs:

- **Calendar**: Main Center adds academic years and their terms.
  - A year is *Planned*, then *Current*, then *Closed*. Only one year is current, years
    never overlap, and a closed year is read-only.
  - Terms must fall inside their year, must not overlap, and can be removed only
    while nobody is enrolled in them.
- **Courses**: Main Center adds every teaching course (code such as `MATH` or
  `ENG-101`, name and an optional description). Courses are shared by every branch.
  - A course can be marked *not offered*: it can't be added to more classes, but the
    classes that already have it keep it.
  - A course that no class uses can be removed; otherwise mark it not offered.
- **Classes**: a branch's Academic Manager (or Main Center) adds classes to an
  active branch for an open year, with an optional capacity.
  - On a class's page, the Academic Manager ticks the **courses taught** in that class.
  - Capacity can't drop below the number of students enrolled.
  - A class with enrollments can't be removed.
  - Branch Admins and teachers can view classes.

### Enrollments

- Click a class to open its page (`/academics/classes/[id]`). It shows the roster,
  how many places are taken, and a form to **enroll several students at once**:
  tick the boxes, pick the term, and optionally give a start date.
  - Only **active** students of the class's branch who aren't in a class yet are listed.
  - The term must belong to the class's year, and the start date must fall inside the term.
  - Capacity is checked for the whole group. If there aren't enough places, nobody is enrolled.
- A student's page has a **Class** section. From there you can:
  - Enroll the student in a class and term.
  - **Move** them to another class of the same year: the old enrollment is completed
    on the day of the move and a new one starts that day.
  - **Complete** the enrollment, or **cancel** it if it was a mistake (a reason is required).
  - See the full enrollment history.
- A student has one current class at a time.
- When a student stops being active (inactive, withdrawn or graduated), their current
  enrollment ends automatically. If it hadn't started yet, it is cancelled instead.
- Only the branch's Academic Manager or Main Center can make changes, and only in an
  active branch for a year that isn't closed. Every change is recorded in the student's history.

## Attendance

- **Daily registers** (`/attendance`): pick a day (and a branch, for Main Center).
  Every class whose year has a term on that day is listed with its register status
  (*Not taken*, *Draft* or *Submitted*) and the counts.
- Open a class to take its register. The list is the students placed in the class on
  that day. Mark each one **Present, Absent, Late or Excused**, with an optional note.
  - **Save draft** keeps the marks so you can finish later.
  - **Submit register** needs a mark for every student. After that the register is locked.
  - **Correct this register** (Academic Manager, Main Center) changes a submitted
    register. A reason is required, and the log records who changed what.
- A register can't be taken for a future day, for a day outside every term, or for a
  class of a closed year. "Today" uses the institution's time zone
  (`INSTITUTION_TIMEZONE`, default `Africa/Mogadishu`).
- Teachers and Academic Managers take registers for their own branch. Branch Admins
  and Auditors can view them and the reports.
- **Reports** (`/attendance/reports`): pick a date range, a branch and a class. You see
  totals, a table by class, and a table by student with the most absences first.
  - Only submitted registers count.
  - Rate = (present + late) ÷ (present + late + absent); excused days are left out.
- A student's page shows their attendance for each academic year and their recent
  days not present.

## Examinations

- **Exams** (`/exams`): the branch's Exam Officer (or Main Center) creates an exam,
  e.g. *Midterm*, for a term. It can have optional dates and a **weight**: its share of
  the term result.
- **Papers**: one per class and course. Pick a class, tick its courses (set on the
  class page under Academics), and give the maximum marks and an optional sitting date.
- **Workflow**: *Setting up* → **Open marking** → *Marking* → **Publish results** → *Published*.
  - **Marks**: teachers and the Exam Officer type marks for each student, or tick
    *Absent*. Marks above the maximum are refused. **Save draft** keeps the work;
    **Submit marks** needs every student and locks the paper.
  - **Review**: the Exam Officer can **return** a submitted paper to draft, with a reason.
  - **Publish**: needs every paper submitted. Published results are read-only, and the
    grading scale used is saved with the exam.
  - **Corrections**: **Reopen results** (reason required) puts the exam back into marking.
    Changes to existing marks are recorded in the log (student, old and new mark).
- Before publication, only people who run exams see marks and the *provisional*
  results. Branch Admins and Academic Managers see results once published.
- **Result sheet** (per class, printable): marks per course, total, average, grade and
  rank. Absent counts as 0, and equal averages share a rank.
- **Grading scale** (`/exams/grading`): Main Center sets the grades. Each grade starts
  at a percentage and one must start at 0%. The default is A 90, B 80, C 70, D 60,
  E 50 and F below 50.
- A student's page shows their **published results** by term. The term result is
  weighted by each exam's weight.

## Finance

- **Fee categories** (`/finance/categories`): Main Center keeps one list for every branch,
  e.g. Tuition, Registration, Exam fee. A category no longer used can be switched off.
- **Fee plans** (`/finance/plans`): the branch's Finance Manager (or Main Center) makes a
  plan for a term: its fees, amounts and due dates. **Charge students** gives every active
  student placed in the ticked classes one charge per fee. Running it again only charges
  students who joined later. Fees that have been charged can't be edited or removed.
- **Student statement** (`/finance/students/…`, also linked from the student's page):
  charges, payments and the balance.
  - **One-off charge**: a single charge outside a plan, e.g. a lost book.
  - **Discount**: lowers a charge (reason required). It can't take a charge below what was paid.
  - **Waiver**: a request to write off part of a charge. **Someone other than the person who
    asked** must approve it (Branch Admin or Main Center, under `/finance/waivers`).
  - **Cancel**: only for a charge with no payments, with a reason. It stays on record.
- **Payments**: Cashiers and Finance Managers take a payment on the statement. Choose the
  method (a reference is needed for anything but cash) and the date (not in the future).
  The amount goes to the oldest due charges first, or can be split by hand. You can't take
  more than is owed, and submitting twice records the payment once.
- **Receipts**: numbered per branch and year, e.g. `HA02-2026-000017`, and printable.
- **Reversal / refund**: Finance Managers (not Cashiers) can mark a payment *reversed*
  (recorded by mistake) or *refunded* (money given back), with a reason. The payment stays
  on record, its receipt shows VOID, and the charges it paid are due again.
- **Payments list** (`/finance/payments`): payments by date range and branch, with the total.
- Every change is recorded in the audit log, and the dashboard's outstanding total counts
  discounts, waivers and payments.

## Checks and tests

```bash
npm run lint        # ESLint
npm run typecheck   # route types + TypeScript
npm test            # fast unit tests (no database)
npm run test:db     # integration tests against DATABASE_URL in .env.local
npm run test:all    # both
```

The database tests create uniquely named rows (`zz_t_…`, `ZZT…`) and delete
them afterwards. Point `DATABASE_URL` at a Neon development branch, never at
production.

## Security baseline

- Argon2id password hashing; database sessions storing only a SHA-256 token hash
- Account lockout (5 failures → 15 min), per-IP sign-in limit, audit log of every attempt
- Change password at `/account/password`: re-checks the current password, signs out every other device
- Security headers and a Content Security Policy on every route (`src/shared/http/security-headers.ts`)

On Windows PowerShell, use `npm.cmd` if `npm` is blocked by the execution policy.
