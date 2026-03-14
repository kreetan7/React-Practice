import { useEffect, useMemo, useState } from "react";

type RepoStreakProps = {
  owner: string;
  repo: string;
  username?: string;
  days?: number;
};

type GitHubCommit = {
  sha: string;
  commit: {
    author: { date: string } | null;
    committer: { date: string } | null;
  };
};

type StreakStats = {
  todayUtc: string;
  currentStreakEndUtc: string;
  currentStreak: number;
  bestStreak: number;
  totalDaysWithCommits: number;
  dailyCounts: Array<{ dayUtc: string; count: number }>;
};

function toUtcDayString(date: Date) {
  const year = date.getUTCFullYear();
  const month = `${date.getUTCMonth() + 1}`.padStart(2, "0");
  const day = `${date.getUTCDate()}`.padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function addUtcDays(utcDay: string, deltaDays: number) {
  const [y, m, d] = utcDay.split("-").map((v) => Number(v));
  const date = new Date(Date.UTC(y, m - 1, d));
  date.setUTCDate(date.getUTCDate() + deltaDays);
  return toUtcDayString(date);
}

function computeStreaks(dailyCounts: Array<{ dayUtc: string; count: number }>) {
  const lastIndex = dailyCounts.length - 1;

  let currentStreak = 0;
  let currentStreakEndUtc = dailyCounts[lastIndex]?.dayUtc ?? toUtcDayString(new Date());

  if (lastIndex >= 0) {
    const todayCount = dailyCounts[lastIndex].count;
    const yesterdayCount = lastIndex > 0 ? dailyCounts[lastIndex - 1].count : 0;

    const endIndex = todayCount > 0 ? lastIndex : yesterdayCount > 0 ? lastIndex - 1 : -1;
    if (endIndex >= 0) {
      currentStreakEndUtc = dailyCounts[endIndex].dayUtc;
      for (let i = endIndex; i >= 0; i -= 1) {
        if (dailyCounts[i].count <= 0) break;
        currentStreak += 1;
      }
    }
  }

  let bestStreak = 0;
  let running = 0;
  for (const day of dailyCounts) {
    if (day.count > 0) {
      running += 1;
      if (running > bestStreak) bestStreak = running;
    } else {
      running = 0;
    }
  }

  const totalDaysWithCommits = dailyCounts.reduce((acc, d) => acc + (d.count > 0 ? 1 : 0), 0);
  return { currentStreakEndUtc, currentStreak, bestStreak, totalDaysWithCommits };
}

function parseRateLimit(response: Response) {
  const remaining = Number(response.headers.get("x-ratelimit-remaining") ?? "");
  const limit = Number(response.headers.get("x-ratelimit-limit") ?? "");
  const reset = Number(response.headers.get("x-ratelimit-reset") ?? "");
  return {
    remaining: Number.isFinite(remaining) ? remaining : undefined,
    limit: Number.isFinite(limit) ? limit : undefined,
    reset: Number.isFinite(reset) ? reset : undefined
  };
}

function formatReset(resetSeconds: number) {
  const date = new Date(resetSeconds * 1000);
  return `${date.toLocaleString()} (${toUtcDayString(date)} UTC)`;
}

async function readGitHubError(response: Response) {
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    try {
      const body = (await response.json()) as { message?: unknown };
      if (typeof body?.message === "string" && body.message.trim()) return body.message.trim();
    } catch {
      // ignore
    }
  }

  try {
    const text = await response.text();
    return text.trim() ? text.trim() : response.statusText;
  } catch {
    return response.statusText;
  }
}

async function fetchRepoCommits(params: {
  owner: string;
  repo: string;
  username?: string;
  sinceIso: string;
  maxPages?: number;
  token?: string;
  signal?: AbortSignal;
}) {
  const { owner, repo, username, sinceIso, maxPages = 10, token, signal } = params;
  const commits: GitHubCommit[] = [];

  for (let page = 1; page <= maxPages; page += 1) {
    const url = new URL(`https://api.github.com/repos/${owner}/${repo}/commits`);
    url.searchParams.set("per_page", "100");
    url.searchParams.set("page", String(page));
    url.searchParams.set("since", sinceIso);
    if (username) url.searchParams.set("author", username);

    const headers: Record<string, string> = { Accept: "application/vnd.github+json" };
    if (token) headers.Authorization = `Bearer ${token}`;

    const response = await fetch(url, { headers, signal });
    if (!response.ok) {
      const apiMessage = await readGitHubError(response);
      const rate = parseRateLimit(response);
      const rateNote =
        response.status === 403 && rate.remaining === 0 && rate.reset
          ? ` (rate limit resets at ${formatReset(rate.reset)})`
          : "";
      throw new Error(`GitHub API error ${response.status}: ${apiMessage}${rateNote}`);
    }

    const pageCommits = (await response.json()) as GitHubCommit[];
    commits.push(...pageCommits);
    if (pageCommits.length < 100) break;
  }

  return commits;
}

