// Notizie di lega generate solo dai dati veri dello stato: risultati,
// classifica, leader, infortuni, playoff/campione e mercato/offseason.
// Nessuna grafica e nessun dato inventato: se una fonte non ha dati,
// la notizia corrispondente semplicemente non viene prodotta.
// L'ordine è deterministico (priorità fissa, poi criteri espliciti),
// così la Home può mostrare le prime `limit` senza sorprese.
import { STAGE_LABELS, standings } from './season.js';
import { seasonLeaders } from './hall-of-fame.js';

// Contratto lega a 32: 14 playoff, sette per Conference, bye alla
// n. 1. Costanti locali: le news non dipendono da export incerti.
const PLAYOFF_TEAMS = 14;
const PLAYOFF_TEAMS_PER_CONFERENCE = 7;
const CONFERENCES = [
  { id: 'levante', label: 'East' },
  { id: 'ponente', label: 'West' },
];
const DIVISION_LABELS = { est: 'Atlantic', nord: 'Central', sud: 'Pacific', ovest: 'Mountain' };
const STAGE_ORDER = ['regular', 'wildcard', 'divisional', 'conference', 'final'];
const PLAYOFF_PHASES = ['wildcard', 'divisional', 'conference', 'final'];
const STAGE_LABEL_FALLBACKS = {
  regular: 'Stagione regolare',
  wildcard: 'Playoff · Wild Card',
  divisional: 'Playoff · Divisional',
  conference: 'Playoff · Conference Finals',
  final: 'Tank Bowl · Finale',
};

function stageLabel(stage) {
  return STAGE_LABELS?.[stage] ?? STAGE_LABEL_FALLBACKS[stage] ?? stage;
}

function conferenceLabel(id) {
  return CONFERENCES.find((conference) => conference.id === id)?.label ?? id ?? '';
}
const OFFSEASON_PHASES = ['offseason-draft', 'offseason-free-agency', 'preseason'];
// Categorie "vetrina" per la notizia leader: una per reparto, così la
// notizia resta leggibile invece di ripetere tutta la pagina Statistiche.
const LEADER_CATEGORIES = [
  { label: 'Yard passate', field: 'passYards' },
  { label: 'Yard corse', field: 'rushYards' },
  { label: 'Yard ricevute', field: 'receivingYards' },
  { label: 'Sack', field: 'sacks' },
];

function teamLabel(state, teamId) {
  const team = (state.teams ?? []).find((candidate) => candidate.id === teamId);
  return team ? `${team.city ?? ''} ${team.name ?? ''}`.trim() || teamId : teamId;
}

function recordLabel(row) {
  return `${row?.wins ?? 0}-${row?.losses ?? 0}-${row?.ties ?? row?.draws ?? 0}`;
}

// Righe standings arricchite con conference/division della squadra e
// rank derivati solo se il motore non li ha ancora forniti.
function leagueRows(state) {
  const teamsById = new Map((state.teams ?? []).map((team) => [team.id, team]));
  const rows = standings(state).map((row, index) => {
    const team = row.team ?? teamsById.get(row.teamId) ?? {};
    return {
      ...row,
      team,
      teamId: row.teamId ?? team.id,
      conference: row.conference ?? team.conference ?? null,
      division: row.division ?? team.division ?? null,
      ties: row.ties ?? row.draws ?? team.ties ?? 0,
      _standingsIndex: index,
    };
  });
  const assignMissingRanks = (key, rankKey) => {
    const counters = new Map();
    for (const row of rows) {
      const group = key(row);
      const next = (counters.get(group) ?? 0) + 1;
      counters.set(group, next);
      if (!Number.isFinite(row[rankKey])) row[rankKey] = next;
    }
  };
  assignMissingRanks((row) => `${row.conference}:${row.division}`, 'divisionRank');
  assignMissingRanks((row) => row.conference, 'conferenceRank');
  for (const row of rows) {
    if (!(row.seed >= 1 && row.seed <= PLAYOFF_TEAMS_PER_CONFERENCE)
      && row.conferenceRank <= PLAYOFF_TEAMS_PER_CONFERENCE) {
      row.seed = row.conferenceRank;
    }
    if (row.seed > PLAYOFF_TEAMS_PER_CONFERENCE) row.seed = null;
  }
  return rows;
}

