import RepoStreak from "./components/RepoStreak";

export default function App() {
  return (
    <div className="page">
      <div className="card">
        <h1 style={{ marginTop: 0 }}>GitHub Repo Streak</h1>
        <RepoStreak owner="kreetan7" repo="React_repo" username="kreetan7" days={120} />
      </div>
    </div>
  );
}
