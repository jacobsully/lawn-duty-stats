const state = {
  data: null,
  season: 'all',
  team: 'all',
  leaderboard: 'all-wins'
};

const els = {
  leagueName: document.querySelector('#leagueName'),
  meta: document.querySelector('#meta'),
  seasonFilter: document.querySelector('#seasonFilter'),
  teamFilter: document.querySelector('#teamFilter'),
  leaderboardFilter: document.querySelector('#leaderboardFilter'),
  kpis: document.querySelector('#kpis'),
  leaderboardTitle: document.querySelector('#leaderboardTitle'),
  leaderboardHint: document.querySelector('#leaderboardHint'),
  leaderboardTable: document.querySelector('#leaderboardTable'),
  barChart: document.querySelector('#barChart'),
  seasonSummary: document.querySelector('#seasonSummary'),
  seasonTable: document.querySelector('#seasonTable'),
  h2hTable: document.querySelector('#h2hTable'),
  luckSummary: document.querySelector('#luckSummary'),
  luckTable: document.querySelector('#luckTable'),
  records: document.querySelector('#records')
};

init();

async function init() {
  try {
    const response = await fetch('./data/league.json', { cache: 'no-store' });
    if (!response.ok) throw new Error('No generated data');
    state.data = await response.json();
  } catch {
    showEmpty();
    return;
  }

  if (!state.data.seasons?.length) {
    showEmpty();
    return;
  }

  bindControls();
  render();
}

function bindControls() {
  const seasons = [...state.data.seasons].sort((a, b) => b.seasonId - a.seasonId);
  const people = [...(state.data.people || state.data.teams)].sort((a, b) => a.personName.localeCompare(b.personName));

  els.seasonFilter.innerHTML = [
    option('all', 'All seasons'),
    ...seasons.map((season) => option(season.seasonId, season.seasonId))
  ].join('');

  els.teamFilter.innerHTML = [
    option('all', 'All people'),
    ...people.map((person) => option(person.personId, person.personName))
  ].join('');

  els.leaderboardFilter.innerHTML = state.data.leaderboards
    .map((leaderboard) => option(leaderboard.id, leaderboard.title))
    .join('');

  for (const [element, key] of [
    [els.seasonFilter, 'season'],
    [els.teamFilter, 'team'],
    [els.leaderboardFilter, 'leaderboard']
  ]) {
    element.addEventListener('change', () => {
      state[key] = element.value;
      render();
    });
  }
}

function render() {
  const seasonName = state.data.seasons.at(-1)?.name || 'League History';
  els.leagueName.textContent = seasonName;
  els.meta.textContent = `${state.data.meta.seasonsCovered.length} seasons | updated ${formatDate(state.data.meta.generatedAt)}`;
  renderKpis();
  renderLeaderboard();
  renderBars();
  renderSeasonTable();
  renderHeadToHead();
  renderLuck();
  renderRecords();
}

function renderKpis() {
  const rows = filteredSeasonStats();
  const games = sum(rows, 'games');
  const points = sum(rows, 'pointsFor');
  const bestWeek = state.data.records.highestSingleWeek?.filter(filterRow)[0];
  const bestSeason = [...rows].sort((a, b) => b.pointsFor - a.pointsFor)[0];
  els.kpis.innerHTML = [
    kpi('Seasons', unique(rows.map((row) => row.seasonId)).length),
    kpi('Matchups', filteredMatchups().length),
    kpi('Points Scored', formatNumber(points)),
    kpi('Best Week', bestWeek ? `${bestWeek.points} · ${bestWeek.teamName}` : 'n/a'),
    kpi('Games Logged', formatNumber(games)),
    kpi('Best Season', bestSeason ? `${bestSeason.pointsFor} · ${bestSeason.teamName}` : 'n/a'),
    kpi('Roster Snapshots', formatNumber(filteredRosters().length))
  ].join('');
}

