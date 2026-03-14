import { useEffect, useMemo, useState } from "react";
import RepoStreak from "./components/RepoStreak";

type Config = {
  owner: string;
  repo: string;
  username: string;
  days: number;
};

const STORAGE_KEY = "repoStreakConfig:v1";

export default function App() {
  const defaultConfig = useMemo<Config>(
    () => ({
      owner: "kreetan7",
      repo: "React_repo",
      username: "kreetan7",
      days: 120
    }),
    []
  );

  const [config, setConfig] = useState<Config>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultConfig;
      const parsed = JSON.parse(raw) as Partial<Config>;
      return {
        owner: typeof parsed.owner === "string" && parsed.owner.trim() ? parsed.owner.trim() : defaultConfig.owner,
        repo: typeof parsed.repo === "string" && parsed.repo.trim() ? parsed.repo.trim() : defaultConfig.repo,
        username: typeof parsed.username === "string" ? parsed.username.trim() : defaultConfig.username,
        days:
          typeof parsed.days === "number" && Number.isFinite(parsed.days)
            ? Math.max(1, Math.min(365, Math.round(parsed.days)))
            : defaultConfig.days
      };
    } catch {
      return defaultConfig;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    } catch {
      // ignore
    }
  }, [config]);

  return (
    <div className="page">
      <div className="card">
        <h1 style={{ marginTop: 0 }}>GitHub Repo Streak</h1>

        <div className="form">
          <div className="row">
            <label>
              Owner
              <input
                value={config.owner}
                onChange={(e) => setConfig((c) => ({ ...c, owner: e.target.value }))}
                placeholder="octocat"
                spellCheck={false}
                autoCapitalize="none"
              />
            </label>
            <label>
              Repo
              <input
                value={config.repo}
                onChange={(e) => setConfig((c) => ({ ...c, repo: e.target.value }))}
                placeholder="Hello-World"
                spellCheck={false}
                autoCapitalize="none"
              />
            </label>
          </div>
          <div className="row">
            <label>
              Username (optional)
              <input
                value={config.username}
                onChange={(e) => setConfig((c) => ({ ...c, username: e.target.value }))}
                placeholder="octocat"
                spellCheck={false}
                autoCapitalize="none"
              />
            </label>
            <label>
              Days
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={365}
                value={config.days}
                onChange={(e) => setConfig((c) => ({ ...c, days: Number(e.target.value) }))}
              />
            </label>
          </div>
          <div className="hint">
            Tip: if you hit GitHub rate limits, add <code>VITE_GITHUB_TOKEN</code> to a <code>.env</code> file.
          </div>
        </div>

        <RepoStreak
          owner={config.owner.trim()}
          repo={config.repo.trim()}
          username={config.username.trim() ? config.username.trim() : undefined}
          days={config.days}
        />
      </div>
    </div>
  );
}
