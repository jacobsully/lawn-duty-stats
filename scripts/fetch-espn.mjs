import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { loadEnv, readConfig } from './env.mjs';

await loadEnv();

const config = readConfig();
const rawRoot = path.resolve('raw/espn');
const seasonViews = [
  'mSettings',
  'mTeam',
  'mRoster',
  'mStandings',
  'mStatus',
  'mMatchup',
  'mMatchupScore',
  'mDraftDetail',
  'kona_player_info'
];
const weekViews = ['mMatchup', 'mMatchupScore', 'mBoxscore', 'mRoster', 'mTeam'];

if (!config.espnS2 || !config.swid) {
  console.warn('No ESPN_S2/SWID cookies found. Public leagues may work, but private leagues will redirect or fail.');
}

const seasons = config.startSeason
  ? range(config.startSeason, config.currentSeason)
  : range(config.currentSeason, 2000).reverse();

const fetched = [];
for (const seasonId of seasons) {
  const seasonDir = path.join(rawRoot, String(seasonId));
  const leagueFile = path.join(seasonDir, 'league.json');
  let league;
  try {
    league = await cachedJson(leagueFile, () => fetchLeague(seasonId, seasonViews));
  } catch (error) {
    if (!config.startSeason && fetched.length === 0) {
      console.log(`Skipping ${seasonId}: ${error.message}`);
      continue;
    }
    if (!config.startSeason) break;
    throw error;
  }

  if (!league?.id && !league?.settings) {
    console.log(`Skipping ${seasonId}: no league payload`);
    continue;
  }

  const weeks = inferWeekCount(league);
  console.log(`Fetched season ${seasonId}; pulling ${weeks} scoring periods`);
  await mkdir(path.join(seasonDir, 'weeks'), { recursive: true });
  for (let week = 1; week <= weeks; week += 1) {
    const weekFile = path.join(seasonDir, 'weeks', `${String(week).padStart(2, '0')}.json`);
    await cachedJson(weekFile, () => fetchLeague(seasonId, weekViews, { scoringPeriodId: week }));
    await sleep(config.delayMs);
  }
  fetched.push(seasonId);
}

console.log(`Done. Seasons available: ${fetched.join(', ') || 'none'}`);

async function fetchLeague(seasonId, views, params = {}) {
  const url = new URL(`https://${config.apiHost}/apis/v3/games/ffl/seasons/${seasonId}/segments/0/leagues/${config.leagueId}`);
  for (const view of views) url.searchParams.append('view', view);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, String(value));

  const response = await fetch(url, {
    headers: {
      Accept: 'application/json',
      Cookie: cookieHeader(),
      'User-Agent': 'Mozilla/5.0 espn-fantasy-history-dashboard'
    },
    redirect: 'manual'
  });

  const contentType = response.headers.get('content-type') || '';
  if (response.status >= 300 && response.status < 400) {
    throw new Error(`ESPN redirected season ${seasonId}; check cookies or league privacy`);
  }
  if (!response.ok) {
    throw new Error(`ESPN returned ${response.status} for season ${seasonId}`);
  }
  if (!contentType.includes('json')) {
    throw new Error(`ESPN returned ${contentType || 'unknown content'} for season ${seasonId}`);
  }
  return response.json();
}

async function cachedJson(filePath, fetcher) {
  if (!config.forceRefetch && existsSync(filePath)) {
    return JSON.parse(await readFile(filePath, 'utf8'));
  }
  const data = await fetcher();
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, `${JSON.stringify(data, null, 2)}\n`);
  return data;
}

function cookieHeader() {
  const parts = [];
  if (config.espnS2) parts.push(`espn_s2=${config.espnS2}`);
  if (config.swid) parts.push(`SWID=${config.swid}`);
  return parts.join('; ');
}

function inferWeekCount(league) {
  const statusWeeks = [
    league?.status?.finalScoringPeriod,
    league?.status?.currentMatchupPeriod,
    league?.status?.latestScoringPeriod
  ].filter(Number.isFinite);
  const settingsWeeks = [
    league?.settings?.scheduleSettings?.matchupPeriodCount,
    league?.settings?.scheduleSettings?.matchupPeriodLength
  ].filter(Number.isFinite);
  const scheduledWeeks = Array.isArray(league?.schedule)
    ? Math.max(0, ...league.schedule.map((game) => Number(game.matchupPeriodId || game.scoringPeriodId || 0)))
    : 0;
  return Math.max(1, ...statusWeeks, ...settingsWeeks, scheduledWeeks);
}

function range(start, end) {
  const step = start <= end ? 1 : -1;
  const values = [];
  for (let value = start; step > 0 ? value <= end : value >= end; value += step) values.push(value);
  return values;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
