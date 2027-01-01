# Early applicant board

Fresh AI and software jobs at startups, newest first. A GitHub Actions schedule runs `collect.py` every 2 hours and publishes `site/` to GitHub Pages.

- Setup: in Settings > Pages, set Source to "GitHub Actions", then run "Refresh job board" once from the Actions tab. The first run takes about 15 minutes.
- Add startups: one line each in `extras.txt`.
- Applied, skipped and applicant counts are kept in your browser only.
- Sources: YC's job pages, public Ashby, Greenhouse and Lever feeds, and Hacker News "Who is hiring". LinkedIn is not read.
