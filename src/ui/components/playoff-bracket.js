// Tabellone playoff a 14 squadre: sette teste di serie per
// conferenza, bye alla n. 1, Wild Card 2-7 / 3-6 / 4-5,
// Divisional con reseeding, finali di conferenza e Tank Bowl
// neutro. Prima dei playoff mostra le teste di serie provvisorie
// ricavate da standings(state), senza dipendere da export extra.
import { standings } from '../../engine/season.js';
import { el, teamBadge } from './team-badge.js';

export const PLAYOFF_CONFERENCES = [
  { id: 'levante', label: 'Levante' },
  { id: 'ponente', label: 'Ponente' },
];

const WILDCARD_PAIRS = [[2, 7], [3, 6], [4, 5]];

function teamOf(state, teamId) {
  return (state.teams ?? []).find((candidate) => candidate.id === teamId) ?? null;
}

function conferenceOfTeam(state, teamId) {
  return teamOf(state, teamId)?.conference ?? null;
}

function teamSlot(state, teamId, seed, label = null, conference = null) {
  const team = teamOf(state, teamId);
  return {
    teamId: team?.id ?? null,
    team,
    seed: seed ?? null,
    conference: conference ?? team?.conference ?? null,
    division: team?.division ?? null,
    label: label ?? (team ? `${team.city ?? ''} ${team.name ?? ''}`.trim() : 'Da decidere'),
  };
}

function fixtureMatch(state, fixture, fallbackHome, fallbackAway, conference = null) {
  if (!fixture) {
    return {
      fixtureId: null,
      played: false,
      score: null,
      winnerId: null,
      conference: conference ?? fallbackHome.conference ?? fallbackAway.conference ?? null,
      home: fallbackHome,
      away: fallbackAway,
    };
  }
  return {
    fixtureId: fixture.id,
    played: Boolean(fixture.played),
    score: fixture.score ? [...fixture.score] : null,
    winnerId: fixture.winnerId ?? null,
    conference: fixture.conference ?? conference ?? fallbackHome.conference ?? null,
    home: teamSlot(state, fixture.homeId, fixture.homeSeed ?? fallbackHome.seed, null,
      fixture.conference ?? conference),
    away: teamSlot(state, fixture.awayId, fixture.awaySeed ?? fallbackAway.seed, null,
      fixture.conference ?? conference),
  };
}

function winnerSlot(state, match, seeds, label, conference = null) {
  if (!match?.played || !match.winnerId) {
    return teamSlot(state, null, null, label, conference);
  }
  const seed = seeds.indexOf(match.winnerId) + 1;
  return teamSlot(state, match.winnerId, seed || null, null, conference);
}

// Teste di serie ufficiali: prima seedsByConference, poi la lista
// piatta da 14 raggruppata tramite conference della squadra.
function officialSeedsByConference(state) {
  const byConference = state.playoffs?.seedsByConference;
  if (byConference && PLAYOFF_CONFERENCES.every(
    ({ id }) => Array.isArray(byConference[id]) && byConference[id].length === 7,
  )) {
    return Object.fromEntries(PLAYOFF_CONFERENCES.map(({ id }) => [id, [...byConference[id]]]));
  }
  const flat = state.playoffs?.seeds ?? [];
  if (flat.length === 14) {
    const grouped = Object.fromEntries(PLAYOFF_CONFERENCES.map(({ id }) => [id, []]));
    for (const teamId of flat) {
      const conference = conferenceOfTeam(state, teamId);
      if (grouped[conference]) grouped[conference].push(teamId);
    }
    if (PLAYOFF_CONFERENCES.every(({ id }) => grouped[id].length === 7)) return grouped;
    // Ultimo fallback difensivo: contratto piatto Levante 1-7, Ponente 1-7.
    return { levante: flat.slice(0, 7), ponente: flat.slice(7, 14) };
  }
  return null;
}