export default function RepoStreak({ owner, repo, username, days = 90 }: RepoStreakProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [stats, setStats] = useState<StreakStats | null>(null);

  const token = useMemo(() => {
    const maybe = import.meta.env.VITE_GITHUB_TOKEN as string | undefined;
    return typeof maybe === "string" && maybe.trim() ? maybe.trim() : undefined;
  }, []);

  const todayUtc = useMemo(() => toUtcDayString(new Date()), []);
  const startUtc = useMemo(() => addUtcDays(todayUtc, -(Math.max(1, days) - 1)), [todayUtc, days]);

  useEffect(() => {
    const controller = new AbortController();

    async function run() {
      setLoading(true);
      setError(null);
      setStats(null);

      try {
        const sinceIso = new Date(`${startUtc}T00:00:00.000Z`).toISOString();
        const commits = await fetchRepoCommits({ owner, repo, username, sinceIso, token, signal: controller.signal });

        const countsByDay = new Map<string, number>();
        for (const c of commits) {
          const iso = c.commit.author?.date ?? c.commit.committer?.date ?? null;
          if (!iso) continue;
          const day = toUtcDayString(new Date(iso));
          countsByDay.set(day, (countsByDay.get(day) ?? 0) + 1);
        }

        const dailyCounts: Array<{ dayUtc: string; count: number }> = [];
        for (let offset = 0; offset < days; offset += 1) {
          const dayUtc = addUtcDays(startUtc, offset);
          dailyCounts.push({ dayUtc, count: countsByDay.get(dayUtc) ?? 0 });
        }

        const { currentStreakEndUtc, currentStreak, bestStreak, totalDaysWithCommits } = computeStreaks(dailyCounts);
        const next: StreakStats = {
          todayUtc,
          currentStreakEndUtc,
          currentStreak,
          bestStreak,
          totalDaysWithCommits,
          dailyCounts
        };

        setStats(next);
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setLoading(false);
      }
    }

    run();
    return () => controller.abort();
  }, [owner, repo, username, days, startUtc, todayUtc, token]);

  if (loading) return <div>Loading streak…</div>;
  if (error) return <div style={{ color: "crimson" }}>Error: {error}</div>;
  if (!stats) return null;

  const last14 = stats.dailyCounts.slice(-14);
  const max = Math.max(1, ...last14.map((d) => d.count));

  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div style={{ display: "grid", gap: 6 }}>
        <div>
          <strong>
            {owner}/{repo}
          </strong>
          {username ? <span> · author: {username}</span> : null}
        </div>
        <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
          <div>
            <div style={{ fontSize: 12, opacity: 0.75 }}>
              Current streak (as of {stats.todayUtc} UTC)
              {stats.currentStreak > 0 && stats.currentStreakEndUtc !== stats.todayUtc
                ? ` · last commit day: ${stats.currentStreakEndUtc}`
                : ""}
            </div>
            <div style={{ fontSize: 28, fontWeight: 700 }}>{stats.currentStreak} days</div>
          </div>
          <div>
            <div style={{ fontSize: 12, opacity: 0.75 }}>Best streak (last {days} days)</div>
            <div style={{ fontSize: 28, fontWeight: 700 }}>{stats.bestStreak} days</div>
          </div>
          <div>
            <div style={{ fontSize: 12, opacity: 0.75 }}>Active days (last {days} days)</div>
            <div style={{ fontSize: 28, fontWeight: 700 }}>{stats.totalDaysWithCommits}</div>
          </div>
        </div>
      </div>

      <div>
        <div style={{ fontSize: 12, opacity: 0.75, marginBottom: 8 }}>Last 14 days (UTC)</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(14, 1fr)", gap: 6 }}>
          {last14.map((d) => {
            const intensity = d.count / max;
            const bg =
              d.count === 0
                ? "color-mix(in oklab, Canvas 85%, CanvasText 15%)"
                : `color-mix(in oklab, #22c55e ${Math.round(25 + intensity * 65)}%, Canvas)`;
            return (
              <div
                key={d.dayUtc}
                title={`${d.dayUtc}: ${d.count} commit${d.count === 1 ? "" : "s"}`}
                style={{
                  height: 18,
                  borderRadius: 4,
                  background: bg,
                  border: "1px solid color-mix(in oklab, CanvasText 12%, Canvas 88%)"
                }}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}