function conferenceRows(rows, conference) {
  return rows
    .filter((row) => row.conference === conference)
    .sort((a, b) => a.conferenceRank - b.conferenceRank
      || a._standingsIndex - b._standingsIndex);
}

function seedsByConference(state) {
  const byConference = state.playoffs?.seedsByConference;
  if (byConference && CONFERENCES.every(
    ({ id }) => Array.isArray(byConference[id]) && byConference[id].length === PLAYOFF_TEAMS_PER_CONFERENCE,
  )) {
    return Object.fromEntries(CONFERENCES.map(({ id }) => [id, [...byConference[id]]]));
  }
  const flat = state.playoffs?.seeds ?? [];
  if (flat.length !== PLAYOFF_TEAMS) return null;
  const grouped = Object.fromEntries(CONFERENCES.map(({ id }) => [id, []]));
  for (const teamId of flat) {
    const team = (state.teams ?? []).find((candidate) => candidate.id === teamId);
    if (grouped[team?.conference]) grouped[team.conference].push(teamId);
  }
  if (CONFERENCES.every(({ id }) => grouped[id].length === PLAYOFF_TEAMS_PER_CONFERENCE)) {
    return grouped;
  }
  return {
    levante: flat.slice(0, PLAYOFF_TEAMS_PER_CONFERENCE),
    ponente: flat.slice(PLAYOFF_TEAMS_PER_CONFERENCE),
  };
}

function playedFixtures(state) {
  return (state.schedule ?? [])
    .filter((fixture) => fixture.played && Array.isArray(fixture.score))
    .sort((a, b) =>
      STAGE_ORDER.indexOf(a.stage) - STAGE_ORDER.indexOf(b.stage)
      || (a.round ?? a.week ?? 0) - (b.round ?? b.week ?? 0)
      || String(a.id).localeCompare(String(b.id)));
}

function fixtureLabel(state, fixture) {
  return `${teamLabel(state, fixture.homeId)} ${fixture.score[0]}–${fixture.score[1]} ${teamLabel(state, fixture.awayId)}`;
}

// Campione: solo se la finale è giocata (o il campione è registrato a
// fine stagione), mai dedotto dalla classifica.
function championNews(state, played) {
  const final = played.find((fixture) => fixture.stage === 'final') ?? null;
  const championId = state.playoffs?.championId ?? final?.winnerId ?? null;
  if (!championId || (!final && state.phase !== 'season-end')) return null;
  const runnerUpId = final
    ? (final.winnerId === final.homeId ? final.awayId : final.homeId)
    : null;
  const seeds = seedsByConference(state);
  const championConference = CONFERENCES
    .find(({ id }) => seeds?.[id]?.includes(championId))?.id
    ?? state.teams.find((team) => team.id === championId)?.conference;
  const championSeed = championConference && seeds?.[championConference]
    ? seeds[championConference].indexOf(championId) + 1
    : null;
  const body = [
    final && runnerUpId
      ? `Finale in campo neutro: ${fixtureLabel(state, final)}.`
      : `${teamLabel(state, championId)} chiude la stagione ${state.season} da campione.`,
    championConference
      ? `Campione ${conferenceLabel(championConference)}${championSeed ? ` da testa di serie n. ${championSeed}` : ''}.`
      : '',
    championId === state.userTeamId
      ? 'È la tua squadra: trofeo in bacheca.'
      : runnerUpId === state.userTeamId
        ? 'La tua squadra si ferma in finale.'
        : '',
  ].filter(Boolean).join(' ');
  return {
    id: `news-${state.season}-campione-${championId}`,
    kind: 'champion',
    title: `${teamLabel(state, championId)} vince il Tank Bowl ${state.season}`,
    body,
    ...(final ? { fixtureId: final.id } : {}),
  };
}