function renderLeaderboard() {
  const definition = state.data.leaderboards.find((item) => item.id === state.leaderboard) || state.data.leaderboards[0];
  const sourceRows = definition.id === 'luck' ? calculateLuckRows() : resolveSource(definition.source);
  const rows = sourceRows
    .filter(definition.id === 'luck' ? personMatches : filterRow)
    .sort((a, b) => compareByMetric(a, b, definition.metric, definition.direction))
    .slice(0, 25);
  els.leaderboardTitle.textContent = definition.title;
  els.leaderboardHint.textContent = `${rows.length} rows`;

  const columns = inferColumns(rows, definition.metric);
  renderTable(els.leaderboardTable, rows, columns);
}

function renderBars() {
  const rows = [...state.data.allTime]
    .filter(filterRow)
    .sort((a, b) => b.pointsFor - a.pointsFor)
    .slice(0, 12);
  const max = Math.max(1, ...rows.map((row) => row.pointsFor));
  els.barChart.innerHTML = rows.map((row) => `
    <div class="barRow">
      <b title="${escapeHtml(row.teamName)}">${escapeHtml(shortName(row.teamName))}</b>
      <div class="barTrack"><div class="barFill" style="width:${(row.pointsFor / max) * 100}%"></div></div>
      <span class="num">${formatNumber(row.pointsFor)}</span>
    </div>
  `).join('');
}

function renderSeasonTable() {
  const rows = filteredSeasonStats()
    .filter((row) => row.games > 0)
    .sort((a, b) => b.seasonId - a.seasonId || b.wins - a.wins);
  els.seasonSummary.textContent = `${rows.length} team seasons`;
  renderTable(els.seasonTable, rows.slice(0, 80), [
    ['seasonId', 'Season'],
    ['teamName', 'Person'],
    ['wins', 'W', 'num'],
    ['losses', 'L', 'num'],
    ['winPct', 'Win %', 'num', percent],
    ['pointsFor', 'PF', 'num', formatNumber],
    ['pointsAgainst', 'PA', 'num', formatNumber],
    ['pointDiff', 'Diff', 'num', formatNumber]
  ]);
}

function renderHeadToHead() {
  const rows = state.data.headToHead
    .filter((row) => state.team === 'all' || row.personAId === state.team || row.personBId === state.team)
    .sort((a, b) => b.teamAWinPct - a.teamAWinPct || b.games - a.games || Math.abs(b.pointDiff) - Math.abs(a.pointDiff))
    .slice(0, 30);
  renderTable(els.h2hTable, rows, [
    ['teamAName', 'Person A'],
    ['teamAWins', 'A wins', 'num'],
    ['teamBName', 'Person B'],
    ['teamBWins', 'B wins', 'num'],
    ['teamAWinPct', 'Win %', 'num', percent],
    ['games', 'Games', 'num'],
    ['pointDiff', 'Diff', 'num', formatNumber]
  ]);
}

function renderLuck() {
  const rows = calculateLuckRows().filter(personMatches);
  els.luckSummary.textContent = '';
  renderTable(els.luckTable, rows, [
    ['teamName', 'Person'],
    ['luckyWins', 'Lucky Wins', 'num', formatSigned],
    ['luckyBreaks', 'Bottom-5 wins', 'num'],
    ['unluckyLosses', 'Top-5 losses', 'num'],
    ['ultraLuckyWins', 'Ultra-lucky wins', 'num'],
    ['ultraUnluckyLosses', 'Ultra-unlucky losses', 'num'],
    ['luckPerWeek', 'Per week', 'num', formatSigned],
    ['weeks', 'Weeks', 'num']
  ]);
}

function renderRecords() {
  const weeklyScores = filteredWeeklyScores();
  const highs = [...weeklyScores].sort((a, b) => b.points - a.points).slice(0, 5);
  const lows = [...weeklyScores].filter((row) => row.points > 0).sort((a, b) => a.points - b.points).slice(0, 5);
  const blowouts = filteredMatchups().sort((a, b) => b.margin - a.margin).slice(0, 5);
  els.records.innerHTML = [
    recordList('Highest weekly scores', highs, (row) => `<b>${escapeHtml(row.teamName)}</b> scored ${row.points} in ${row.seasonId}, week ${row.week}`),
    recordList('Lowest weekly scores', lows, (row) => `<b>${escapeHtml(row.teamName)}</b> scored ${row.points} in ${row.seasonId}, week ${row.week}`),
    recordList('Biggest blowouts', blowouts, (row) => blowoutLabel(row))
  ].join('');
}

