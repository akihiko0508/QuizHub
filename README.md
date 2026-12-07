This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) to go to the dashboard. If
you are signed out, QuizHub sends you to the login page first.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Supabase

The Supabase browser and server clients are available under `src/lib/supabase`.
To use them, provide `NEXT_PUBLIC_SUPABASE_URL` and
`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in a root `.env.local` file. Do not put
service-role or secret keys in client-side code.

The root route (`/`) redirects to the authenticated dashboard at `/dashboard`.
Configure Supabase authentication before opening the app. The request proxy
refreshes auth cookies only when both public variables are set.

### Authentication setup

Set `NEXT_PUBLIC_SITE_URL=http://localhost:3000` in `.env.local` for local
development. In Supabase Authentication URL Configuration, set the Site URL to
`http://localhost:3000` and add `http://localhost:3000/auth/callback` to the
allowed Redirect URLs. In the Google OAuth console, configure the Supabase
project callback URL shown by the Google provider settings as an authorized
redirect URI.

Run the SQL migration in `supabase/migrations` once in the Supabase SQL Editor
before opening the dashboard. It creates the `profiles` table, owner-only RLS
policies, and triggers for profile creation and `updated_at`.

The authentication routes are `/login`, `/register`, `/forgot-password`,
`/reset-password`, and `/auth/callback`; authenticated users are directed to
`/dashboard`.

### Navigation

Authenticated pages include a **Kembali** control that follows browser history
to the actual previous page, plus a separate **Home** link to the dashboard
(hidden on the dashboard itself). If a page is opened directly with no previous
history entry, Kembali falls back to the dashboard. Arcade also uses Kembali to
step back through its in-page quiz, character, and intro screens. Authentication
pages use a separate **Beranda** link. The dashboard home header includes the
**Keluar** button.

### Manual multiple-choice quizzes

The dashboard separates **Belajar Mandiri** from **Classroom**. Belajar Mandiri
contains the private individual quiz library; Classroom has its own class
management page with a separate detail page for each class.

The individual area includes a manual quiz builder for one to 50 questions, each
with two to six answer choices and exactly one correct answer. Quiz data is
private to its creator. The builder, individual quiz attempts, server-side
scoring, result review, and quiz-level timer are supported by these migrations,
which must be applied in order to the intended Supabase project:

1. `supabase/migrations/20261205100000_create_manual_quizzes.sql`
2. `supabase/migrations/20261205221727_grant_classroom_status_for_storage_policy.sql`
3. `supabase/migrations/20261206100000_add_individual_quiz_attempts.sql`
4. `supabase/migrations/20261207100000_set_quiz_duration_during_creation.sql`
5. `supabase/migrations/20261208100000_manage_unused_manual_quizzes.sql`
6. `supabase/migrations/20261209100000_fix_manual_quiz_update_positions.sql`
7. `supabase/migrations/20261210100000_classroom_quiz_assignments.sql`
8. `supabase/migrations/20261211100000_classroom_quiz_results.sql`
9. `supabase/migrations/20261212100000_detailed_classroom_quiz_report.sql`
10. `supabase/migrations/20261213100000_allow_teacher_quiz_review.sql`
11. `supabase/migrations/20261214100000_classroom_scoped_quizzes.sql`
12. `supabase/migrations/20261215100000_student_quiz_ai_analysis.sql`
13. `supabase/migrations/20261216100000_student_quiz_progress.sql`
14. `supabase/migrations/20261217100000_quiz_puzzle.sql`
15. `supabase/migrations/20261218100000_add_hyper_runner_quiz.sql`
16. `supabase/migrations/20261219100000_limit_hyper_runner_to_two_options.sql`
17. `supabase/migrations/20261221100000_manual_quiz_runner_feedback.sql`

These migration files are not applied automatically. Individual quiz play is
limited to the quiz creator and uses the quiz's saved duration. For a classroom
assignment, the teacher chooses a separate duration (or no limit), saves it as
a draft, and explicitly starts the session. The teacher can end an active
session at any time; saved answers are scored and attempts are sent to review.
An active or draft assignment locks its quiz from edits until it is ended or
deleted.
Teachers can see each student's attempt status and score; students only see
their own attempt. The separate teacher report includes class summary,
individual progress and answer reviews, and question-level answer breakdowns.
Draft assignments are visible to teachers only.
Teachers can create a quiz directly for a Classroom or select an existing
Belajar Mandiri quiz. A Classroom-specific quiz is not listed or playable in
Belajar Mandiri and can only be assigned to its originating Classroom.

### Hyper Runner Quiz

Hyper Runner is available in Belajar Mandiri and Classroom as another quiz
mode based on the existing multiple-choice questions and attempt system. In
Classroom, this mode is labeled **Arcade Quiz**; its internal quiz type remains
`hyper_runner`.
The runner uses keyboard arrows or A/D on desktop and swipe on phones. The
character automatically runs; the player chooses a lane before reaching each
answer gate. Hyper Runner has no countdown and continues after both correct
and incorrect answers. Classroom and individual Arcade now use the same
gameplay component for the 3D scene, answer gates, character, controls, feedback,
and HUD. Classroom still records answers and scores through its own attempt
callbacks.
Each question uses exactly two answer choices so the gate labels remain large
and readable on phones. Classroom Arcade Quiz and individual Hyper Runner gates
use taller, wider panels and wrap the full answer text across multiple
lines instead of truncating it. The Classroom Arcade Quiz editor limits each
answer choice to 40 characters and shows a live character count, matching the
individual Arcade answer editor.

### Arcade Quiz