// Playoff in corso: 14 teste di serie registrate (sette per
// Conference) e prossime partite. Se c'è già un campione, basta la
// notizia campione.
function playoffNews(state) {
  const seeds = seedsByConference(state);
  if (!seeds || state.playoffs?.championId) return null;
  if (!PLAYOFF_PHASES.includes(state.phase)) return null;
  // Una testa di serie per riga, come le partite: niente elenchi
  // uniti da " · " nelle news (la Home rende i \n con pre-line).
  const seedLists = CONFERENCES.map(({ id, label }) => {
    const list = seeds[id]
      .map((teamId, index) => `${index + 1}. ${teamLabel(state, teamId)}`)
      .join('\n');
    return `Teste di serie ${label}:\n${list}`;
  }).join('\n');
  const userConference = CONFERENCES
    .find(({ id }) => seeds[id].includes(state.userTeamId)) ?? null;
  const userSeed = userConference
    ? seeds[userConference.id].indexOf(state.userTeamId) + 1
    : 0;
  const upcoming = (state.schedule ?? [])
    .filter((fixture) => !fixture.played && fixture.stage === state.phase)
    .sort((a, b) => String(a.conference ?? '').localeCompare(String(b.conference ?? ''))
      || (a.homeSeed ?? 99) - (b.homeSeed ?? 99)
      || String(a.id).localeCompare(String(b.id)))
    .map((fixture) => {
      const conference = fixture.conference
        ?? state.teams.find((team) => team.id === fixture.homeId)?.conference;
      const prefix = conference ? `${conferenceLabel(conference)}: ` : '';
      const seedText = fixture.homeSeed && fixture.awaySeed
        ? ` (n. ${fixture.homeSeed}–n. ${fixture.awaySeed})`
        : '';
      return `${prefix}${teamLabel(state, fixture.homeId)} – ${teamLabel(state, fixture.awayId)}${seedText}`;
    });
  const userTitle = userSeed === 1
    ? `sei n. 1 ${userConference.label}, bye Wild Card`
    : userSeed
      ? `sei testa di serie n. ${userSeed} ${userConference.label}`
      : 'la tua squadra è fuori';
  return {
    id: `news-${state.season}-playoff-${state.phase}`,
    kind: 'playoffs',
    title: `${stageLabel(state.phase)}: ${userTitle}`,
    body: [
      `14 qualificate, sette per Conference.\n${seedLists}`,
      state.phase === 'divisional'
        ? 'Divisional con reseeding: la n. 1 riceve la peggiore vincente Wild Card rimasta.'
        : '',
      upcoming.length ? `Prossime partite:\n${upcoming.join('\n')}` : '',
    ].filter(Boolean).join('\n'),
  };
}

