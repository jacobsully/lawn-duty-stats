import { readFile } from 'node:fs/promises';

const file = new URL('../public/data/league.json', import.meta.url);
const data = JSON.parse(await readFile(file, 'utf8'));

if (!Array.isArray(data.seasons) || data.seasons.length === 0) {
  throw new Error('public/data/league.json has no seasons. Refusing to deploy an empty dashboard.');
}

if (!Array.isArray(data.matchups) || data.matchups.length === 0) {
  throw new Error('public/data/league.json has no matchups. Refusing to deploy an empty dashboard.');
}

console.log(`Validated dashboard data: ${data.seasons.length} seasons, ${data.matchups.length} matchups.`);
