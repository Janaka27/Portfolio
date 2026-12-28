"use client";

import { useCallback, useEffect, useState } from "react";
import { Activity, ArrowUpRight, GitFork, RefreshCw, Star } from "lucide-react";

const username = "Janaka27";
const refreshEvery = 15 * 60 * 1000;

type Profile = { public_repos: number; followers: number; following: number };
type Repo = { id: number; name: string; description: string | null; html_url: string; language: string | null; stargazers_count: number; forks_count: number; updated_at: string; fork: boolean };
type Event = { id: string; type: string; repo: { name: string }; created_at: string; payload: { action?: string; commits?: { sha: string; message: string }[]; ref?: string } };
type ContributionDay = { date: string; count: number; level: 0 | 1 | 2 | 3 | 4 };
type ContributionResponse = { total?: Record<string, number>; contributions?: ContributionDay[] };

function GitHubMark({ className }: { className?: string }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor" className={className}><path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0 0 22 12.017C22 6.484 17.522 2 12 2Z" /></svg>;
}

function timeAgo(date: string) {
  const minutes = Math.max(1, Math.floor((Date.now() - new Date(date).getTime()) / 60000));
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return days < 30 ? `${days}d ago` : new Date(date).toLocaleDateString();
}

function eventLabel(event: Event) {
  if (event.type === "PushEvent") return `Pushed ${event.payload.commits?.length ?? 1} commit${(event.payload.commits?.length ?? 1) === 1 ? "" : "s"}`;
  if (event.type === "PullRequestEvent") return `${event.payload.action ?? "Updated"} a pull request`;
  if (event.type === "IssuesEvent") return `${event.payload.action ?? "Updated"} an issue`;
  if (event.type === "CreateEvent") return `Created ${event.payload.ref ? `branch ${event.payload.ref}` : "a repository"}`;
  if (event.type === "WatchEvent") return "Starred the repository";
  if (event.type === "ForkEvent") return "Forked the repository";
  return event.type.replace("Event", "").replace(/([A-Z])/g, " $1").trim();
}

