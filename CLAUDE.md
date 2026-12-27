# Family Tasks: notes for Claude

## Working with the owner

- Not a web developer, works on Windows, writes to Claude in English.
- Make the technical choices yourself and explain them in a line or two of
  plain words. Ask only about how the system behaves or looks, and keep
  questions few.
- Requirements are broken down together, one step at a time. Build only the
  step that was agreed; don't run ahead.

## What the system does

The agreed requirements are in [REQUIREMENTS.md](REQUIREMENTS.md). Read it
before designing or building anything, and update it when the owner decides
something new. In short:

- One shared family task list and one shopping list, on a web page that
  works well on phones. One shared user, with no personal accounts.
- Any AI assistant manages both just by opening web links. No MCP or
  plugins.
- **Everything users see is in Hebrew**: the page, API replies and errors,
  help text, and the instructions given to assistants.

## Constraints

- Free services only.
- Supabase (the owner's existing account) for data and server logic.
  GitHub for code and for hosting the web page.
- Basic security: the whole family shares one secret key.

## Technical direction (chosen by Claude; refine as requirements are agreed)

- **Data:** Supabase Postgres. Row-level security on with no public
  policies, so only the API can touch the tables.
- **API:** one Supabase Edge Function (TypeScript on Deno) with JWT checks
  turned off. It checks the family key, stored as an Edge Function secret.
  Both the page and the assistants use it: GET requests with query
  parameters, short plain-text replies, JSON when asked. It also serves the
  assistant instructions as plain text, because many assistants can't read
  a page that is built by JavaScript.
- **Web page:** static HTML, CSS and JavaScript with no build step, served
  by GitHub Pages. Each device asks for the key once and keeps it in
  `localStorage`.
- **Free-plan caveat:** Supabase pauses free projects after 7 days without
  activity, so plan a scheduled keep-alive ping (a GitHub Action).

## Hebrew and right-to-left

- `<html lang="he" dir="rtl">`. Use CSS logical properties
  (`margin-inline-start`, `padding-inline`, `inset-inline-end`), not
  left/right.
- Format dates and times with `Intl.DateTimeFormat('he-IL', { timeZone })`
  using the family's time zone and a 24-hour clock.
- Wrap numbers, task IDs, URLs and Latin text inside Hebrew sentences in
  `<bdi>` or a `dir="ltr"` span so they don't flip.
- Use a font with good Hebrew support (e.g. Rubik, Assistant or Heebo from
  Google Fonts) with a system fallback.
- Link parameter names and action values stay in English ASCII
  (`action=add&title=...`) so assistants build them reliably. Values such as
  titles and names may be Hebrew (URL-encoded UTF-8), and replies are Hebrew.
- Code, comments, commit messages and repository docs are in English.

## Repository and secrets

- Never commit secrets: no family key, no Supabase service-role key, no
  tokens. The family key lives only in Supabase secrets and on devices.
- GitHub Pages is free only for public repositories, so treat everything in
  the repository as public.

## Environment notes

- The Supabase connector may expose only some of its tools. If a needed one
  is missing (listing or creating projects, running SQL, deploying Edge
  Functions), ask the owner to allow it at
  https://claude.ai/customize/connectors.
- A cloud session's network may block `<project-ref>.supabase.co`. Testing
  the live API from the container then needs that host allowed for the
  environment.

## Trial in progress: must be cleaned up before the real build

The Supabase project `family-tasks` (Frankfurt, the owner's last free slot)
is meant for the real system. It currently holds a trial with made-up data
that checks which AI assistants can work by opening links. The owner is
counting on Claude to remove it. Before building the real system:

- Drop the tables `trial_log`, `trial_tasks` and `trial_keys` with a
  migration (the keys also stop working by themselves on 10 January 2027).
- Remove the Edge Function `trial`. If no tool can delete it, deploy a stub
  over it that does nothing, and tell the owner where to click to delete it
  in the Supabase dashboard.
- Check that nothing named `trial` is left, then delete this section.

The owner's other Supabase project is unrelated. Never touch it.
