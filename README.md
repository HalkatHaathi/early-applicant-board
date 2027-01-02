# Early applicant board

Fresh AI and software jobs at startups, newest first. A GitHub Actions schedule asks for a `collect.py` run every 5 minutes (GitHub's minimum) and publishes `site/` to GitHub Pages. GitHub often delays or skips scheduled runs, so the open page also checks the Ashby, Greenhouse and Lever feeds itself, about every 10 minutes.

- Setup: in Settings > Pages, set Source to "GitHub Actions", then run "Refresh job board" once from the Actions tab. Each run reads YC's main job lists and 8 to 240 company pages, more when the last run was long ago. GitHub turns the schedule off after 60 days without a commit; re-enable it in the Actions tab.
- Add startups: one line each in `extras.txt`.
- Applied, skipped and applicant counts are kept in your browser only.
- Sources: YC's job pages, public Ashby, Greenhouse and Lever feeds, and Hacker News "Who is hiring". LinkedIn itself is not read.
- LinkedIn jobs and applicant counts (optional): add a Mindcase API key as the Actions secret `MINDCASE_API_KEY`. The collector then reads their free "AI jobs in India" list, which is updated once a day.
