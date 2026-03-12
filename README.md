# Repo Streak (React)

Small React component that calculates a **daily commit streak for a specific GitHub repository** using the GitHub REST API.

## Run

```bash
npm install
npm run dev
```

## Configure

Edit `src/App.tsx` and set:

- `owner` (e.g. `kreetan7`)
- `repo` (e.g. `React_repo`)
- `username` (optional, filters commits by author)

Notes:

- Public repos work without a token, but GitHub is rate-limited (unauthenticated requests are limited).
- If you hit rate limits, you can add authentication (see `RepoStreak.tsx` comment).
