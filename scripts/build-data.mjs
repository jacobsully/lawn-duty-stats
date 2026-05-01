import { readdir, readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { loadEnv, readConfig } from './env.mjs';
import { identityForTeam, normalizeTeamName } from './person-map.mjs';

await loadEnv();
const config = readConfig();
const rawRoot = path.resolve('raw/espn');
const outFile = path.resolve('public/data/league.json');

const seasonIds = await listSeasonIds();
const seasons = [];
const peopleByKey = new Map();
const seasonStats = [];
const matchups = [];
const draftPicks = [];
const rosterSnapshots = [];

for (const seasonId of seasonIds) {
  const league = await readJson(path.join(rawRoot, String(seasonId), 'league.json'));
  const members = memberMap(league);
  const teams = (league.teams || []).map((team) => normalizeTeam(team, members, seasonId));
  const season = {
    seasonId,
    name: league.settings?.name || league.name || `League ${config.leagueId}`,
    size: teams.length,
    scoringType: league.settings?.scoringSettings?.scoringType || null,
    playoffTeamCount: league.settings?.scheduleSettings?.playoffTeamCount || null,
    weeks: inferWeekCount(league),
    teams
  };
  seasons.push(season);

  for (const team of teams) {
    const key = team.personId;
    const existing = peopleByKey.get(key) || {
      key,
      personId: team.personId,
      personName: team.personName,
      currentName: team.personName,
      teamIds: [],
      teamNames: [],
      espnManagers: [],
      seasons: []
    };
    pushUnique(existing.teamIds, team.teamId);
    pushUnique(existing.teamNames, team.name);
    for (const manager of team.managers) pushUnique(existing.espnManagers, manager);
    existing.currentName = team.personName;
    existing.seasons.push(seasonId);
    peopleByKey.set(key, existing);

    seasonStats.push(normalizeSeasonStat(team, seasonId));
    collectRosterSnapshot(rosterSnapshots, team, seasonId, 0);
  }

  for (const pick of league.draftDetail?.picks || []) {
    draftPicks.push(normalizeDraftPick(pick, seasonId, teams));
  }

  const weekPayloads = await readWeekPayloads(seasonId);
  const seenGames = new Set();
  for (const { week, payload } of weekPayloads) {
    for (const game of payload.schedule || []) {
      const matchup = normalizeMatchup(game, seasonId, week, teams);
      if (!matchup) continue;
      const key = `${matchup.seasonId}:${matchup.week}:${matchup.homeTeamId}:${matchup.awayTeamId}`;
      if (seenGames.has(key)) continue;
      seenGames.add(key);
      matchups.push(matchup);
    }
    for (const team of payload.teams || []) {
      collectRosterSnapshot(rosterSnapshots, normalizeTeam(team, members, seasonId), seasonId, week);
    }
  }
}

const data = {
  meta: {
    leagueId: config.leagueId,
    generatedAt: new Date().toISOString(),
    source: 'ESPN Fantasy Football API',
    seasonsCovered: seasonIds
  },
  seasons,
  people: [...peopleByKey.values()].sort((a, b) => a.personName.localeCompare(b.personName)),
  teams: [...peopleByKey.values()].sort((a, b) => a.personName.localeCompare(b.personName)),
  seasonStats,
  matchups: matchups.sort((a, b) => a.seasonId - b.seasonId || a.week - b.week),
  allTime: buildAllTime(seasonStats, matchups),
  records: buildRecords(seasonStats, matchups),
  headToHead: buildHeadToHead(matchups),
  luck: buildLuck(matchups),
  draftPicks,
  rosterSnapshots,
  leaderboards: leaderboardDefinitions()
};

await mkdir(path.dirname(outFile), { recursive: true });
await writeFile(outFile, `${JSON.stringify(data, null, 2)}\n`);
console.log(`Built ${outFile}`);
console.log(`${seasonStats.length} team seasons, ${matchups.length} matchups, ${draftPicks.length} draft picks`);

async function listSeasonIds() {
  if (!existsSync(rawRoot)) return [];
  const entries = await readdir(rawRoot, { withFileTypes: true });
  const seasonIds = entries
    .filter((entry) => entry.isDirectory() && /^\d{4}$/.test(entry.name))
    .map((entry) => Number(entry.name))
    .sort((a, b) => a - b);
  return seasonIds.filter((seasonId) => existsSync(path.join(rawRoot, String(seasonId), 'league.json')));
}

async function readWeekPayloads(seasonId) {
  const weeksDir = path.join(rawRoot, String(seasonId), 'weeks');
  if (!existsSync(weeksDir)) return [];
  const files = (await readdir(weeksDir)).filter((file) => file.endsWith('.json')).sort();
  return Promise.all(files.map(async (file) => ({
    week: Number(path.basename(file, '.json')),
    payload: await readJson(path.join(weeksDir, file))
  })));
}

async function readJson(filePath) {
  return JSON.parse(await readFile(filePath, 'utf8'));
}

function normalizeTeam(team, members, seasonId) {
  const record = team.record?.overall || {};
  const managers = (team.owners || [])
    .map((id) => members.get(id)?.displayName || members.get(id)?.firstName || id)
    .filter(Boolean);
  const name = normalizeTeamName([team.location, team.nickname].filter(Boolean).join(' ') || team.name || `Team ${team.id}`);
  const identity = identityForTeam(seasonId, team.id, name);
  return {
    seasonId,
    teamId: team.id,
    personId: identity.personId,
    personName: identity.personName,
    abbrev: team.abbrev || '',
    name,
    managers,
    logo: team.logo || null,
    playoffSeed: team.playoffSeed ?? null,
    finalRank: team.rankCalculatedFinal ?? team.currentProjectedRank ?? null,
    record: {
      wins: Number(record.wins || 0),
      losses: Number(record.losses || 0),
      ties: Number(record.ties || 0),
      percentage: Number(record.percentage || 0),
      pointsFor: Number(record.pointsFor ?? team.points ?? 0),
      pointsAgainst: Number(record.pointsAgainst || 0)
    },
    roster: normalizeRoster(team.roster?.entries || [])
  };
}

function normalizeSeasonStat(team, seasonId) {
  const games = team.record.wins + team.record.losses + team.record.ties;
  return {
    seasonId,
    personId: team.personId,
    personName: team.personName,
    teamKey: team.personId,
    teamId: team.teamId,
    teamName: team.personName,
    espnTeamName: team.name,
    managers: team.managers,
    wins: team.record.wins,
    losses: team.record.losses,
    ties: team.record.ties,
    games,
    winPct: games ? round((team.record.wins + team.record.ties / 2) / games, 4) : 0,
    pointsFor: round(team.record.pointsFor, 2),
    pointsAgainst: round(team.record.pointsAgainst, 2),
    avgPointsFor: games ? round(team.record.pointsFor / games, 2) : 0,
    avgPointsAgainst: games ? round(team.record.pointsAgainst / games, 2) : 0,
    pointDiff: round(team.record.pointsFor - team.record.pointsAgainst, 2),
    playoffSeed: team.playoffSeed,
    finalRank: team.finalRank
  };
}

function normalizeMatchup(game, seasonId, fallbackWeek, teams) {
  if (!game.home || !game.away) return null;
  const homeTeamId = game.home.teamId;
  const awayTeamId = game.away.teamId;
  if (!homeTeamId || !awayTeamId) return null;
  const homePoints = Number(game.home.totalPoints || 0);
  const awayPoints = Number(game.away.totalPoints || 0);
  const home = teams.find((team) => team.teamId === homeTeamId);
  const away = teams.find((team) => team.teamId === awayTeamId);
  const homePersonId = home?.personId || `team-${homeTeamId}`;
  const awayPersonId = away?.personId || `team-${awayTeamId}`;
  const winner =
    game.winner === 'HOME' ? homeTeamId :
    game.winner === 'AWAY' ? awayTeamId :
    homePoints > awayPoints ? homeTeamId :
    awayPoints > homePoints ? awayTeamId :
    null;
  return {
    seasonId,
    week: Number(game.matchupPeriodId || game.scoringPeriodId || fallbackWeek),
    matchupType: game.playoffTierType || game.matchupType || 'REGULAR',
    homeTeamId,
    homePersonId,
    homeTeamName: home?.personName || `Team ${homeTeamId}`,
    homeEspnTeamName: home?.name || `Team ${homeTeamId}`,
    homePoints: round(homePoints, 2),
    awayTeamId,
    awayPersonId,
    awayTeamName: away?.personName || `Team ${awayTeamId}`,
    awayEspnTeamName: away?.name || `Team ${awayTeamId}`,
    awayPoints: round(awayPoints, 2),
    margin: round(Math.abs(homePoints - awayPoints), 2),
    winnerTeamId: winner,
    winnerPersonId: winner === homeTeamId ? homePersonId : winner === awayTeamId ? awayPersonId : null,
    loserTeamId: winner === homeTeamId ? awayTeamId : winner === awayTeamId ? homeTeamId : null,
    loserPersonId: winner === homeTeamId ? awayPersonId : winner === awayTeamId ? homePersonId : null,
    tied: winner === null
  };
}

function normalizeRoster(entries) {
  return entries.map((entry) => {
    const player = entry.playerPoolEntry?.player || entry.player || {};
    return {
      playerId: player.id || entry.playerId || null,
      name: player.fullName || player.name || null,
      defaultPositionId: player.defaultPositionId ?? null,
      eligibleSlots: player.eligibleSlots || [],
      lineupSlotId: entry.lineupSlotId ?? null,
      acquisitionType: entry.acquisitionType || null,
      proTeamId: player.proTeamId ?? null,
      injured: Boolean(player.injured),
      totalPoints: round(player.stats?.find?.((stat) => stat.seasonId)?.appliedTotal || 0, 2)
    };
  }).filter((player) => player.name);
}

function collectRosterSnapshot(target, team, seasonId, week) {
  if (!team.roster?.length) return;
  target.push({
    seasonId,
    week,
    teamId: team.teamId,
    personId: team.personId,
    teamName: team.personName,
    espnTeamName: team.name,
    players: team.roster
  });
}

function normalizeDraftPick(pick, seasonId, teams) {
  const team = teams.find((candidate) => candidate.teamId === pick.teamId);
  return {
    seasonId,
    round: pick.roundId ?? null,
    roundPick: pick.roundPickNumber ?? null,
    overallPick: pick.overallPickNumber ?? null,
    teamId: pick.teamId ?? null,
    personId: team?.personId || null,
    teamName: team?.personName || null,
    espnTeamName: team?.name || null,
    playerId: pick.playerId ?? null,
    playerName: pick.playerName || null,
    keeper: Boolean(pick.keeper)
  };
}

function buildAllTime(rows, matchups) {
  const aggregates = new Map();
  for (const row of rows) {
    const item = aggregates.get(row.teamKey) || {
      teamKey: row.teamKey,
      personId: row.personId,
      personName: row.personName,
      teamId: row.teamId,
      teamName: row.teamName,
      managers: row.managers,
      seasons: 0,
      wins: 0,
      losses: 0,
      ties: 0,
      games: 0,
      pointsFor: 0,
      pointsAgainst: 0,
      pointDiff: 0,
      bestSeasonPoints: 0,
      bestSeason: null
    };
    item.seasons += 1;
    item.wins += row.wins;
    item.losses += row.losses;
    item.ties += row.ties;
    item.games += row.games;
    item.pointsFor += row.pointsFor;
    item.pointsAgainst += row.pointsAgainst;
    item.pointDiff += row.pointDiff;
    if (row.pointsFor > item.bestSeasonPoints) {
      item.bestSeasonPoints = row.pointsFor;
      item.bestSeason = row.seasonId;
    }
    aggregates.set(row.teamKey, item);
  }

  for (const item of aggregates.values()) {
    item.winPct = item.games ? round((item.wins + item.ties / 2) / item.games, 4) : 0;
    item.avgPointsFor = item.games ? round(item.pointsFor / item.games, 2) : 0;
    item.avgPointsAgainst = item.games ? round(item.pointsAgainst / item.games, 2) : 0;
    item.pointsFor = round(item.pointsFor, 2);
    item.pointsAgainst = round(item.pointsAgainst, 2);
    item.pointDiff = round(item.pointDiff, 2);
    item.highScoreWeeks = matchups.filter((game) =>
      (game.homePersonId === item.personId && game.homePoints > game.awayPoints) ||
      (game.awayPersonId === item.personId && game.awayPoints > game.homePoints)
    ).length;
  }
  return [...aggregates.values()];
}

function buildRecords(rows, matchups) {
  const teamWeekScores = matchups.flatMap((game) => [
    { seasonId: game.seasonId, week: game.week, teamId: game.homeTeamId, personId: game.homePersonId, teamName: game.homeTeamName, points: game.homePoints, opponent: game.awayTeamName },
    { seasonId: game.seasonId, week: game.week, teamId: game.awayTeamId, personId: game.awayPersonId, teamName: game.awayTeamName, points: game.awayPoints, opponent: game.homeTeamName }
  ]);
  return {
    highestSingleWeek: top(teamWeekScores, 'points', 10),
    lowestSingleWeek: bottom(teamWeekScores.filter((score) => score.points > 0), 'points', 10),
    biggestBlowouts: top(matchups, 'margin', 10),
    bestSeasonsByPoints: top(rows, 'pointsFor', 10),
    toughestSchedules: top(rows, 'pointsAgainst', 10),
    easiestSchedules: bottom(rows.filter((row) => row.pointsAgainst > 0), 'pointsAgainst', 10)
  };
}

function buildHeadToHead(matchups) {
  const pairs = new Map();
  for (const game of matchups) {
    if (!game.winnerPersonId) continue;
    const ids = [game.homePersonId, game.awayPersonId].sort((a, b) => a.localeCompare(b));
    const key = ids.join(':');
    const pair = pairs.get(key) || {
      key,
      teamAId: ids[0],
      teamBId: ids[1],
      personAId: ids[0],
      personBId: ids[1],
      teamAName: game.homePersonId === ids[0] ? game.homeTeamName : game.awayTeamName,
      teamBName: game.homePersonId === ids[1] ? game.homeTeamName : game.awayTeamName,
      games: 0,
      teamAWins: 0,
      teamBWins: 0,
      teamAPoints: 0,
      teamBPoints: 0
    };
    const aWasHome = game.homePersonId === ids[0];
    const aPoints = aWasHome ? game.homePoints : game.awayPoints;
    const bPoints = aWasHome ? game.awayPoints : game.homePoints;
    pair.games += 1;
    pair.teamAPoints += aPoints;
    pair.teamBPoints += bPoints;
    if (game.winnerPersonId === ids[0]) pair.teamAWins += 1;
    else if (game.winnerPersonId === ids[1]) pair.teamBWins += 1;
    pairs.set(key, pair);
  }
  return [...pairs.values()].map(orientHeadToHeadPair);
}

function orientHeadToHeadPair(pair) {
  const aLeads =
    pair.teamAWins > pair.teamBWins ||
    (pair.teamAWins === pair.teamBWins && pair.teamAPoints >= pair.teamBPoints);
  const leaderWins = aLeads ? pair.teamAWins : pair.teamBWins;
  const trailingWins = aLeads ? pair.teamBWins : pair.teamAWins;
  const leaderPoints = aLeads ? pair.teamAPoints : pair.teamBPoints;
  const trailingPoints = aLeads ? pair.teamBPoints : pair.teamAPoints;
  const games = pair.teamAWins + pair.teamBWins;
  return {
    key: pair.key,
    teamAId: aLeads ? pair.teamAId : pair.teamBId,
    teamBId: aLeads ? pair.teamBId : pair.teamAId,
    personAId: aLeads ? pair.personAId : pair.personBId,
    personBId: aLeads ? pair.personBId : pair.personAId,
    teamAName: aLeads ? pair.teamAName : pair.teamBName,
    teamBName: aLeads ? pair.teamBName : pair.teamAName,
    games,
    teamAWins: leaderWins,
    teamBWins: trailingWins,
    teamAWinPct: games ? round(leaderWins / games, 4) : 0,
    teamAPoints: round(leaderPoints, 2),
    teamBPoints: round(trailingPoints, 2),
    pointDiff: round(leaderPoints - trailingPoints, 2)
  };
}

function buildLuck(matchups) {
  const byPerson = new Map();
  const byWeek = new Map();

  for (const game of matchups) {
    if (game.homePoints === 0 && game.awayPoints === 0) continue;
    const key = `${game.seasonId}:${game.week}`;
    const rows = byWeek.get(key) || [];
    rows.push({
      seasonId: game.seasonId,
      week: game.week,
      personId: game.homePersonId,
      teamName: game.homeTeamName,
      points: game.homePoints,
      won: game.winnerPersonId === game.homePersonId,
      lost: game.loserPersonId === game.homePersonId
    });
    rows.push({
      seasonId: game.seasonId,
      week: game.week,
      personId: game.awayPersonId,
      teamName: game.awayTeamName,
      points: game.awayPoints,
      won: game.winnerPersonId === game.awayPersonId,
      lost: game.loserPersonId === game.awayPersonId
    });
    byWeek.set(key, rows);
  }

  for (const weekRows of byWeek.values()) {
    const ranked = [...weekRows].sort((a, b) => b.points - a.points);
    const topCutoff = Math.min(5, Math.ceil(ranked.length / 2));
    const bottomCutoff = Math.max(ranked.length - 4, Math.floor(ranked.length / 2) + 1);

    ranked.forEach((row, index) => {
      const rank = index + 1;
      const secondHighestRank = Math.min(2, ranked.length);
      const secondLowestRank = Math.max(ranked.length - 1, 1);
      const luckyDelta = rank >= bottomCutoff && row.won ? 1 : rank <= topCutoff && row.lost ? -1 : 0;
      const aggregate = byPerson.get(row.personId) || {
        personId: row.personId,
        teamKey: row.personId,
        teamName: row.teamName,
        luckyWins: 0,
        luckyBreaks: 0,
        unluckyLosses: 0,
        ultraLuckyWins: 0,
        ultraUnluckyLosses: 0,
        weeks: 0,
        events: []
      };
      aggregate.weeks += 1;
      if (luckyDelta === 1) aggregate.luckyBreaks += 1;
      if (luckyDelta === -1) aggregate.unluckyLosses += 1;
      if (rank === secondLowestRank && row.won) aggregate.ultraLuckyWins += 1;
      if (rank === secondHighestRank && row.lost) aggregate.ultraUnluckyLosses += 1;
      aggregate.luckyWins += luckyDelta;
      if (luckyDelta !== 0) {
        aggregate.events.push({
          seasonId: row.seasonId,
          week: row.week,
          points: row.points,
          rank,
          result: luckyDelta > 0 ? 'lucky win' : 'unlucky loss',
          delta: luckyDelta
        });
      }
      byPerson.set(row.personId, aggregate);
    });
  }

  return [...byPerson.values()]
    .map((row) => ({
      ...row,
      luckyWins: Number(row.luckyWins),
      luckPerWeek: row.weeks ? round(row.luckyWins / row.weeks, 3) : 0
    }))
    .sort((a, b) => b.luckyWins - a.luckyWins || b.luckyBreaks - a.luckyBreaks);
}

function leaderboardDefinitions() {
  return [
    { id: 'all-wins', title: 'Lifetime Wins', source: 'allTime', metric: 'wins', direction: 'desc' },
    { id: 'all-points', title: 'Lifetime Points For', source: 'allTime', metric: 'pointsFor', direction: 'desc' },
    { id: 'all-win-pct', title: 'Lifetime Win %', source: 'allTime', metric: 'winPct', direction: 'desc' },
    { id: 'season-points', title: 'Best Scoring Seasons', source: 'seasonStats', metric: 'pointsFor', direction: 'desc' },
    { id: 'points-against', title: 'Most Points Against', source: 'seasonStats', metric: 'pointsAgainst', direction: 'desc' },
    { id: 'luck', title: 'Luck-O-Meter', source: 'luck', metric: 'luckyWins', direction: 'desc' },
    { id: 'weekly-highs', title: 'Highest Weekly Scores', source: 'records.highestSingleWeek', metric: 'points', direction: 'desc' },
    { id: 'blowouts', title: 'Biggest Blowouts', source: 'records.biggestBlowouts', metric: 'margin', direction: 'desc' }
  ];
}

function memberMap(league) {
  const map = new Map();
  for (const member of league.members || []) map.set(member.id, member);
  return map;
}

function inferWeekCount(league) {
  const values = [
    league?.status?.finalScoringPeriod,
    league?.status?.currentMatchupPeriod,
    league?.status?.latestScoringPeriod,
    league?.settings?.scheduleSettings?.matchupPeriodCount,
    ...(league.schedule || []).map((game) => game.matchupPeriodId || game.scoringPeriodId)
  ].filter((value) => Number.isFinite(Number(value)));
  return Math.max(1, ...values.map(Number));
}

function pushUnique(items, item) {
  if (item && !items.includes(item)) items.push(item);
}

function top(rows, metric, count) {
  return [...rows].sort((a, b) => Number(b[metric] || 0) - Number(a[metric] || 0)).slice(0, count);
}

function bottom(rows, metric, count) {
  return [...rows].sort((a, b) => Number(a[metric] || 0) - Number(b[metric] || 0)).slice(0, count);
}

function round(value, digits = 2) {
  const number = Number(value || 0);
  const factor = 10 ** digits;
  return Math.round(number * factor) / factor;
}
