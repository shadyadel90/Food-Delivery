# Sprints and timeline

**No sprint calendar is recorded for the whole project.** The one sprint plan in the repository covers a single feature, the dashboard and its reports: [dashboard-reports/sprints.md](../dashboard-reports/sprints.md). It lists four sprints and gives no dates for them.

This page is a timeline from git instead. The periods are groups of commit dates, chosen for reading. They are not sprints the team planned.

How to read it:

- Dates are the author dates in git. They show when a commit was written, not how long the work took.
- Names are written as git records them. Both "Abdullah" and "Abdullah Ashraf" appear.
- Merge commits are left out.
- Some changes were committed twice on different branches with the same content: `0f2a82c` and `093d186`, `dcfaea1` and `1174a59`, `cc00dc6` and `e588040`, `88f545d` and `c1ab20b`.
- Why the gaps between periods exist is not recorded.

## The team's work

Shady Adel's commits are listed separately in the [next section](#shady-adels-work).

### 2026-08-20 to 2026-09-03: base project and cart

- **Abdullah / Abdullah Ashraf**: base project (`84b553b`), first database schema (`45e02c0`), cart module and API docs (`f4ee810`), edit a cart item (`f9519ca`), zod validation (`0e18d20`) and zod-based API docs (`eed4d99`).
- **zieadkh**: add an item and clear the cart (`c89f1b4`).

### 2026-09-11 to 2026-09-27: orders

- **Abdullah**: order schema (`76c0b08`), place an order (`91ecf52`), order details (`3afc550`), enforced code layers (`1c89f24`), checkout split into a chain of checks (`d05df77`), customer order history (`6a405e0`), preferred payment method (`f75e006`).
- **zieadkh**: logging with winston (`5d4fd4d`).

### 2026-10-02 to 2026-10-28: CI and accounts

- **Abdullah**: CI with GitHub Actions (`1f7f2ae`), image push to Docker Hub (`deb3adb`), one workflow for both (`ea8893d`), user management refactor (`3de92d8`), customer authentication (`30e1466`).
- **zieadkh**: tests for restaurant management (`e7b927b`).

### 2026-11-06 to 2026-11-18: restaurants, menus, browsing

- **zieadkh**: new restaurants start closed (`d92e0f0`), first performance scripts (`e588040`), stricter test helper types (`c1ab20b`).
- **Abdullah**: view, edit, enable and disable a restaurant (`e975108`, `38e62f2`, `7dccaa5`), several menus per restaurant (`526537a`), menu categories (`158848e` to `a7532cc`), dishes (`61d2feb` to `569ec5e`), and customer browsing: enabled menu (`44381b9`), search (`63ad072`, `a489f44`), top rated (`f2c331c`), recommended (`3588d44`). Then the first rate limits (`564b2e8`).

### 2026-11-26 to 2026-11-29: query performance

- **zieadkh**: larger test data on request (`121b759`) and indexes for the dashboard queries (`bb15653`).

### 2026-12-29: device identity and docs

- **Abdullah**: rate limits by device (`be4113a`), and API docs hidden in production (`25a3554`). The team merged this to its `main` as `881f8fb`.

## Shady Adel's work

Git records 18 commits by Shady Adel, merges left out. To list them:

```bash
git log --author="Shady Adel" --no-merges
```

Seventeen are in the team's history. The last one is only in this copy.

| Date | Commit | Work |
|---|---|---|
| 2026-08-29 | `b0ed118` | Remove an item from the cart |
| 2026-08-29 | `3be33c4` | [CONTRIBUTING.md](../../CONTRIBUTING.md) and the issue and pull request templates |
| 2026-08-29 | `9334934` | View the cart |
| 2026-09-12 | `564c6b6` | View the cart: guest token required, 404 when there is no cart |
| 2026-09-12 | `7dca120` | Checkout summary |
| 2026-09-12 | `de76f17` | Restaurant order history, in pages |
| 2026-09-26 | `0f2a82c`, `093d186` | Saved addresses (the same change, twice) |
| 2026-09-26 | `ae869f3` | Deactivate an account |
| 2026-09-27 | `6d6622f` | Tests for the summary and order history |
| 2026-10-17 | `3575a7e` | Cancel, change status, track and rate an order |
| 2026-10-18 | `327e636` | Reset a forgotten password |
| 2026-10-18 | `dc7e984` | View and update the profile |
| 2026-10-18 | `ca3020e` | Sign out |
| 2026-10-18 | `1c0264f` | Turn an account back on |
| 2026-11-01 | `51314d5` | Sign in with a one-time code |
| 2026-11-15 | `2ce0c30` | Admin sign-in, dashboards and CSV reports, with the [dashboard documents](../dashboard-reports/implementation.md) |
| 2026-12-25 | `4671135` | README redesign, this copy only |

Git names an AI tool as co-author on some of these: Cursor on `3be33c4`, `3575a7e` and `2ce0c30`, and Claude on `4671135`.

## Commits authored by "Claude"

These are in this copy only, not in the team's repository. Git names "Claude", an AI assistant, as their author. They are not counted as Shady's commits.

**2026-12-25: fixes and pictures**

- Cart totals, one order for repeated taps, cancel against confirm (`638f972`).
- A new cart works on a fresh database (`79e42c1`).
- Seed password read from the environment, README rewritten (`4248d27`).
- The seed shows why it failed (`9e90230`).
- 409 for a dish from a second restaurant, cancelled orders out of the dashboard money (`56e768c`).
- README pictures and the film (`97d78de`, `07becf7`, `08845f9`, `80e39e8`, `6caa8b8`, `9c433b1`, `983c977`).

**2026-12-29: this branch**

- Merge of the team's `main` (`7e8fc61`), then `d004a86`, `160c714`, `c35053b` and `e8f60b5`, and the documents in this folder. Each step is explained in [implementation-plan.md](implementation-plan.md).

**2026-12-29: eight fixes before the merge**

Made on `claude/optimistic-dirac-h9io3a`, which continues from `50be739`. Shady chose the eight. Three AI agents worked at the same time: one on the cart (2, 3, 5, 7), one on sign-in codes and ratings (1, 4), one on errors and packages (6, 8).

| # | Commit | Work |
|---|---|---|
| 1 | `6819ef9` | A sign-in code opens one session, and the guess limit holds |
| 2 | `8af9840` | Dishes from a disabled menu or category are refused |
| 3 | `f55dbc5` | 409 at checkout when a price changed |
| 4 | `d23b7f0` | A rating updates the restaurant's average |
| 5 | `eebb3c5` | The cart is locked while it changes |
| 6 | `0c4088d` | 400 or 413 for unreadable requests, and no body in the log |
| 7 | `fa36c2f` | At most 99 of one dish |
| 8 | `b3b9970` | Packages without known alerts |
| | `37e93ed` | Diagrams that match |

**2026-12-29: three small fixes**

Found while making the eight. Shady asked to fix them too. They were small enough for one agent.

| Commit | Work |
|---|---|
| `2ead128` | 400 for an id larger than the database can hold |
| `3cf7077` | 400 for a cart line or an order worth too much |
| `85d002e` | Search lists only dishes that can be ordered |