// Anteprima: seed/rank di standings se presenti, altrimenti ordine
// della classifica dentro ciascuna conferenza.
function projectedSeedsByConference(state) {
  const rows = standings(state).map((row, index) => {
    const team = row.team ?? teamOf(state, row.teamId);
    return {
      ...row,
      teamId: row.teamId ?? team?.id,
      conference: row.conference ?? team?.conference ?? null,
      _standingsIndex: index,
    };
  });
  return Object.fromEntries(PLAYOFF_CONFERENCES.map(({ id }) => {
    const conferenceRows = rows
      .filter((row) => row.conference === id)
      .sort((a, b) => {
        const seedA = a.seed >= 1 && a.seed <= 7 ? a.seed : 99;
        const seedB = b.seed >= 1 && b.seed <= 7 ? b.seed : 99;
        return seedA - seedB
          || (a.conferenceRank ?? 99) - (b.conferenceRank ?? 99)
          || a._standingsIndex - b._standingsIndex;
      });
    return [id, conferenceRows.slice(0, 7).map((row) => row.teamId)];
  }));
}

function fixturesFor(state, stage, conference = null) {
  return (state.schedule ?? [])
    .filter((fixture) => fixture.stage === stage)
    .filter((fixture) => {
      if (!conference) return true;
      const fixtureConference = fixture.conference
        ?? conferenceOfTeam(state, fixture.homeId)
        ?? conferenceOfTeam(state, fixture.awayId);
      return fixtureConference === conference;
    })
    .sort((a, b) => (a.homeSeed ?? 99) - (b.homeSeed ?? 99)
      || String(a.date ?? '').localeCompare(String(b.date ?? ''))
      || String(a.time ?? '').localeCompare(String(b.time ?? ''))
      || String(a.id).localeCompare(String(b.id)));
}

function fixtureForPair(fixtures, homeSeed, awaySeed) {
  return fixtures.find((fixture) => fixture.homeSeed === homeSeed && fixture.awaySeed === awaySeed)
    ?? fixtures.find((fixture) => fixture.homeSeed === homeSeed)
    ?? null;
}

function conferenceBracket(state, conference, seeds) {
  const seedSlot = (seed) => teamSlot(state, seeds[seed - 1], seed, null, conference.id);

  const wildcardFixtures = fixturesFor(state, 'wildcard', conference.id);
  const wildcard = WILDCARD_PAIRS.map(([homeSeed, awaySeed], index) => fixtureMatch(
    state,
    fixtureForPair(wildcardFixtures, homeSeed, awaySeed) ?? wildcardFixtures[index] ?? null,
    seedSlot(homeSeed),
    seedSlot(awaySeed),
    conference.id,
  ));

  // Reseeding Divisional: la n. 1 riceve la peggiore vincente Wild
  // Card rimasta; l'altra partita è tra le due vincenti restanti,
  // in casa della testa di serie migliore.
  const wildcardWinners = wildcard
    .filter((match) => match.played && match.winnerId)
    .map((match) => ({
      teamId: match.winnerId,
      seed: seeds.indexOf(match.winnerId) + 1,
    }))
    .filter((winner) => winner.seed > 0)
    .sort((a, b) => a.seed - b.seed);
  const divisionalFallbacks = wildcardWinners.length === 3
    ? [
        [seedSlot(1), teamSlot(state, wildcardWinners[2].teamId, wildcardWinners[2].seed, null, conference.id)],
        [
          teamSlot(state, wildcardWinners[0].teamId, wildcardWinners[0].seed, null, conference.id),
          teamSlot(state, wildcardWinners[1].teamId, wildcardWinners[1].seed, null, conference.id),
        ],
      ]
    : [
        [seedSlot(1), teamSlot(state, null, null, 'Peggiore vincente WC', conference.id)],
        [
          teamSlot(state, null, null, 'Migliore vincente WC', conference.id),
          teamSlot(state, null, null, 'Vincente WC intermedia', conference.id),
        ],
      ];
  const divisionalFixtures = fixturesFor(state, 'divisional', conference.id);
  const divisional = divisionalFallbacks.map(([home, away], index) => fixtureMatch(
    state,
    fixtureForPair(divisionalFixtures, home.seed, away.seed)
      ?? divisionalFixtures[index]
      ?? null,
    home,
    away,
    conference.id,
  ));

  const conferenceFixtures = fixturesFor(state, 'conference', conference.id);
  const conferenceFinal = fixtureMatch(
    state,
    conferenceFixtures[0] ?? null,
    winnerSlot(state, divisional[0], seeds, 'Vincente Divisional 1', conference.id),
    winnerSlot(state, divisional[1], seeds, 'Vincente Divisional 2', conference.id),
    conference.id,
  );

  return {
    id: conference.id,
    label: conference.label,
    seeds: [...seeds],
    bye: seedSlot(1),
    columns: [
      { stage: 'wildcard', title: 'Wild Card', matches: wildcard },
      { stage: 'divisional', title: 'Divisional', matches: divisional },
      { stage: 'conference', title: `Finale ${conference.label}`, matches: [conferenceFinal] },
    ],
    wildcard,
    divisional,
    conferenceFinal,
  };
}

