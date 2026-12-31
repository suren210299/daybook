# Daybook

A simple daily expense app. People sign up, an admin approves them, and they write down what they spend. Each person sees only their own expenses and settings.

- **Frontend:** React (Vite), in `frontend/`
- **Backend:** Python (FastAPI), in `backend/`
- **Database and sign-in:** Supabase, in `supabase/`

## Set it up

You need Node 22 or newer, Python 3.11 or newer, and a Supabase account.

**1. Create the database.** Make a new Supabase project. Open **SQL Editor**, paste in all of `supabase/migrations/0001_daybook.sql`, and run it once. Then do the same with `0002_access_history.sql`. Choose the Pro plan or higher if you want automatic backups; the Free plan has none.

In Supabase's Authentication settings, set the minimum password length to 8. The app asks for 8, but only Supabase can enforce it.

**2. Add your project's details.** Copy `.env.example` to `.env`. Fill in the project URL and the *publishable* key (or the older *anon* key) from the Supabase dashboard. Don't use the secret or service_role key; the app never needs it.

**3. Set the app's address.** In Supabase, under **Authentication > URL Configuration**, set the Site URL to `http://localhost:8000`. Change it to your real address when you deploy. Email links go here.

**4. Build and run.**

macOS or Linux:

```sh
cd frontend && npm ci && npm run build && cd ../backend
python3 -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --port 8000
```

Windows (PowerShell):

```powershell
cd frontend; npm ci; npm run build; cd ..\backend
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
.venv\Scripts\python -m uvicorn app.main:app --port 8000
```

Open http://localhost:8000.

**5. Make yourself the first admin.** Create an account in the app with your own email. Put that email in `supabase/make_first_admin.sql` and run it in the SQL Editor. Press **Check again** in the app. From then on, approve people on the **People** page.

## Before you invite other people: email

Supabase's built-in email service is for testing. It only delivers to members of your Supabase project team, and only a couple of messages an hour. Choose one:

- **Recommended:** connect your own email provider (custom SMTP) in Supabase's Authentication settings. Confirmation and password reset emails then reach everyone.
- **Quick trial:** turn off **Confirm email** for the Email sign-in provider. People can sign up without an email, but nobody has proved they own the address, so check with the person before you approve them. Password reset emails still won't reach people outside your team.

## Let other people on your network use it

The start command above only works on the machine itself. For other devices:

- Add `--host 0.0.0.0` to the `uvicorn` command (Docker already does this), and allow the port through the machine's firewall.
- Give the machine a fixed name or address, and use it as the Site URL from step 3.
- The app works over plain `http://`, but pages, session tokens and expenses then cross your network unencrypted. Someone on the network could read them or tamper with the sign-in page. Use a trusted, password-protected network (never guest or public Wi-Fi), and add HTTPS when you can. Sign-in itself goes straight to Supabase over HTTPS.
- Keep a safe copy of `.env`. No expense data is stored on the machine.
- Inviting many people at once? Raise the hourly email limit in Supabase first; it starts at 30 with your own provider.

## Run it in a container

The included `Dockerfile` builds everything into one container that listens on `$PORT` (8000 by default). Set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` on your host and update the Site URL from step 3.

```sh
docker build -t daybook .
docker run -p 8000:8000 --env-file .env daybook
```

## How privacy and approval work

The rules live in the database (row level security), not just in the screens:

- Expenses and settings can be read or changed only by their owner, and only while that owner is approved.
- Admins see names, emails and access status. They have no access to anyone's expenses or settings.
- New accounts are always pending. Only an approved admin can change someone's access, and turning it off takes effect on their next request.
- Every access change is recorded for admins to read: who, whom, what and when. Nobody can edit or delete entries through the app.
- The Python service holds no master key. It passes on each person's own sign-in, so the database makes the final decision every time.

One limit: whoever owns the Supabase project can read the raw tables in its dashboard. That is separate from being an admin in the app, so give out project access carefully.

## Working on the code

Run the API with `uvicorn app.main:app --reload` in `backend/` and `npm run dev` in `frontend/`. Tests: `pip install -r requirements-dev.txt`, then `pytest` in `backend/`.
