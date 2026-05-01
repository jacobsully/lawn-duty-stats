export const PERSON_BY_SEASON_TEAM_NAME = {
  2021: {
    'Afghan pounder Hijab': 'Darrien',
    'Free Dub': 'Witz',
    'Glizzy Guzzlers': 'Phil',
    "Shamu's Blood Lust": 'Andy',
    'Ape Coom': 'Ethan',
    "J-Herbo's Killer Lettuce": 'Mike',
    'Slant Boys': 'Sully',
    "Chubb's Massive Wagon": 'Brian',
    'MS Sentient Turd': 'Q',
    'Borderline War Criminal': 'Derek'
  },
  2022: {
    'Benadryl Shadowmen': 'Ethan',
    'MS Sentient Turd': 'Q',
    'Run CMC': 'Mike',
    'Hundred Aker Wood': 'Witz',
    'Snuck Off My Leash': 'Andy',
    'Slant Boys': 'Sully',
    'Jaylen Waddle Fan Club': 'Brian',
    'Henry Ruggs Driving School': 'Derek',
    'Washington Sewer Pipes': 'Steven',
    "Zach Wilson's Buddy's Mom": 'Phil'
  },
  2023: {
    'Chubb Memorial Team': 'Steven',
    'Hocky Slush': 'Derek',
    'Youngway kooter': 'Darrien',
    'MS Sentient Turd': 'Q',
    'Sisyphean Boulders': 'Mike',
    'Slant Boys': 'Sully',
    "Lamar's D1arrhea Boys": 'Ethan',
    'Father of the Year': 'Phil',
    'Return of the King': 'Brian',
    "Justin Jefferson's ACL": 'Andy'
  },
  2024: {
    'Sacko Bowl Nightmare': 'Ethan',
    'Tuacide Squad': 'Brian',
    'Jesus Died For Your Zyns': 'Andy',
    'Big Man Blastoise': 'Mike',
    'BIGS is back': 'Darrien',
    'Washington Sewer Pipes': 'Steven',
    'New England Harbor Turds': 'Q',
    'Slant Boys': 'Sully',
    'Cee Deez Nuts': 'Phil',
    'Addison AssEaters': 'Derek'
  },
  2025: {
    'day one or one day': 'Darrien',
    'Sacko Bowl Nightmare': 'Ethan',
    'New England Harbor Turds': 'Q',
    'Wizard of Bos': 'Mike',
    'Washington Sewer Pipes': 'Steven',
    'Addison AssEaters': 'Derek',
    'No Pain No Rogaine': 'Brian',
    'Jack Me Goff': 'Andy',
    'Chubb, Chuba, n Chubby': 'Sully',
    "Aubrey's 3rd Leg": 'Phil'
  }
};

export const CURRENT_PERSON_BY_TEAM_ID = {
  1: 'Andy',
  2: 'Derek',
  3: 'Q',
  4: 'Ethan',
  5: 'Brian',
  6: 'Phil',
  7: 'Steven',
  8: 'Sully',
  9: 'Darrien',
  10: 'Mike'
};

export function identityForTeam(seasonId, teamId, teamName) {
  const normalizedName = normalizeTeamName(teamName);
  const seasonMap = PERSON_BY_SEASON_TEAM_NAME[seasonId] || {};
  const normalizedSeasonMap = Object.fromEntries(
    Object.entries(seasonMap).map(([name, person]) => [normalizeTeamName(name), person])
  );
  const personName = normalizedSeasonMap[normalizedName] || CURRENT_PERSON_BY_TEAM_ID[teamId] || teamName;
  return {
    personId: slug(personName),
    personName
  };
}

export function normalizeTeamName(name) {
  return String(name || '').replace(/\s+/g, ' ').trim();
}

function slug(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}