export function playoffBracket(state) {
  const official = officialSeedsByConference(state);
  const projected = !official;
  const seedsByConference = official ?? projectedSeedsByConference(state);
  const conferences = PLAYOFF_CONFERENCES.map((conference) =>
    conferenceBracket(state, conference, seedsByConference[conference.id] ?? []));

  const finalFixture = fixturesFor(state, 'final')[0] ?? null;
  const final = fixtureMatch(
    state,
    finalFixture,
    winnerSlot(state, conferences[0].conferenceFinal, seedsByConference.levante,
      'Campione Levante', 'levante'),
    winnerSlot(state, conferences[1].conferenceFinal, seedsByConference.ponente,
      'Campione Ponente', 'ponente'),
    null,
  );
  final.neutral = true;

  const championId = state.playoffs?.championId ?? (final.played ? final.winnerId : null);
  const championConference = championId
    ? PLAYOFF_CONFERENCES.find(({ id }) => seedsByConference[id]?.includes(championId))?.id
      ?? conferenceOfTeam(state, championId)
    : null;
  const championSeed = championId && championConference
    ? seedsByConference[championConference].indexOf(championId) + 1
    : null;
  const champion = championId
    ? teamSlot(state, championId, championSeed || null, null, championConference)
    : teamSlot(state, null, null, 'Da decidere');

  return {
    projected,
    seedsByConference,
    seeds: PLAYOFF_CONFERENCES.flatMap(({ id }) => seedsByConference[id] ?? []),
    conferences,
    final,
    champion,
    // Vista piatta per stage, utile a test e consumatori generici.
    columns: [
      { stage: 'wildcard', title: 'Wild Card', matches: conferences.flatMap((item) => item.wildcard) },
      { stage: 'divisional', title: 'Divisional', matches: conferences.flatMap((item) => item.divisional) },
      { stage: 'conference', title: 'Finali di conferenza', matches: conferences.map((item) => item.conferenceFinal) },
      { stage: 'final', title: 'Tank Bowl · Finale', matches: [final] },
    ],
  };
}

function bracketTeam(state, slot, score, winnerId, rosterHref) {
  const row = el('div', [
    'bracket-team',
    slot.teamId && slot.teamId === winnerId ? 'bracket-winner' : '',
    slot.teamId === state.userTeamId ? 'bracket-user' : '',
  ].join(' ').trim());
  row.append(el('span', 'bracket-seed', slot.seed ? `n. ${slot.seed}` : '—'));
  if (slot.team) {
    const link = el('a', 'team-roster-link bracket-team-link');
    link.href = rosterHref(slot.team.id);
    link.setAttribute('aria-label', `Vedi la rosa di ${slot.label}`);
    link.append(teamBadge(slot.team));
    row.append(link);
  } else {
    row.append(el('span', 'bracket-placeholder', slot.label));
  }
  row.append(el('strong', 'bracket-score', score === null ? '—' : String(score)));
  if (slot.teamId && slot.teamId === winnerId) {
    row.append(el('span', 'visually-hidden', 'vincente'));
  }
  return row;
}

function bracketMatch(state, match, label, rosterHref, note = null) {
  const card = el('article', 'bracket-match');
  card.setAttribute('aria-label', label);
  card.append(el('h5', null, label));
  card.append(
    bracketTeam(state, match.home, match.score?.[0] ?? null, match.winnerId, rosterHref),
    bracketTeam(state, match.away, match.score?.[1] ?? null, match.winnerId, rosterHref),
  );
  const footer = el('div', 'bracket-match-footer');
  footer.append(el('span', 'muted', note ?? (match.played ? 'Finale' : 'Da giocare')));
  if (match.played && match.fixtureId) {
    const link = el('a', 'bracket-box-link', 'Box score');
    link.href = `#/partita/${match.fixtureId}`;
    link.setAttribute(
      'aria-label',
      `Apri box score: ${match.home.label} ${match.score[0]} a ${match.score[1]} ${match.away.label}`,
    );
    footer.append(link);
  }
  card.append(footer);
  return card;
}

