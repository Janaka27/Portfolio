const username = "Janaka27";

type GitHubContributionResponse = {
  data?: {
    user?: {
      repositories: { totalCount: number };
      followers: { totalCount: number };
      following: { totalCount: number };
      contributionsCollection?: {
        restrictedContributionsCount: number;
        totalCommitContributions: number;
        totalIssueContributions: number;
        totalPullRequestContributions: number;
        contributionCalendar: {
          totalContributions: number;
          colors: string[];
          weeks: {
            contributionDays: {
              date: string;
              contributionCount: number;
              contributionLevel: string;
              color: string;
            }[];
          }[];
        };
      };
    };
  };
  errors?: { message: string }[];
};

type GitHubAuthenticatedUser = {
  public_repos?: number;
  owned_private_repos?: number;
};

const levelByContribution: Record<string, number> = {
  NONE: 0,
  FIRST_QUARTILE: 1,
  SECOND_QUARTILE: 2,
  THIRD_QUARTILE: 3,
  FOURTH_QUARTILE: 4,
};

export async function GET(request: Request) {
  const token = process.env.GITHUB_TOKEN;
  if (!token) {
    return Response.json({ error: "GITHUB_TOKEN is not configured" }, { status: 503 });
  }

  const requestedYear = new URL(request.url).searchParams.get("year");
  const year = Number(requestedYear);
  if (!Number.isInteger(year) || year < 2008 || year > new Date().getFullYear()) {
    return Response.json({ error: "Invalid contribution year" }, { status: 400 });
  }

  const query = `query ContributionCalendar($login: String!, $from: DateTime!, $to: DateTime!) {
    user(login: $login) {
      repositories(ownerAffiliations: OWNER, privacy: PUBLIC, first: 1) { totalCount }
      followers { totalCount }
      following { totalCount }
      contributionsCollection(from: $from, to: $to) {
        restrictedContributionsCount
        totalCommitContributions
        totalIssueContributions
        totalPullRequestContributions
        contributionCalendar {
          totalContributions
          colors
          weeks {
            contributionDays { date contributionCount contributionLevel color }
          }
        }
      }
    }
  }`;

  try {
    const response = await fetch("https://api.github.com/graphql", {
      method: "POST",
      cache: "no-store",
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        query,
        variables: {
          login: username,
          from: `${year}-01-01T00:00:00Z`,
          to: `${year}-12-31T23:59:59Z`,
        },
      }),
    });

    if (!response.ok) {
      return Response.json({ error: "GitHub contribution request failed" }, { status: 502 });
    }

    const result = await response.json() as GitHubContributionResponse;
    const collection = result.data?.user?.contributionsCollection;
    if (!collection || result.errors?.length) {
      return Response.json({ error: "GitHub did not return contribution data" }, { status: 502 });
    }

    const calendar = collection.contributionCalendar;
    let repositoryCount = result.data?.user?.repositories.totalCount ?? 0;
    let fullRepositoryCount = false;
    try {
      const authenticatedUserResponse = await fetch("https://api.github.com/user", {
        cache: "no-store",
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: `Bearer ${token}`,
          "X-GitHub-Api-Version": "2022-11-28",
        },
      });
      if (authenticatedUserResponse.ok) {
        const authenticatedUser = await authenticatedUserResponse.json() as GitHubAuthenticatedUser;
        if (typeof authenticatedUser.public_repos === "number" && typeof authenticatedUser.owned_private_repos === "number") {
          repositoryCount = authenticatedUser.public_repos + authenticatedUser.owned_private_repos;
          fullRepositoryCount = true;
        }
      }
    } catch {
      // Keep the public repository count from GraphQL if authenticated user stats fail.
    }

    return Response.json({
      profile: {
        repositories: repositoryCount,
        fullRepositoryCount,
        followers: result.data?.user?.followers.totalCount ?? 0,
        following: result.data?.user?.following.totalCount ?? 0,
      },
      total: { [year]: calendar.totalContributions },
      restrictedContributionsCount: collection.restrictedContributionsCount,
      totalCommitContributions: collection.totalCommitContributions,
      totalIssueContributions: collection.totalIssueContributions,
      totalPullRequestContributions: collection.totalPullRequestContributions,
      colors: calendar.colors,
      source: "authenticated",
      contributions: calendar.weeks.flatMap((week) => week.contributionDays)
        .filter((day) => day.date.startsWith(`${year}-`))
        .map((day) => ({
        date: day.date,
        count: day.contributionCount,
        level: levelByContribution[day.contributionLevel] ?? 0,
        color: day.color,
      })),
    });
  } catch {
    return Response.json({ error: "GitHub contribution request failed" }, { status: 502 });
  }
}