Arcade Quiz has its own private question bank and creation form. Open **Belajar
Mandiri → Arcade Quiz → + Buat quiz** to add questions manually or choose
**Generate soal dengan AI** and upload a PDF, DOCX, PPTX, TXT, or Markdown file
(maximum 4 MB). Generated questions are editable drafts; the source file is
sent to Gemini for processing and is not stored in QuizHub. Arcade does not
read from or write to the multiple-choice, Hyper Runner, Puzzle, or Classroom
quiz banks. Each Arcade quiz contains one to 50 questions, exactly two choices
per question, and one correct choice. Arcade AI drafts are constrained to
questions up to 140 characters and answer choices up to 40 characters. Its bank uses
`supabase/migrations/20261206190000_create_arcade_quiz_bank.sql`. This migration
has been applied to the current Supabase project; apply it to any other project
before using the Arcade bank there. Answer gates provide a larger text surface
and taller layout so longer choices wrap more readably, including on phones.

The runner presents the next gate continuously after answer feedback. At normal
speed, each gate approaches over about 8.5 seconds; Slow mode intentionally
extends that interval. Completed attempts store the selected answers and
server-calculated score, appear in **Progres Saya**, and link to a saved
question-by-question review. The separate Arcade attempt/progress migration is
`supabase/migrations/20261220100000_arcade_quiz_attempts.sql`; it has not yet
been tracked in the remote migration ledger. It was applied directly to the
current Supabase project after approval. The ledger table is absent, so do not
run `db push` until migration history is reconciled.

### AI student learning analysis

When a student completes a quiz, the result page can automatically request a
Google Gemini analysis if the student leaves the consent checkbox enabled.
Students can opt out before submitting; they can also request an analysis
manually from the result page. Arcade asks for consent before play, then
automatically requests analysis after the result is saved if consent remains
enabled. Quiz questions, selected answers, correct answers, and score are sent
to Gemini. Student names, account IDs, and email addresses are not sent. The
analysis is supportive learning guidance, not an automated grade or diagnosis.

Students can open **Progres Saya** from the dashboard navigation to see their
completed quiz count, weighted average, best score, and up to 50 recent results
from Belajar Mandiri, Classroom, and Arcade.

Apply the quiz migrations in the listed order. The progress page requires
`20261216100000_student_quiz_progress.sql`; Arcade attempt history additionally
requires `20261220100000_arcade_quiz_attempts.sql`. The Arcade migration is applied to
the current Supabase project, and the updated `analyze-classroom-results`
function is active there. For another project, apply migrations in timestamp
order and deploy the AI function. Set the Gemini key as a Supabase secret; do
not add it to `.env.local`, browser code, or source control:

```powershell
supabase secrets set GEMINI_API_KEY=your-key
supabase functions deploy analyze-classroom-results
supabase functions deploy generate-manual-quiz-questions
```

The optional `GEMINI_MODEL` secret defaults to `gemini-3.5-flash-lite`. Only the authenticated owner of a completed attempt can request its analysis.
The function reads attempt data through a dedicated owner-only RPC.

### AI-generated multiple-choice questions

The quiz builder can generate editable multiple-choice question drafts from
PDF, DOCX, PPTX, TXT, and Markdown files up to 4 MB. Source files are sent to
Gemini for processing and are not stored in QuizHub. Generated questions are
added to the editor, where they can be reviewed and edited before saving. New
manual questions are added after the generated questions.
The current limit is necessary because files are sent through the Edge Function
as Base64 JSON; unlimited uploads are not supported. Larger files would need a
separate upload flow using the Gemini Files API.

Deploy the authenticated Edge Function to the same Supabase project as the
app. It reuses the existing `GEMINI_API_KEY` and optional `GEMINI_MODEL`
secrets:

```powershell
npx supabase functions deploy generate-manual-quiz-questions --project-ref gqvoosccypdfislesxis
```

### Quiz Puzzle

Quiz Puzzle uses the same multiple-choice questions and timer as other quizzes.
Each question's text is rendered locally into a clean white PNG card when the
quiz is saved; the card is stored in the private `puzzle-illustrations` bucket.
No Gemini request or image upload from the author is needed for the card.
Learners arrange shuffled, rotated jigsaw pieces to read the question before
answer choices become available. Puzzle quizzes can be created for Belajar
Mandiri or directly for a Classroom.

The separate **Generate soal dengan AI** tool remains available for source
materials and still uses Gemini. That feature is independent from generating
the Puzzle card. Apply `20261217100000_quiz_puzzle.sql` when setting up a new
database.

The previously deployed `generate-puzzle-illustration` Edge Function is now
legacy and is not called by the application. Its source/configuration remains
in the repository for now; removing it from a hosted Supabase project requires
a separate deployment change.

### Flashcard belajar mandiri

Flashcard is available only from **Belajar Mandiri**. It uses questions and
correct answers from the signed-in user's individual multiple-choice and
Puzzle quizzes; it does not read Classroom assignments or create another quiz
data store. The question is shown on the front of each card and its correct
answer on the back.

After flipping a card, learners rate it as Easy, Medium, or Hard. Easy cards
leave the review queue, Medium cards return after two other cards, and Hard
cards return after one other card. Learners can end a session after reviewing
each card once, see a session-only mastery summary, and retry cards that still
need work. Flashcard ratings are held in the current browser session and are
not persisted to the database.

Learners can also create their own flashcards directly in the Flashcard page
using the "Buat sendiri" tab: type a question and answer, add cards to a
temporary list (with live card preview), remove unwanted cards, then start a
study session from those cards. These cards are kept in the browser session
only and are not saved to the database.

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
