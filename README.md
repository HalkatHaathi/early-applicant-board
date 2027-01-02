# Early applicant board

Fresh AI and software jobs at startups, newest first. An outside scheduler (cron-job.org) starts the "Refresh job board" workflow every few minutes. It runs `collect.py` (plain code, no AI: the same listings always give the same list) and builds the page in `web/` (React, shadcn/ui) and publishes it to GitHub Pages. GitHub's own schedule skipped nearly every run, so it isn't used. The open page also checks the Ashby, Greenhouse and Lever feeds itself, about every 10 minutes.

- Setup: in Settings > Pages, set Source to "GitHub Actions", then run "Refresh job board" once from the Actions tab. Each run reads every known startup feed, and its share of YC company pages and of the boards in `boards.txt`, so that each is read about once in 90 minutes. Jobs stay for 30 days, or until their source removes them. To start it on a schedule, have a service such as cron-job.org send `POST https://api.github.com/repos/<owner>/<repo>/actions/workflows/refresh.yml/dispatches` with the body `{"ref":"main"}` and the header `Authorization: Bearer <token>`. The token is a fine-grained one for this repository only, with Actions read and write. Refreshes stop when it expires.
- Add startups: one line each in `extras.txt`.
- Applied, skipped and applicant counts are kept in your browser only.
- Sources: YC's job pages (all roles), public Ashby, Greenhouse and Lever feeds (all roles at YC companies and those in `extras.txt`; AI and software roles in India or remote at about 9,300 companies in `boards.txt`, from Store Signal's [ATS job boards directory](https://github.com/storesignalhq/ats-job-boards), CC-BY-4.0), and Hacker News "Who is hiring". LinkedIn itself is not read.
- LinkedIn jobs and applicant counts (optional): add a Mindcase API key as the Actions secret `MINDCASE_API_KEY`. The collector then reads their free "AI jobs in India" list, which is updated once a day.

## Resume helper

`helper/` tailors your resume to a job on your own computer, using the Claude Code app you are signed in to. No API key is needed, and the runs count towards your Claude plan's usage.

1. Install [Claude Code](https://code.claude.com/docs/en/setup) and sign in. Python 3.9 or later and Chrome (for PDFs) are the only other needs.
2. Double-click `helper/start.command`, or run `python3 helper/helper.py`. The board opens at http://localhost:4317.
3. Upload your resume under Profile, then press "Tailor resume" on a job. Review it under Resumes.

It uses Claude Sonnet 5.6. Set `BOARD_MODEL` to use another model.

Your resume, profile and tailored versions are stored in `~/.early-applicant-board`, never in this repository. Employers, titles, dates and skills are copied from your profile, and any number that is not in your original line is flagged. 

You can upload several resumes: new facts are added to one profile, and what is already there stays. For an approved resume, the apply button downloads the PDF and opens the company's application page. You fill in and send the application yourself.