// Mercato/offseason: draft in corso (scelte fatte o prima scelta),
// free agency aperta (pool reale) o tagli preseason. Fuori
// dall'offseason i dati draft sono vecchi e non fanno notizia.
function marketNews(state) {
  const inOffseason = OFFSEASON_PHASES.includes(state.phase);
  const picks = state.draft?.picks ?? [];
  const madePicks = picks
    .filter((pick) => pick.prospectId || pick.prospectName)
    .sort((a, b) => (a.overallPick ?? 0) - (b.overallPick ?? 0));

  if ((inOffseason || !state.phase) && picks.length && state.phase !== 'offseason-free-agency' && state.phase !== 'preseason') {
    const year = state.draft.year ?? state.season;
    if (madePicks.length) {
      const last = madePicks.at(-1);
      const prospect = last.prospectName
        ?? state.draft.prospects?.find((item) => item.id === last.prospectId)?.name
        ?? null;
      const next = picks
        .filter((pick) => !pick.prospectId && !pick.prospectName)
        .sort((a, b) => (a.overallPick ?? 0) - (b.overallPick ?? 0))[0] ?? null;
      return {
        id: `news-${year}-draft-${madePicks.length}`,
        kind: 'market',
        title: `Draft ${year}: ${madePicks.length} scelte su ${picks.length}`,
        body: [
          prospect
            ? `Ultima scelta: ${prospect} a ${teamLabel(state, last.ownerTeamId)} (n. ${last.overallPick ?? madePicks.length}, round ${last.round ?? '—'}).`
            : `Ultima scelta registrata: n. ${last.overallPick ?? madePicks.length} a ${teamLabel(state, last.ownerTeamId)}.`,
          next ? `Prossima scelta: ${teamLabel(state, next.ownerTeamId)} (n. ${next.overallPick ?? '—'}).` : '',
        ].filter(Boolean).join(' '),
      };
    }
    if (state.phase === 'offseason-draft') {
      const first = [...picks].sort((a, b) => (a.overallPick ?? 0) - (b.overallPick ?? 0))[0];
      const prospects = state.draft.prospects?.length ?? 0;
      return {
        id: `news-${year}-draft-pronto`,
        kind: 'market',
        title: `Draft ${year} pronto`,
        body: [
          `Prima scelta a ${teamLabel(state, first.ownerTeamId)}.`,
          prospects ? `${prospects} prospetti in lista.` : '',
        ].filter(Boolean).join(' '),
      };
    }
  }

  if (state.phase === 'offseason-free-agency') {
    const freeAgents = state.freeAgents ?? [];
    const best = [...freeAgents]
      .sort((a, b) => (b.overall ?? 0) - (a.overall ?? 0) || a.name.localeCompare(b.name))[0] ?? null;
    const user = (state.teams ?? []).find((team) => team.id === state.userTeamId);
    return {
      id: `news-${state.season}-free-agency-${freeAgents.length}`,
      kind: 'market',
      title: 'Free agency aperta',
      body: [
        freeAgents.length
          ? `${freeAgents.length} giocatori liberi${best ? `; il migliore per overall è ${best.name} (${best.role}, ${best.overall})` : ''}.`
          : 'Nessun giocatore libero nel pool.',
        user ? `La tua rosa è a ${user.roster?.length ?? 0} giocatori.` : '',
      ].filter(Boolean).join(' '),
    };
  }

  if (state.phase === 'preseason') {
    const user = (state.teams ?? []).find((team) => team.id === state.userTeamId);
    const overLimit = (state.teams ?? []).filter((team) => (team.roster?.length ?? 0) > 53).length;
    return {
      id: `news-${state.season}-preseason-${user?.roster?.length ?? 0}`,
      kind: 'market',
      title: 'Tagli preseason: rose verso i 53',
      body: [
        user ? `La tua rosa è a ${user.roster?.length ?? 0} giocatori (obiettivo 53).` : '',
        overLimit ? `${overLimit} ${overLimit === 1 ? 'squadra è' : 'squadre sono'} ancora sopra i 53.` : 'Tutte le squadre sono a 53 o meno.',
      ].filter(Boolean).join(' '),
    };
  }
  return null;
}

// Ultimo turno giocato. In regular con 32 squadre la notizia resta
// compatta: risultato utente (o bye), posticipo e conteggio; nei
// playoff elenca le partite del turno. Turno incompleto dichiarato.
function resultsNews(state, played) {
  if (!played.length) return null;
  const last = played.at(-1);
  const roundOf = (fixture) => fixture.round ?? fixture.week ?? 0;
  const group = played.filter((fixture) =>
    fixture.stage === last.stage && roundOf(fixture) === roundOf(last));
  const groupTotal = (state.schedule ?? []).filter((fixture) =>
    fixture.stage === last.stage && roundOf(fixture) === roundOf(last)).length;
  const incomplete = groupTotal > group.length;
  const label = stageLabel(last.stage);
  const roundLabel = last.stage === 'regular' ? `settimana ${roundOf(last)}` : label;
  const userFixture = group.find((fixture) =>
    fixture.homeId === state.userTeamId || fixture.awayId === state.userTeamId);
  const userScheduled = (state.schedule ?? []).some((fixture) =>
    fixture.stage === last.stage && roundOf(fixture) === roundOf(last)
    && (fixture.homeId === state.userTeamId || fixture.awayId === state.userTeamId));
  let body;
  if (last.stage === 'regular') {
    const monday = group.find((fixture) => fixture.slot === 'monday' || fixture.primeTime);
    body = [
      `${group.length} ${group.length === 1 ? 'partita giocata' : 'partite giocate'} su ${groupTotal}.`,
      userFixture
        ? `La tua: ${fixtureLabel(state, userFixture)}.`
        : userScheduled
          ? 'La tua partita è ancora da giocare.'
          : 'Settimana di bye per la tua squadra.',
      monday && monday.id !== userFixture?.id
        ? `Prima TV: ${fixtureLabel(state, monday)}.`
        : '',
      incomplete ? `Restano ${groupTotal - group.length} partite da giocare in questo turno.` : '',
    ].filter(Boolean).join(' ');
  } else {
    // Risultati playoff: una partita per riga, come in Inbox.
    body = [
      group.map((fixture) => fixtureLabel(state, fixture)).join('\n'),
      incomplete ? `Restano ${groupTotal - group.length} partite da giocare in questo turno.` : '',
    ].filter(Boolean).join('\n');
  }
  return {
    id: `news-${state.season}-risultati-${last.stage}-${roundOf(last)}-${group.length}`,
    kind: 'results',
    title: incomplete
      ? `Risultati ${roundLabel} finora`
      : last.stage === 'regular'
        ? `Risultati settimana ${roundOf(last)}`
        : `Risultati ${label}`,
    body,
    fixtureId: (userFixture ?? group[0]).id,
  };
}

