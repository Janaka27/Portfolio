"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowUpRight, RefreshCw } from "lucide-react";

const username = "Janaka27";
const refreshEvery = 15 * 60 * 1000;
const contributionYear = new Date().getFullYear();

type Profile = { repositories: number; fullRepositoryCount?: boolean; followers: number; following: number };
type Event = { id: string; type: string; created_at: string };
type ContributionDay = { date: string; count: number; level: 0 | 1 | 2 | 3 | 4 };
type ContributionResponse = {
  profile?: Profile;
  total?: Record<string, number>;
  totalCommitContributions?: number;
  totalIssueContributions?: number;
  totalPullRequestContributions?: number;
  contributions?: ContributionDay[];
  restrictedContributionsCount?: number;
  source?: "authenticated" | "public";
};

export function GitHubActivity() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [events, setEvents] = useState<Event[]>([]);
  const [contributionData, setContributionData] = useState<ContributionResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const commitCount = contributionData?.source === "authenticated" ? contributionData.totalCommitContributions : null;
  const pullRequestAndIssueCount = contributionData?.source === "authenticated"
    ? (contributionData.totalPullRequestContributions ?? 0) + (contributionData.totalIssueContributions ?? 0)
    : null;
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
  const refresh = useCallback(async (signal?: AbortSignal) => {
    let hasData = false;
    try {
      const headers = { Accept: "application/vnd.github+json" };
      const [profileResult, eventsResult] = await Promise.allSettled([
        fetch(`https://api.github.com/users/${username}`, { headers, signal }),
        fetch(`https://api.github.com/users/${username}/events/public?per_page=30`, { headers, signal }),
      ]);
      if (profileResult.status === "fulfilled" && profileResult.value.ok) {
        try {
          const publicProfile = await profileResult.value.json();
          setProfile({ repositories: publicProfile.public_repos, fullRepositoryCount: false, followers: publicProfile.followers, following: publicProfile.following });
          hasData = true;
        } catch {
          // Keep the other GitHub panels available if profile JSON is invalid.
        }
      }
      if (eventsResult.status === "fulfilled" && eventsResult.value.ok) {
        try {
          setEvents(await eventsResult.value.json());
          hasData = true;
        } catch {
          // Events are optional; the contribution endpoint can still succeed.
        }
      }

      try {
        const authenticatedRes = await fetch(`/api/github/contributions?year=${contributionYear}`, { signal });
        if (authenticatedRes.ok) {
          const authenticatedData = await authenticatedRes.json();
          if (Array.isArray(authenticatedData.contributions)) {
            setContributionData({ ...authenticatedData, source: "authenticated" });
            if (authenticatedData.profile) setProfile(authenticatedData.profile);
            hasData = true;
          }
        } else {
          const publicRes = await fetch(`https://github-contributions-api.jogruber.de/v4/${username}?y=${contributionYear}`, { signal });
          if (publicRes.ok) {
            const publicData = await publicRes.json();
            if (Array.isArray(publicData.contributions)) {
              setContributionData({ ...publicData, source: "public" });
              hasData = true;
            }
          }
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
      }
      if (!signal?.aborted) setError(!hasData);
    } finally {
      if (!signal?.aborted) setLoading(false);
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
            {[[profile?.fullRepositoryCount ? "Repositories" : "Public repositories", profile?.repositories], ["Followers", profile?.followers], ["Following", profile?.following], ["Recent updates", events.length || null]].map(([label, value]) => <div key={label} className="flex min-h-[108px] flex-col justify-center rounded-2xl border border-neutral-200 bg-white px-4 py-4 dark:border-neutral-800 dark:bg-neutral-900"><div className="text-2xl font-black text-neutral-900 dark:text-white">{value ?? "—"}</div><div className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">{label}</div></div>)}
          </div>
          <div className="mt-6 grid items-stretch gap-6 lg:grid-cols-[minmax(360px,1fr)_minmax(0,1.6fr)]">
            <div className="h-full rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900 sm:p-6">
              <h3 className="mb-1 font-bold text-neutral-900 dark:text-white">Contribution snapshot</h3>
              <p className="mb-5 text-xs text-neutral-500 dark:text-neutral-400">Full-year contribution counts for {contributionYear}.</p>
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-xl bg-neutral-50 p-3 dark:bg-neutral-800/70"><div className="text-xl font-black text-neutral-900 dark:text-white">{commitCount ?? "—"}</div><div className="text-[11px] text-neutral-500 dark:text-neutral-400">Commits</div></div>
                <div className="rounded-xl bg-neutral-50 p-3 dark:bg-neutral-800/70"><div className="text-xl font-black text-neutral-900 dark:text-white">{activeDays}</div><div className="text-[11px] text-neutral-500 dark:text-neutral-400">Active days</div></div>
                <div className="rounded-xl bg-neutral-50 p-3 dark:bg-neutral-800/70"><div className="text-xl font-black text-neutral-900 dark:text-white">{pullRequestAndIssueCount ?? "—"}</div><div className="text-[11px] text-neutral-500 dark:text-neutral-400">PRs + issues</div></div>
              </div>
              {contributionData?.source !== "authenticated" && <p className="mt-4 text-[11px] leading-5 text-neutral-400">Add the server-side GitHub token with read:user access to show full-year commit, PR, and issue counts.</p>}
            </div>
            <div className="h-full rounded-2xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900 sm:p-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold text-neutral-900 dark:text-white">Contribution calendar</h3><a href={`https://github.com/${username}`} target="_blank" rel="noreferrer" className="text-xs font-semibold text-[#FF5500]">View GitHub profile ↗</a></div>
              {contributionData?.contributions?.length ? <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-neutral-50 p-4 dark:border-neutral-700 dark:bg-[#0d1117]">
                <div className="mb-3 flex min-w-max items-center justify-between gap-4 text-xs text-neutral-500 dark:text-neutral-400"><span>{contributionData.total?.[String(contributionYear)] ?? contributionDays.reduce((sum, day) => sum + day.count, 0)} contributions in {contributionYear}</span><span>{contributionData.source === "authenticated" ? contributionData.restrictedContributionsCount ? `${contributionData.restrictedContributionsCount} restricted contributions included` : "No restricted contributions returned" : "Public contributions · data refreshes about hourly"}</span></div>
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
              {contributionData?.source === "authenticated" && !contributionData.restrictedContributionsCount && <p className="mt-3 text-xs text-neutral-500 dark:text-neutral-400">Private contributions are not being shared. Enable them under GitHub profile → Contribution settings → Private contributions.</p>}
            </div>
          </div>
        </>}
      </div>
    </section>
  );
}
