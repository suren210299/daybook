# Daybook Functional Document

## 1) Objective

Daybook helps people record daily expenses in a simple and private way, while giving admins controlled access management (approve/block users) without exposing personal expense data.

## 2) User roles

### 2.1 Regular User

- Can create an account and sign in.
- Can view and edit only their own:
  - profile name,
  - settings (currency, monthly budget, categories),
  - expenses.
- Cannot access admin pages.  

### 2.2 Admin User

- Has all regular-user capabilities for their own data.
- Can access **People** management.
- Can approve, block, and change admin role for other users.
- Can view access-change history.
- Cannot view or edit other users’ expenses/settings.

## 3) Account lifecycle

1. User signs up.
2. Account starts as **pending**.
3. Admin reviews and either:
   - **approved**: user can use Daybook fully.
   - **blocked**: user cannot use the app.
4. Status can change later based on admin action.

## 4) Functional modules

## 4.1 Authentication

- Sign in with email/password.
- Sign up with name, email, password.
- Password reset via email link.
- Recovery flow supports setting a new password.

### Expected behavior

- Invalid credentials show a user-friendly error.
- Expired/used email links show a clear message.
- On session expiry, user is signed out and asked to sign in again.

## 4.2 Profile and settings

Users can manage:

- full name,
- preferred currency (3-letter code),
- optional monthly budget,
- expense categories (1 to 30 items).

### Expected behavior

- Category names cannot be duplicated (case-insensitive).
- At least one category must remain.
- Saving settings updates the user profile immediately.

## 4.3 Expense tracking

Users can:

- add an expense (amount, category, note, date),
- edit an existing expense,
- delete an expense,
- browse month/day views.

### Expected behavior

- Amount must be positive with up to 2 decimals.
- Date must be valid and within supported range.
- Monthly summary displays:
  - total spend,
  - spend by day,
  - spend by category,
  - budget left/over (if budget is set).

## 4.4 Data export

- Users can download CSV for:
  - selected month,
  - all expenses.

### Expected behavior

- CSV includes date, category, note, amount, and currency.
- Exported text is safe for spreadsheet usage.

## 4.5 Admin people management

Admins can:

- list all users,
- view each user’s status and role,
- approve pending users,
- block users,
- grant/revoke admin role,
- view access change history timeline.

### Expected behavior

- Admin cannot change their own access in a way that risks lockout.
- All status/role changes are auditable in history.

## 5) Key business rules

1. Privacy first: users access only their own financial records.
2. Pending users cannot use expense/settings features until approved.
3. Blocked users cannot access protected features.
4. Admin governance is separate from expense visibility.
5. Access changes must be traceable in history.

## 6) Error and state handling

- App should show clear messages for:
  - network issues,
  - authorization failures,
  - invalid form inputs.
- Loading states should be shown for major async actions.
- Retry paths should be available on recoverable failures.

## 7) Non-functional expectations (functional impact)

- Responsive UI for common desktop/mobile sizes.
- Consistent behavior across modern browsers.
- Data integrity for money values (no rounding drift in totals).
- Security headers and no-store API responses for sensitive data.

## 8) End-to-end user journeys

### Journey A: New user onboarding

1. User signs up.
2. User confirms email (if enabled).
3. User sees waiting-for-approval screen.
4. Admin approves user.
5. User signs in and starts tracking expenses.

### Journey B: Daily expense usage

1. User signs in.
2. User adds one or more expenses for today.
3. User reviews monthly totals.
4. User updates an incorrect entry.
5. User exports monthly CSV.

### Journey C: Admin governance

1. Admin signs in.
2. Opens People page and reviews pending users.
3. Approves/blocks users as needed.
4. Reviews access history log.

## 9) Out of scope

- Shared/team expense books.
- Expense editing by admins on behalf of users.
- Multi-currency conversion.
- Advanced analytics beyond current summaries/export.
