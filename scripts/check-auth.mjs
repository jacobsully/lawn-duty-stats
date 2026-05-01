import { loadEnv, readConfig } from './env.mjs';

await loadEnv();
const config = readConfig();

console.log(`LEAGUE_ID: ${config.leagueId}`);
console.log(`CURRENT_SEASON: ${config.currentSeason}`);
console.log(`ESPN_API_HOST: ${config.apiHost}`);
console.log(`SWID loaded: ${config.swid ? `yes (${config.swid.length} chars)` : 'no'}`);
console.log(`ESPN_S2 loaded: ${config.espnS2 ? `yes (${config.espnS2.length} chars)` : 'no'}`);

const url = new URL(`https://${config.apiHost}/apis/v3/games/ffl/seasons/${config.currentSeason}/segments/0/leagues/${config.leagueId}`);
url.searchParams.append('view', 'mTeam');
url.searchParams.append('view', 'mSettings');
url.searchParams.append('view', 'mStatus');

const response = await fetch(url, {
  headers: {
    Accept: 'application/json',
    Cookie: cookieHeader(),
    'User-Agent': 'Mozilla/5.0 espn-fantasy-history-dashboard'
  },
  redirect: 'manual'
});

console.log(`HTTP status: ${response.status}`);
console.log(`Content-Type: ${response.headers.get('content-type') || 'none'}`);
console.log(`Redirect Location: ${response.headers.get('location') || 'none'}`);

if (response.ok && (response.headers.get('content-type') || '').includes('json')) {
  const league = await response.json();
  console.log(`League response: ok`);
  console.log(`League name: ${league.settings?.name || league.name || 'unknown'}`);
  console.log(`Teams: ${league.teams?.length || 0}`);
} else if (response.status >= 300 && response.status < 400) {
  console.log('Result: ESPN redirected the request. That almost always means the cookies are not valid for this league/session.');
} else {
  const preview = await response.text();
  console.log(`Body preview: ${preview.slice(0, 160).replace(/\s+/g, ' ')}`);
}

function cookieHeader() {
  const parts = [];
  if (config.espnS2) parts.push(`espn_s2=${config.espnS2}`);
  if (config.swid) parts.push(`SWID=${config.swid}`);
  return parts.join('; ');
}
