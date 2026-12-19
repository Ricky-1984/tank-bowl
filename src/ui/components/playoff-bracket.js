// Tabellone playoff: Wild Card, semifinali con reseeding, finale e
// campione. Prima della fine della stagione regolare mostra
// un'anteprima con le teste di serie della classifica attuale.
import { standings } from '../../engine/season.js';
import { el, teamBadge } from './team-badge.js';

function teamSlot(state, teamId, seed, label = null) {
  const team = state.teams.find((candidate) => candidate.id === teamId) ?? null;
  return {
    teamId: team?.id ?? null,
    team,
    seed: seed ?? null,
    label: label ?? (team ? `${team.city} ${team.name}`.trim() : 'Da decidere'),
  };
}

function fixtureMatch(state, fixture, fallbackHome, fallbackAway) {
  if (!fixture) {
    return {
      fixtureId: null,
      played: false,
      score: null,
      winnerId: null,
      home: fallbackHome,
      away: fallbackAway,
    };
  }
  return {
    fixtureId: fixture.id,
    played: fixture.played,
    score: fixture.score ? [...fixture.score] : null,
    winnerId: fixture.winnerId,
    home: teamSlot(state, fixture.homeId, fixture.homeSeed ?? fallbackHome.seed),
    away: teamSlot(state, fixture.awayId, fixture.awaySeed ?? fallbackAway.seed),
  };
}

function winnerSlot(state, match, seeds, label) {
  if (!match?.played || !match.winnerId) return teamSlot(state, null, null, label);
  return teamSlot(state, match.winnerId, seeds.indexOf(match.winnerId) + 1);
}

export function playoffBracket(state) {
  const officialSeeds = state.playoffs?.seeds ?? [];
  const projected = officialSeeds.length !== 6;
  const seeds = projected
    ? standings(state).slice(0, 6).map((row) => row.teamId)
    : [...officialSeeds];
  const seedSlot = (seed) => teamSlot(state, seeds[seed - 1], seed);
  const fixtures = (stage) => (state.schedule ?? [])
    .filter((fixture) => fixture.stage === stage);

  const wildcardFixtures = fixtures('wildcard');
  const wildcard = [
    fixtureMatch(state, wildcardFixtures[0], seedSlot(3), seedSlot(6)),
    fixtureMatch(state, wildcardFixtures[1], seedSlot(4), seedSlot(5)),
  ];

  const wildcardWinners = wildcard
    .filter((match) => match.played && match.winnerId)
    .map((match) => ({
      teamId: match.winnerId,
      seed: seeds.indexOf(match.winnerId) + 1,
    }))
    .sort((a, b) => a.seed - b.seed);
  const semifinalFixtures = fixtures('semifinal');
  const semifinalFallbacks = wildcardWinners.length === 2
    ? [
        [seedSlot(1), teamSlot(state, wildcardWinners[1].teamId, wildcardWinners[1].seed)],
        [seedSlot(2), teamSlot(state, wildcardWinners[0].teamId, wildcardWinners[0].seed)],
      ]
    : [
        [seedSlot(1), teamSlot(state, null, null, 'Vincente Wild Card · peggiore rimasta')],
        [seedSlot(2), teamSlot(state, null, null, 'Vincente Wild Card · migliore rimasta')],
      ];
  const semifinals = semifinalFallbacks.map(([home, away], index) =>
    fixtureMatch(state, semifinalFixtures[index], home, away));

  const finalFixture = fixtures('final')[0] ?? null;
  const final = fixtureMatch(
    state,
    finalFixture,
    winnerSlot(state, semifinals[0], seeds, 'Vincente semifinale 1'),
    winnerSlot(state, semifinals[1], seeds, 'Vincente semifinale 2'),
  );
  const championId = state.playoffs?.championId ?? (final.played ? final.winnerId : null);
  const champion = championId
    ? teamSlot(state, championId, seeds.indexOf(championId) + 1)
    : teamSlot(state, null, null, 'Da decidere');

  return {
    projected,
    seeds,
    columns: [
      { stage: 'wildcard', title: 'Wild Card', matches: wildcard },
      { stage: 'semifinal', title: 'Semifinali', matches: semifinals },
      { stage: 'final', title: 'Tank Bowl · Finale', matches: [final] },
    ],
    champion,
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

function bracketMatch(state, match, label, rosterHref) {
  const card = el('article', 'bracket-match');
  card.setAttribute('aria-label', label);
  card.append(el('h5', null, label));
  card.append(
    bracketTeam(state, match.home, match.score?.[0] ?? null, match.winnerId, rosterHref),
    bracketTeam(state, match.away, match.score?.[1] ?? null, match.winnerId, rosterHref),
  );
  const footer = el('div', 'bracket-match-footer');
  footer.append(el('span', 'muted', match.played ? 'Finale' : 'Da giocare'));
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

export function renderPlayoffBracket(state, rosterHref) {
  const bracket = playoffBracket(state);
  const panel = el('section', 'card playoff-panel');
  panel.append(el('h3', null, 'Tabellone playoff'));
  panel.append(el('p', 'muted', bracket.projected
    ? 'Anteprima in base alla classifica attuale: le prime due hanno il bye, poi Wild Card 3 contro 6 e 4 contro 5. Le teste di serie diventano ufficiali a fine stagione regolare.'
    : 'Avanzamento playoff: Wild Card, semifinali con reseeding e finale Tank Bowl in campo neutro (incassi e costi divisi a metà). Tocca una squadra per la rosa o un risultato per il box score.'));

  const wrap = el('div', 'bracket-wrap');
  wrap.tabIndex = 0;
  wrap.setAttribute('role', 'region');
  wrap.setAttribute('aria-label', 'Tabellone playoff scorrevole');
  const board = el('div', 'playoff-bracket');
  for (const column of bracket.columns) {
    const section = el('section', `bracket-column bracket-${column.stage}`);
    section.setAttribute('aria-label', column.title);
    section.append(el('h4', null, column.title));
    column.matches.forEach((match, index) => {
      const label = column.matches.length > 1
        ? `${column.title} ${index + 1}`
        : column.title;
      section.append(bracketMatch(state, match, label, rosterHref));
    });
    board.append(section);
  }

  const championColumn = el('section', 'bracket-column bracket-champion-column');
  championColumn.setAttribute('aria-label', 'Campione');
  championColumn.append(el('h4', null, 'Campione'));
  const championCard = el('article', 'bracket-match bracket-champion');
  championCard.append(el('div', 'bracket-trophy', '🏆'));
  if (bracket.champion.team) {
    const link = el('a', 'team-roster-link bracket-team-link');
    link.href = rosterHref(bracket.champion.team.id);
    link.setAttribute('aria-label', `Vedi la rosa di ${bracket.champion.label}`);
    link.append(teamBadge(bracket.champion.team));
    championCard.append(link);
    championCard.append(el('p', 'muted', `Testa di serie n. ${bracket.champion.seed}`));
  } else {
    championCard.append(el('p', 'bracket-placeholder', 'Da decidere'));
  }
  championColumn.append(championCard);
  board.append(championColumn);
  wrap.append(board);
  panel.append(wrap);
  return panel;
}