// Classifica per Conference: n. 1, confine playoff 7ª/8ª e posizione
// utente in Division/Conference. Solo con almeno una partita di
// regular giocata: a zero partite l'ordine non è una notizia.
function standingsNews(state, played) {
  const regularPlayed = played.filter((fixture) => fixture.stage === 'regular').length;
  if (!regularPlayed || (state.teams ?? []).length < PLAYOFF_TEAMS + 2) return null;
  const rows = leagueRows(state);
  const regularTotal = (state.schedule ?? []).filter((fixture) => fixture.stage === 'regular').length;
  const regularDone = regularTotal > 0 && regularPlayed >= regularTotal;
  const parts = [];
  for (const conference of CONFERENCES) {
    const table = conferenceRows(rows, conference.id);
    const leader = table[0];
    const lastPlayoff = table[PLAYOFF_TEAMS_PER_CONFERENCE - 1];
    const firstOut = table[PLAYOFF_TEAMS_PER_CONFERENCE];
    if (!leader || !lastPlayoff || !firstOut) continue;
    parts.push(
      `${conference.label}: in testa ${teamLabel(state, leader.teamId)} (${recordLabel(leader)}), ` +
      `bye provvisorio alla n. 1. Confine playoff: ${teamLabel(state, lastPlayoff.teamId)} ` +
      `(${recordLabel(lastPlayoff)}) è la 7ª e ultima dentro, ${teamLabel(state, firstOut.teamId)} ` +
      `(${recordLabel(firstOut)}) la prima fuori.`,
    );
  }
  if (!parts.length) return null;
  const userRow = rows.find((row) => row.teamId === state.userTeamId) ?? null;
  if (userRow) {
    const streak = typeof userRow.streak === 'number' && Math.abs(userRow.streak) >= 3
      ? `, serie di ${Math.abs(userRow.streak)} ${userRow.streak > 0 ? 'vittorie' : 'sconfitte'}`
      : '';
    const division = `${conferenceLabel(userRow.conference)} ${DIVISION_LABELS[userRow.division] ?? ''}`.trim();
    const seedText = userRow.seed
      ? regularDone
        ? `testa di serie n. ${userRow.seed}${userRow.seed === 1 ? ' con bye' : ''}`
        : `seed provvisorio n. ${userRow.seed}${userRow.seed === 1 ? ' con bye' : ''}`
      : 'fuori dalla zona playoff';
    parts.push(
      `La tua squadra è ${userRow.divisionRank}ª in ${division} e ${userRow.conferenceRank}ª in Conference ` +
      `(${recordLabel(userRow)})${streak}: ${seedText}.`,
    );
    if (userRow.tiebreakReason) parts.push(`Tiebreak: ${userRow.tiebreakReason}.`);
  }
  return {
    id: `news-${state.season}-classifica-${regularPlayed}`,
    kind: 'standings',
    title: regularDone
      ? 'Classifiche finali: 14 qualificate ai playoff'
      : 'Classifiche: leader e confine playoff',
    body: parts.join(' '),
  };
}

function leadersNews(state, played) {
  if (!played.length) return null;
  const lines = LEADER_CATEGORIES.flatMap(({ label, field }) => {
    const [top] = seasonLeaders(state, field, 1, 'total');
    return top ? [`${label}: ${top.player.name} (${teamLabel(state, top.team.id)}) ${top.value}`] : [];
  });
  if (!lines.length) return null;
  return {
    id: `news-${state.season}-leader-${played.length}`,
    kind: 'leaders',
    title: 'Leader statistici della lega',
    // Un leader per riga.
    body: lines.join('\n'),
  };
}

