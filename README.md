# ESPN Fantasy Football History Dashboard

This project pulls historical ESPN Fantasy Football league data into local JSON files, transforms it into public-safe dashboard data, and serves a static dashboard your leaguemates can browse.

## Implementation Plan

1. **Authenticate locally**
   ESPN private leagues require browser cookies. Put `SWID` and `ESPN_S2` in `.env`; the dashboard never needs these secrets.

2. **Extract raw history**
   `npm run fetch` probes every season from `CURRENT_SEASON` back to 2000 unless `START_SEASON` is set. For each season it requests broad ESPN API views for league settings, teams, rosters, standings, schedules, matchups, box scores, draft detail, and player ownership data where available. The default API host is `lm-api-reads.fantasy.espn.com`.

3. **Normalize public data**
   `npm run build:data` converts raw snapshots into `public/data/league.json`, including person identities, seasons, matchups, all-time stats, season stats, head-to-head stats, records, and generated leaderboard definitions. Historical ESPN team IDs are mapped to real people in `scripts/person-map.mjs`, so people who changed team IDs still roll up correctly.

4. **Explore in a static dashboard**
   The dashboard is plain HTML/CSS/JS under `public/`, so it can be hosted on GitHub Pages, Netlify, Vercel, Cloudflare Pages, or any static host.

5. **Publish safely**
   Commit and deploy `public/`, `scripts/`, and config files. Do not commit `.env` or `raw/espn/*.json`; raw ESPN payloads can contain private league metadata.

## Quick Start

```bash
cp .env.example .env
# edit .env with SWID and ESPN_S2
npm run refresh
npm run dev
```

If ESPN redirects during fetch, run `npm run check:auth`. A healthy response shows `HTTP status: 200` and `League response: ok`.

Open the local URL printed by `npm run dev`.

## Cookie Notes

In your browser, sign into ESPN, open DevTools, and inspect cookies for `fantasy.espn.com` or `espn.com`.

- `SWID` usually includes braces, such as `{ABC...}`.
- `espn_s2` is long; paste it as `ESPN_S2=...`.

## Deployment

After `npm run build:data`, deploy the `public/` directory as a static site. If you want automatic refreshes, run the fetch/build scripts in a private scheduled job and publish only the resulting `public/data/league.json`.

### GitHub Pages Automation

This repo includes `.github/workflows/deploy-pages.yml`. It refreshes ESPN data and deploys `public/` to GitHub Pages every Tuesday at 6:00 AM America/New_York, and can also be run manually from the Actions tab.

In GitHub, add repository secrets:

- `ESPN_S2`
- `SWID`

Then go to **Settings → Pages → Build and deployment** and set the source to **GitHub Actions**.

The deploy workflow refuses to publish if ESPN auth fails and the generated data is empty. If the Actions run fails, refresh the ESPN cookies and update the repository secrets.
