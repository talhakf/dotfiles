---
name: neon
description: Hand the coding of a task to Gemini 4 Neon through the Antigravity CLI (agy) while Claude plans, briefs and reviews. Only when the user types /neon.
disable-model-invocation: true
argument-hint: <task for Neon>
---

# /neon: Claude plans, Gemini Neon codes

Only run when the user types `/neon`. Never start it on your own, and never suggest it
as a default. The task is in the arguments; if it is vague, make a short plan first.

## Roles
- Claude: plan, write a precise brief, check the result.
- Neon (`agy --model gemini-4-neon-high`): write the code.
- Check the model name with `agy models` if it fails; the effort is part of the name
  (`-low`, `-medium`, `-high`, `-xhigh`). Use `-high` unless the user names another.

## Before handing over
1. Work directory: the repository the task is about. `git status` must be clean, or tell
   the user what is uncommitted, so the diff afterwards is only Neon's work.
2. Write the brief: goal, files involved, constraints, how to check it (tests or a
   command), and what not to touch. Neon does not see this conversation.
3. Never use `--dangerously-skip-permissions`. Use `--mode accept-edits`.

## Inside Herdr (`HERDR_ENV=1`): Neon works in a pane the user can watch
```
herdr pane split --current --direction right --cwd <repo>      # prints pane_id
herdr agent start neon --kind agy --pane <pane_id> --timeout 60000 -- --model gemini-4-neon-high --mode accept-edits
herdr agent prompt neon "<brief>" --wait --timeout 900000
herdr agent read neon --lines 60 --format text
```
- If `agent start` says `agent_not_ready` / blocked, read the pane (`herdr agent read neon
  --source visible`). A new folder shows "Do you trust the contents of this project?".
  Do not answer that for the user: tell them to confirm in the pane, then continue.
- Leave the pane open until the user has seen the result; close it with
  `herdr pane close <pane_id>` when they say so or when the task is clearly finished.
- If Neon is blocked on a question, read it, answer through `herdr agent prompt`, or ask the user.

## Outside Herdr: headless
```
agy -p "<brief>" --model gemini-4-neon-high --mode accept-edits --print-timeout 900s
```
Run it from the repository directory. The output is Neon's final answer.

## After
1. `git diff` (and `git status` for new files). Read it like a code review.
2. Run the checks from the brief. Do not take Neon's word that it works.
3. Report to the user: what Neon did, what you checked, what is wrong or unverified.
   If something is off, send a precise follow-up to Neon instead of fixing it silently,
   unless the fix is trivial.
4. Do not commit or push unless the user asks.

## Notes
- The code and the brief go to Google (Antigravity). Do not put secrets in the brief.
- Herdr's status hook for agy is installed (`herdr integration install antigravity-cli`).