function filteredSeasonStats() {
  return state.data.seasonStats.filter(filterRow);
}

function filteredMatchups() {
  return state.data.matchups.filter(filterRow);
}

function filteredWeeklyScores() {
  return filteredMatchups().flatMap((game) => [
    {
      seasonId: game.seasonId,
      week: game.week,
      personId: game.homePersonId,
      teamName: game.homeTeamName,
      points: game.homePoints
    },
    {
      seasonId: game.seasonId,
      week: game.week,
      personId: game.awayPersonId,
      teamName: game.awayTeamName,
      points: game.awayPoints
    }
  ]).filter(personMatches);
}

function filteredRosters() {
  return state.data.rosterSnapshots.filter(filterRow);
}

function calculateLuckRows() {
  const byWeek = new Map();
  for (const game of seasonFilteredMatchups()) {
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

  const byPerson = new Map();
  for (const weekRows of byWeek.values()) {
    const ranked = [...weekRows].sort((a, b) => b.points - a.points);
    const topCutoff = Math.min(5, Math.ceil(ranked.length / 2));
    const bottomCutoff = Math.max(ranked.length - 4, Math.floor(ranked.length / 2) + 1);
    ranked.forEach((row, index) => {
      const rank = index + 1;
      const secondHighestRank = Math.min(2, ranked.length);
      const secondLowestRank = Math.max(ranked.length - 1, 1);
      const delta = rank >= bottomCutoff && row.won ? 1 : rank <= topCutoff && row.lost ? -1 : 0;
      const aggregate = byPerson.get(row.personId) || {
        personId: row.personId,
        teamName: row.teamName,
        luckyWins: 0,
        luckyBreaks: 0,
        unluckyLosses: 0,
        ultraLuckyWins: 0,
        ultraUnluckyLosses: 0,
        weeks: 0
      };
      aggregate.weeks += 1;
      aggregate.luckyWins += delta;
      if (delta === 1) aggregate.luckyBreaks += 1;
      if (delta === -1) aggregate.unluckyLosses += 1;
      if (rank === secondLowestRank && row.won) aggregate.ultraLuckyWins += 1;
      if (rank === secondHighestRank && row.lost) aggregate.ultraUnluckyLosses += 1;
      byPerson.set(row.personId, aggregate);
    });
  }

  return [...byPerson.values()]
    .map((row) => ({
      ...row,
      luckPerWeek: row.weeks ? row.luckyWins / row.weeks : 0
    }))
    .sort((a, b) => b.luckyWins - a.luckyWins || b.luckyBreaks - a.luckyBreaks);
}

function seasonFilteredMatchups() {
  return state.data.matchups.filter((row) => state.season === 'all' || Number(row.seasonId) === Number(state.season));
}

function filterRow(row) {
  const seasonOk = state.season === 'all' || Number(row.seasonId) === Number(state.season);
  return seasonOk && personMatches(row);
}

function personMatches(row) {
  const personId = state.team;
  return state.team === 'all' ||
    row.personId === personId ||
    row.homePersonId === personId ||
    row.awayPersonId === personId ||
    row.personAId === personId ||
    row.personBId === personId;
}

function resolveSource(source) {
  return source.split('.').reduce((value, part) => value?.[part], state.data) || [];
}

function inferColumns(rows, metric) {
  const first = rows[0] || {};
  if ('teamName' in first && 'seasonId' in first && 'wins' in first) {
    return [
      ['seasonId', 'Season'],
      ['teamName', 'Person'],
      [metric, label(metric), 'num', formatter(metric)],
      ['wins', 'W', 'num'],
      ['losses', 'L', 'num'],
      ['pointsFor', 'PF', 'num', formatNumber]
    ];
  }
  if ('luckyWins' in first) {
    return [
      ['teamName', 'Person'],
      [metric, label(metric), 'num', formatSigned],
      ['luckyBreaks', 'Bottom-5 wins', 'num'],
      ['unluckyLosses', 'Top-5 losses', 'num'],
      ['ultraLuckyWins', 'Ultra-lucky', 'num'],
      ['ultraUnluckyLosses', 'Ultra-unlucky', 'num'],
      ['luckPerWeek', 'Per week', 'num', formatSigned]
    ];
  }
  if ('homeTeamName' in first) {
    return [
      ['seasonId', 'Season'],
      ['week', 'Week', 'num'],
      ['homeTeamName', 'Home'],
      ['homePoints', 'Pts', 'num', formatNumber],
      ['awayTeamName', 'Away'],
      ['awayPoints', 'Pts', 'num', formatNumber],
      [metric, label(metric), 'num', formatter(metric)]
    ];
  }
  return [
    ['teamName', 'Person'],
    [metric, label(metric), 'num', formatter(metric)],
    ['wins', 'W', 'num'],
    ['losses', 'L', 'num'],
    ['winPct', 'Win %', 'num', percent],
    ['pointsFor', 'PF', 'num', formatNumber],
    ['pointsAgainst', 'PA', 'num', formatNumber]
  ];
}

function renderTable(table, rows, columns) {
  table.innerHTML = `
    <thead><tr>${columns.map(([, title, cls]) => `<th class="${cls || ''}">${title}</th>`).join('')}</tr></thead>
    <tbody>
      ${rows.length ? rows.map((row) => `
        <tr>${columns.map(([key,, cls, format = identity]) => `<td class="${cls || ''}">${escapeHtml(format(row[key], row))}</td>`).join('')}</tr>
      `).join('') : `<tr><td colspan="${columns.length}">No rows match the current filters.</td></tr>`}
    </tbody>
  `;
}

function recordList(title, rows, renderItem) {
  return `
    <div class="recordList">
      <h3>${title}</h3>
      <ol>${rows.length ? rows.map((row) => `<li>${renderItem(row)}</li>`).join('') : '<li>No rows match the current filters.</li>'}</ol>
    </div>
  `;
}

function blowoutLabel(row) {
  const homeWon = row.winnerPersonId === row.homePersonId;
  const winner = homeWon ? row.homeTeamName : row.awayTeamName;
  const loser = homeWon ? row.awayTeamName : row.homeTeamName;
  const winnerPoints = homeWon ? row.homePoints : row.awayPoints;
  const loserPoints = homeWon ? row.awayPoints : row.homePoints;
  return `<b>${escapeHtml(winner)}</b> beat <b>${escapeHtml(loser)}</b> ${formatNumber(winnerPoints)}-${formatNumber(loserPoints)} in ${row.seasonId}, week ${row.week} (${formatNumber(row.margin)} points)`;
}

function option(value, label) {
  return `<option value="${value}">${escapeHtml(label)}</option>`;
}

function kpi(label, value) {
  return `<div class="kpi"><span>${label}</span><strong>${escapeHtml(value)}</strong></div>`;
}

function compareByMetric(a, b, metric, direction) {
  const left = Number(a[metric] || 0);
  const right = Number(b[metric] || 0);
  return direction === 'asc' ? left - right : right - left;
}

function label(key) {
  return key.replace(/([A-Z])/g, ' $1').replace(/^./, (letter) => letter.toUpperCase());
}

function formatter(key) {
  if (key.toLowerCase().includes('pct')) return percent;
  return formatNumber;
}

function formatDate(value) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(value));
}

function formatNumber(value) {
  if (value === null || value === undefined || value === '') return '';
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(Number(value));
}

function formatSigned(value) {
  const number = Number(value || 0);
  const formatted = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(number);
  return number > 0 ? `+${formatted}` : formatted;
}

function percent(value) {
  return `${(Number(value || 0) * 100).toFixed(1)}%`;
}

function sum(rows, key) {
  return rows.reduce((total, row) => total + Number(row[key] || 0), 0);
}

function unique(items) {
  return [...new Set(items)];
}

function shortName(name) {
  return name.length > 24 ? `${name.slice(0, 21)}...` : name;
}

function identity(value) {
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  return value ?? '';
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function showEmpty() {
  document.querySelector('main').innerHTML = document.querySelector('#emptyState').innerHTML;
  els.leagueName.textContent = 'League History';
  els.meta.textContent = 'waiting for ESPN data';
}
