import { readFile } from 'node:fs/promises';
import path from 'node:path';

export async function loadEnv(cwd = process.cwd()) {
  const envPath = path.join(cwd, '.env');
  try {
    const raw = await readFile(envPath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const match = trimmed.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
      if (!match) continue;
      const [, key, value] = match;
      if (process.env[key] === undefined) {
        process.env[key] = value.replace(/^['"]|['"]$/g, '');
      }
    }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

export function readConfig() {
  const leagueId = process.env.LEAGUE_ID || '413778105';
  const currentSeason = Number(process.env.CURRENT_SEASON || new Date().getFullYear());
  const startSeason = process.env.START_SEASON ? Number(process.env.START_SEASON) : null;
  const delayMs = Number(process.env.FETCH_DELAY_MS || 250);
  const forceRefetch = process.env.FORCE_REFETCH === '1';
  const apiHost = process.env.ESPN_API_HOST || 'lm-api-reads.fantasy.espn.com';
  const espnS2 = process.env.ESPN_S2 || process.env.espn_s2 || '';
  const swid = process.env.SWID || '';

  return { leagueId, currentSeason, startSeason, delayMs, forceRefetch, apiHost, espnS2, swid };
}