// Infortuni rilevanti: fuori almeno dodici giorni, ordinati per
// durata poi overall. Gli stop di una settimana restano in rosa/inbox.
function injuriesNews(state) {
  const injured = (state.teams ?? []).flatMap((team) =>
    (team.roster ?? [])
      .filter((player) => (player.injuryDays ?? 0) >= 12)
      .map((player) => ({ player, team })))
    .sort((a, b) =>
      (b.player.injuryDays ?? 0) - (a.player.injuryDays ?? 0)
      || (b.player.overall ?? 0) - (a.player.overall ?? 0)
      || a.player.name.localeCompare(b.player.name));
  if (!injured.length) return null;
  const shown = injured.slice(0, 4).map(({ player, team }) =>
    `${player.name} (${player.role}, ${teamLabel(state, team.id)})${player.injuryLabel ? `: ${player.injuryLabel}` : ''}, fuori circa ${player.injuryDays} giorni`);
  return {
    id: `news-${state.season}-infortuni-${injured[0].player.id}-${injured[0].player.injuryDays}-${injured.length}`,
    kind: 'injuries',
    title: injured.length === 1
      ? 'Un infortunio rilevante in lega'
      : `${injured.length} infortuni rilevanti in lega`,
    // Un infortunato per riga, come in Inbox.
    body: [...shown, ...(injured.length > shown.length ? [`e altri ${injured.length - shown.length}`] : [])].join('\n'),
  };
}

// Inizio stagione: solo quando non c'è ancora nessuna partita e
// nessuna notizia di mercato, dai dati di calendario e rosa utente.
function seasonStartNews(state) {
  const user = (state.teams ?? []).find((team) => team.id === state.userTeamId);
  const firstFixture = (state.schedule ?? [])
    .filter((fixture) => !fixture.played
      && (fixture.homeId === state.userTeamId || fixture.awayId === state.userTeamId))
    .sort((a, b) => (a.round ?? a.week ?? 0) - (b.round ?? b.week ?? 0))[0] ?? null;
  const userDivision = user?.conference && user?.division
    ? ` (${conferenceLabel(user.conference)} ${DIVISION_LABELS[user.division] ?? user.division})`
    : '';
  return {
    id: `news-${state.season}-inizio-stagione`,
    kind: 'season',
    title: `Stagione ${state.season} al via`,
    body: [
      `${(state.teams ?? []).length} squadre in due Conference e otto Division: ` +
        `${PLAYOFF_TEAMS} ai playoff, ${PLAYOFF_TEAMS_PER_CONFERENCE} per Conference, bye alla n. 1.`,
      user ? `La tua squadra: ${teamLabel(state, user.id)}${userDivision}.` : '',
      firstFixture
        ? `Prima partita: ${teamLabel(state, firstFixture.homeId)} – ${teamLabel(state, firstFixture.awayId)} (settimana ${firstFixture.round ?? firstFixture.week}).`
        : '',
    ].filter(Boolean).join(' '),
    ...(firstFixture ? { fixtureId: firstFixture.id } : {}),
  };
}

export function generateLeagueNews(state, { limit = 6 } = {}) {
  if (!state || !Array.isArray(state.teams) || !state.teams.length) return [];
  const max = limit === Number.POSITIVE_INFINITY ? Number.MAX_SAFE_INTEGER
    : Number.isFinite(limit) ? Math.floor(limit) : 6;
  if (max <= 0) return [];
  const played = playedFixtures(state);
  const inPlayoffs = PLAYOFF_PHASES.includes(state.phase);
  // Priorità: ciò che è appena successo o sta per succedere prima del
  // contesto (classifica/leader/infortuni). Nei playoff il quadro
  // teste di serie precede la classifica ormai definitiva.
  const candidates = [
    championNews(state, played),
    marketNews(state),
    resultsNews(state, played),
    ...(inPlayoffs
      ? [playoffNews(state), standingsNews(state, played)]
      : [standingsNews(state, played), playoffNews(state)]),
    leadersNews(state, played),
    injuriesNews(state),
  ].filter(Boolean);
  if (!candidates.length && !played.length
    && Number.isFinite(state.season) && !OFFSEASON_PHASES.includes(state.phase)) {
    candidates.push(seasonStartNews(state));
  }
  return candidates.slice(0, max);
}