function stageColumn(state, stage, title, groups, rosterHref) {
  const section = el('section', `bracket-column bracket-${stage}`);
  section.setAttribute('aria-label', title);
  section.append(el('h4', null, title));
  for (const group of groups) {
    const groupNode = el('div', 'bracket-conference-group');
    groupNode.append(el('h5', 'bracket-conference-title', group.label));
    group.matches.forEach((match, index) => {
      const label = group.matches.length > 1
        ? `${group.label} · ${title} ${index + 1}`
        : `${group.label} · ${title}`;
      groupNode.append(bracketMatch(state, match, label, rosterHref));
    });
    section.append(groupNode);
  }
  return section;
}

export function renderPlayoffBracket(state, rosterHref) {
  const bracket = playoffBracket(state);
  const panel = el('section', 'card playoff-panel');
  panel.append(el('h3', null, 'Tabellone playoff'));
  panel.append(el('p', 'muted', bracket.projected
    ? 'Anteprima in base alla classifica attuale: 14 qualificate, sette per conferenza. Bye alla n. 1; Wild Card 2–7, 3–6 e 4–5. Le teste di serie diventano ufficiali a fine stagione regolare.'
    : 'Avanzamento playoff: Wild Card, Divisional con reseeding, finali di conferenza e Tank Bowl in campo neutro (incassi e costi divisi a metà). Tocca una squadra per la rosa o un risultato per il box score.'));

  const byeLine = el('p', 'bracket-bye-line');
  byeLine.append(el('strong', null, 'Bye Wild Card: '));
  byeLine.append(document.createTextNode(bracket.conferences
    .map((conference) => `${conference.label} n. 1 ${conference.bye.label}`)
    .join(' · ')));
  panel.append(byeLine);

  const wrap = el('div', 'bracket-wrap');
  wrap.tabIndex = 0;
  wrap.setAttribute('role', 'region');
  wrap.setAttribute('aria-label', 'Tabellone playoff scorrevole');
  const board = el('div', 'playoff-bracket');
  board.append(
    stageColumn(state, 'wildcard', 'Wild Card',
      bracket.conferences.map((conference) => ({ label: conference.label, matches: conference.wildcard })),
      rosterHref),
    stageColumn(state, 'divisional', 'Divisional',
      bracket.conferences.map((conference) => ({ label: conference.label, matches: conference.divisional })),
      rosterHref),
    stageColumn(state, 'conference', 'Finali di conferenza',
      bracket.conferences.map((conference) => ({ label: conference.label, matches: [conference.conferenceFinal] })),
      rosterHref),
  );

  const finalColumn = el('section', 'bracket-column bracket-final');
  finalColumn.setAttribute('aria-label', 'Tank Bowl e campione');
  finalColumn.append(el('h4', null, 'Tank Bowl · Finale'));
  finalColumn.append(bracketMatch(
    state,
    bracket.final,
    'Tank Bowl · campo neutro',
    rosterHref,
    bracket.final.played ? 'Finale · campo neutro' : 'Campo neutro · da giocare',
  ));
  const championCard = el('article', 'bracket-match bracket-champion');
  championCard.setAttribute('aria-label', 'Campione');
  championCard.append(el('h5', null, 'Campione'));
  championCard.append(el('div', 'bracket-trophy', '🏆'));
  if (bracket.champion.team) {
    const link = el('a', 'team-roster-link bracket-team-link');
    link.href = rosterHref(bracket.champion.team.id);
    link.setAttribute('aria-label', `Vedi la rosa di ${bracket.champion.label}`);
    link.append(teamBadge(bracket.champion.team));
    championCard.append(link);
    const conference = PLAYOFF_CONFERENCES
      .find((item) => item.id === bracket.champion.conference)?.label;
    championCard.append(el('p', 'muted',
      `${conference ? `${conference} · ` : ''}testa di serie n. ${bracket.champion.seed}`));
  } else {
    championCard.append(el('p', 'bracket-placeholder', 'Da decidere'));
  }
  finalColumn.append(championCard);
  board.append(finalColumn);
  wrap.append(board);
  panel.append(wrap);
  return panel;
}