export function GitHubActivity() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [repos, setRepos] = useState<Repo[]>([]);
  const [events, setEvents] = useState<Event[]>([]);
  const [contributionData, setContributionData] = useState<ContributionResponse | null>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const commitCount = events.filter((event) => event.type === "PushEvent").reduce((total, event) => total + (event.payload.commits?.length ?? 0), 0);
  const activeDays = contributionData?.contributions
    ? contributionData.contributions.filter((day) => day.count > 0).length
    : new Set(events.map((event) => new Date(event.created_at).toLocaleDateString())).size;
  const contributionDays = contributionData?.contributions ?? [];
  const contributionStartOffset = contributionDays.length
    ? new Date(`${contributionDays[0].date}T00:00:00`).getDay()
    : 0;
  const contributionWeeks = Math.ceil((contributionDays.length + contributionStartOffset) / 7);
  const monthLabels = contributionDays.flatMap((day, index) => {
    const date = new Date(`${day.date}T00:00:00`);
    return date.getDate() === 1
      ? [{ label: date.toLocaleString("en", { month: "short" }), week: Math.floor((index + contributionStartOffset) / 7) }]
      : [];
  });
  const pullRequests = events.filter((event) => event.type === "PullRequestEvent").length;
  const issues = events.filter((event) => event.type === "IssuesEvent").length;

  const refresh = useCallback(async (signal?: AbortSignal) => {
    try {
      const headers = { Accept: "application/vnd.github+json" };
      const [profileRes, reposRes, eventsRes] = await Promise.all([
        fetch(`https://api.github.com/users/${username}`, { headers, signal }),
        fetch(`https://api.github.com/users/${username}/repos?sort=pushed&per_page=100`, { headers, signal }),
        fetch(`https://api.github.com/users/${username}/events/public?per_page=30`, { headers, signal }),
      ]);
      if (!profileRes.ok || !reposRes.ok || !eventsRes.ok) throw new Error("GitHub data unavailable");
      const [nextProfile, nextRepos, nextEvents] = await Promise.all([profileRes.json(), reposRes.json(), eventsRes.json()]);
      const publicRepos = nextRepos.filter((repo: Repo) => !repo.fork);
      setProfile(nextProfile);
      setRepos(publicRepos.slice(0, 6));
      // Keep all returned events for commit/contribution summaries. The activity
      // panel itself stays compact and renders only the five newest entries.
      setEvents(nextEvents);
      try {
        const contributionsRes = await fetch(`https://github-contributions-api.jogruber.de/v4/${username}?y=last`, { signal });
        if (contributionsRes.ok) setContributionData(await contributionsRes.json());
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") throw err;
      }
      setUpdatedAt(new Date());
      setError(false);
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError")) setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void refresh(controller.signal);
    const timer = window.setInterval(() => void refresh(), refreshEvery);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [refresh]);

  return (
    <section id="github" className="border-y border-neutral-200 dark:border-neutral-800 bg-white/70 dark:bg-neutral-900/40 py-16 sm:py-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-[#FF5500]"><span className="h-px w-6 bg-[#FF5500]" />Open source, live</p>
            <h2 className="text-3xl font-black tracking-tight text-neutral-900 dark:text-white sm:text-4xl">GitHub activity</h2>
            <a href={`https://github.com/${username}`} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1.5 text-sm text-neutral-500 transition-colors hover:text-[#FF5500] dark:text-neutral-400">@{username}<ArrowUpRight className="h-3.5 w-3.5" /></a>
          </div>
          <div className="flex items-center gap-3 text-xs text-neutral-500 dark:text-neutral-400">
            <span className="inline-flex items-center gap-2"><span className={`h-2 w-2 rounded-full ${error ? "bg-amber-500" : "bg-emerald-500"}`} />{error ? "GitHub temporarily unavailable" : "Public data · refreshes every 15 min"}</span>
            <button type="button" onClick={() => { setLoading(true); void refresh(); }} aria-label="Refresh GitHub activity" className="rounded-full border border-neutral-200 p-2 transition-colors hover:border-[#FF5500] hover:text-[#FF5500] dark:border-neutral-700"><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /></button>
          </div>
        </div>

        {error && !profile ? <div className="rounded-2xl border border-neutral-200 bg-white p-6 text-sm text-neutral-600 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300">Could not load GitHub data right now. <button onClick={() => { setLoading(true); void refresh(); }} className="font-semibold text-[#FF5500]">Try again</button></div> : <>
          <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[["Public repositories", profile?.public_repos], ["Followers", profile?.followers], ["Following", profile?.following], ["Recent updates", events.length || null]].map(([label, value]) => <div key={label} className="rounded-2xl border border-neutral-200 bg-white px-4 py-4 dark:border-neutral-800 dark:bg-neutral-900"><div className="text-2xl font-black text-neutral-900 dark:text-white">{value ?? "—"}</div><div className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">{label}</div></div>)}
          </div>
          <div className="grid gap-6 lg:grid-cols-[1.2fr_.8fr]">
            <div className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900 sm:p-6">
              <div className="mb-4 flex items-center justify-between"><h3 className="flex items-center gap-2 font-bold text-neutral-900 dark:text-white"><GitHubMark className="h-4 w-4 text-[#FF5500]" />Recently updated repositories</h3><a href={`https://github.com/${username}?tab=repositories`} target="_blank" rel="noreferrer" className="text-xs font-semibold text-[#FF5500]">All repos ↗</a></div>
              {repos.length ? <div className="grid gap-3 sm:grid-cols-2">{repos.map(repo => <a key={repo.id} href={repo.html_url} target="_blank" rel="noreferrer" className="group rounded-xl border border-neutral-200 p-4 transition-colors hover:border-[#FF5500]/50 dark:border-neutral-800"><div className="flex items-start justify-between gap-3"><span className="font-semibold text-neutral-900 group-hover:text-[#FF5500] dark:text-white">{repo.name}</span><ArrowUpRight className="h-4 w-4 shrink-0 text-neutral-400" /></div><p className="mt-2 line-clamp-2 min-h-10 text-xs leading-5 text-neutral-500 dark:text-neutral-400">{repo.description || "No description provided."}</p><div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-neutral-500 dark:text-neutral-400">{repo.language && <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[#FF5500]" />{repo.language}</span>}<span className="inline-flex items-center gap-1"><Star className="h-3 w-3" />{repo.stargazers_count}</span><span className="inline-flex items-center gap-1"><GitFork className="h-3 w-3" />{repo.forks_count}</span><span>Updated {timeAgo(repo.updated_at)}</span></div></a>)}</div> : <p className="text-sm text-neutral-500">{loading ? "Loading repositories…" : "No public repositories found."}</p>}
            </div>
            <div className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900 sm:p-6">
              <div className="mb-4 flex items-center justify-between"><h3 className="flex items-center gap-2 font-bold text-neutral-900 dark:text-white"><Activity className="h-4 w-4 text-[#FF5500]" />Recent public activity</h3>{updatedAt && <span className="text-[11px] text-neutral-400">Synced {timeAgo(updatedAt.toISOString())}</span>}</div>
              {events.length ? <ul className="divide-y divide-neutral-100 dark:divide-neutral-800">{events.slice(0, 5).map(event => <li key={event.id} className="py-3 first:pt-0 last:pb-0"><div className="text-sm font-medium text-neutral-800 dark:text-neutral-200">{eventLabel(event)}</div><a href={`https://github.com/${event.repo.name}`} target="_blank" rel="noreferrer" className="mt-1 inline-block text-xs text-[#FF5500] hover:underline">{event.repo.name}</a><div className="mt-1 text-[11px] text-neutral-400">{timeAgo(event.created_at)}</div></li>)}</ul> : <p className="text-sm text-neutral-500">{loading ? "Loading activity…" : "No recent public activity."}</p>}
            </div>
          </div>
          <div className="mt-6 grid gap-6 lg:grid-cols-[.8fr_1.2fr]">
            <div className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900 sm:p-6">
              <h3 className="mb-1 font-bold text-neutral-900 dark:text-white">Contribution snapshot</h3>
              <p className="mb-5 text-xs text-neutral-500 dark:text-neutral-400">Recent public activity returned by GitHub.</p>
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-xl bg-neutral-50 p-3 dark:bg-neutral-800/70"><div className="text-xl font-black text-neutral-900 dark:text-white">{commitCount}</div><div className="text-[11px] text-neutral-500 dark:text-neutral-400">Commits</div></div>
                <div className="rounded-xl bg-neutral-50 p-3 dark:bg-neutral-800/70"><div className="text-xl font-black text-neutral-900 dark:text-white">{activeDays}</div><div className="text-[11px] text-neutral-500 dark:text-neutral-400">Active days</div></div>
                <div className="rounded-xl bg-neutral-50 p-3 dark:bg-neutral-800/70"><div className="text-xl font-black text-neutral-900 dark:text-white">{pullRequests + issues}</div><div className="text-[11px] text-neutral-500 dark:text-neutral-400">PRs + issues</div></div>
              </div>
              <p className="mt-4 text-[11px] leading-5 text-neutral-400">GitHub’s public events feed is limited, so this snapshot doesn’t include private work or every contribution.</p>
            </div>
            <div className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900 sm:p-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold text-neutral-900 dark:text-white">Contribution calendar</h3><a href={`https://github.com/${username}`} target="_blank" rel="noreferrer" className="text-xs font-semibold text-[#FF5500]">View GitHub profile ↗</a></div>
              {contributionData?.contributions?.length ? <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-neutral-50 p-4 dark:border-neutral-700 dark:bg-[#0d1117]">
                <div className="mb-3 flex min-w-max items-center justify-between gap-4 text-xs text-neutral-500 dark:text-neutral-400"><span>{contributionData.total?.lastYear ?? contributionDays.reduce((sum, day) => sum + day.count, 0)} contributions in the last year</span><span>Public activity · data refreshes about hourly</span></div>
                <div className="flex min-w-max gap-2.5">
                  <div className="grid grid-rows-7 gap-1 pt-0.5 text-[9px] leading-[10px] text-neutral-400"><span />Mon<span />Wed<span />Fri<span /></div>
                  <div>
                    <div className="relative mb-1 h-3 text-[9px] text-neutral-400" style={{ width: `${contributionWeeks * 14 - 4}px` }}>{monthLabels.map((month) => <span key={`${month.label}-${month.week}`} className="absolute" style={{ left: `${month.week * 14}px` }}>{month.label}</span>)}</div>
                    <div className="grid grid-flow-col grid-rows-7 auto-cols-[10px] gap-1" role="img" aria-label={`${username}'s GitHub contributions over the past year`}>
                      {Array.from({ length: contributionStartOffset }, (_, index) => <span key={`empty-${index}`} aria-hidden="true" />)}
                      {contributionDays.map((day) => <span key={day.date} title={`${day.count} contribution${day.count === 1 ? "" : "s"} on ${day.date}`} aria-label={`${day.count} contributions on ${day.date}`} className={`h-[10px] w-[10px] rounded-[2px] ${["bg-[#ebedf0] dark:bg-[#161b22]", "bg-[#9be9a8] dark:bg-[#0e4429]", "bg-[#40c463] dark:bg-[#006d32]", "bg-[#30a14e] dark:bg-[#26a641]", "bg-[#216e39] dark:bg-[#39d353]"][day.level]}`} />)}
                    </div>
                  </div>
                </div>
                <div className="mt-3 flex min-w-max items-center justify-end gap-1.5 text-[10px] text-neutral-400"><span>Less</span>{["bg-[#ebedf0] dark:bg-[#161b22]", "bg-[#9be9a8] dark:bg-[#0e4429]", "bg-[#40c463] dark:bg-[#006d32]", "bg-[#30a14e] dark:bg-[#26a641]", "bg-[#216e39] dark:bg-[#39d353]"].map((color) => <span key={color} className={`h-[10px] w-[10px] rounded-[2px] ${color}`} />)}<span>More</span></div>
              </div> : <div className="flex min-h-28 items-center justify-center rounded-xl border border-dashed border-neutral-300 text-sm text-neutral-500 dark:border-neutral-700">{loading ? "Loading contribution chart…" : <>Chart unavailable. <a href={`https://github.com/${username}`} target="_blank" rel="noreferrer" className="ml-1 font-semibold text-[#FF5500]">View on GitHub ↗</a></>}</div>}
            </div>
          </div>
        </>}
      </div>
    </section>
  );
}
