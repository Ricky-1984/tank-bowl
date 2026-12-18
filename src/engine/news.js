// Notizie di lega generate solo dai dati veri dello stato: risultati,
// classifica, leader, infortuni, playoff/campione e mercato/offseason.
// Nessuna grafica e nessun dato inventato: se una fonte non ha dati,
// la notizia corrispondente semplicemente non viene prodotta.
// L'ordine è deterministico (priorità fissa, poi criteri espliciti),
// così la Home può mostrare le prime `limit` senza sorprese.
import { PLAYOFF_TEAMS, STAGE_LABELS, standings } from './season.js';
import { seasonLeaders } from './hall-of-fame.js';

const STAGE_ORDER = ['regular', 'wildcard', 'semifinal', 'final'];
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
  return `${row.wins}-${row.losses}`;
}

function playedFixtures(state) {
  return (state.schedule ?? [])
    .filter((fixture) => fixture.played && Array.isArray(fixture.score))
    .sort((a, b) =>
      STAGE_ORDER.indexOf(a.stage) - STAGE_ORDER.indexOf(b.stage)
      || (a.round ?? 0) - (b.round ?? 0)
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
  const body = [
    final && runnerUpId
      ? `Finale: ${fixtureLabel(state, final)}.`
      : `${teamLabel(state, championId)} chiude la stagione ${state.season} da campione.`,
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

// Playoff in corso: teste di serie registrate e prossime partite non
// ancora giocate. Se c'è già un campione, la notizia campione basta.
function playoffNews(state) {
  const seeds = state.playoffs?.seeds ?? [];
  if (seeds.length < PLAYOFF_TEAMS || state.playoffs?.championId) return null;
  if (!['wildcard', 'semifinal', 'final'].includes(state.phase)) return null;
  const seedList = seeds
    .map((teamId, index) => `${index + 1}. ${teamLabel(state, teamId)}`)
    .join(' · ');
  const userSeed = seeds.indexOf(state.userTeamId) + 1;
  const upcoming = (state.schedule ?? [])
    .filter((fixture) => !fixture.played && fixture.stage === state.phase)
    .sort((a, b) => String(a.id).localeCompare(String(b.id)))
    .map((fixture) => `${teamLabel(state, fixture.homeId)} – ${teamLabel(state, fixture.awayId)}`);
  return {
    id: `news-${state.season}-playoff-${state.phase}`,
    kind: 'playoffs',
    title: `${STAGE_LABELS[state.phase]}: ${userSeed ? `sei testa di serie n. ${userSeed}` : 'la tua squadra è fuori'}`,
    body: [
      `Teste di serie: ${seedList}.`,
      upcoming.length ? `Prossime partite: ${upcoming.join(' · ')}.` : '',
    ].filter(Boolean).join(' '),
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

// Ultima giornata/stage giocata: una notizia con tutti i punteggi.
// Se il turno è incompleto (es. hai giocato solo tu) lo dichiara.
function resultsNews(state, played) {
  if (!played.length) return null;
  const last = played.at(-1);
  const group = played.filter((fixture) =>
    fixture.stage === last.stage && (fixture.round ?? 0) === (last.round ?? 0));
  const groupTotal = (state.schedule ?? []).filter((fixture) =>
    fixture.stage === last.stage && (fixture.round ?? 0) === (last.round ?? 0)).length;
  const incomplete = groupTotal > group.length;
  const stageLabel = STAGE_LABELS[last.stage] ?? last.stage;
  const roundLabel = last.stage === 'regular' ? `giornata ${last.round}` : stageLabel;
  const userFixture = group.find((fixture) =>
    fixture.homeId === state.userTeamId || fixture.awayId === state.userTeamId);
  return {
    id: `news-${state.season}-risultati-${last.stage}-${last.round ?? 0}-${group.length}`,
    kind: 'results',
    title: incomplete
      ? `Risultati ${roundLabel} finora`
      : last.stage === 'regular'
        ? `Risultati giornata ${last.round}`
        : `Risultati ${stageLabel}`,
    body: [
      `${group.map((fixture) => fixtureLabel(state, fixture)).join(' · ')}.`,
      incomplete ? `Restano ${groupTotal - group.length} partite da giocare in questo turno.` : '',
    ].filter(Boolean).join(' '),
    fixtureId: (userFixture ?? group[0]).id,
  };
}

// Classifica: leader, confine playoff (6ª/7ª) e posizione utente in
// una sola notizia. Solo con almeno una partita di regular giocata:
// a zero partite la "leader" sarebbe solo l'ordine alfabetico.
function standingsNews(state, played) {
  const regularPlayed = played.filter((fixture) => fixture.stage === 'regular').length;
  if (!regularPlayed || (state.teams ?? []).length < PLAYOFF_TEAMS + 1) return null;
  const table = standings(state);
  const leader = table[0];
  const lastPlayoff = table[PLAYOFF_TEAMS - 1];
  const firstOut = table[PLAYOFF_TEAMS];
  const userRow = table.find((row) => row.teamId === state.userTeamId) ?? null;
  const regularTotal = (state.schedule ?? []).filter((fixture) => fixture.stage === 'regular').length;
  const regularDone = regularTotal > 0 && regularPlayed >= regularTotal;
  const gap = lastPlayoff.wins - firstOut.wins;
  const parts = [
    `In testa ${teamLabel(state, leader.teamId)} (${recordLabel(leader)}, differenza punti ${leader.pointDiff >= 0 ? '+' : ''}${leader.pointDiff}).`,
    regularDone
      ? `Zona playoff definitiva: dentro fino a ${teamLabel(state, lastPlayoff.teamId)} (${recordLabel(lastPlayoff)}), fuori ${teamLabel(state, firstOut.teamId)} (${recordLabel(firstOut)}).`
      : `Confine playoff: ${teamLabel(state, lastPlayoff.teamId)} (${recordLabel(lastPlayoff)}) è l'ultima dentro, ${teamLabel(state, firstOut.teamId)} (${recordLabel(firstOut)}) la prima fuori${gap ? `, a ${gap} ${gap === 1 ? 'vittoria' : 'vittorie'} di distanza` : ' a pari vittorie'}.`,
  ];
  if (userRow) {
    const streak = Math.abs(userRow.streak) >= 3
      ? `, serie di ${Math.abs(userRow.streak)} ${userRow.streak > 0 ? 'vittorie' : 'sconfitte'}`
      : '';
    parts.push(userRow.position <= PLAYOFF_TEAMS
      ? `La tua squadra è ${userRow.position}ª (${recordLabel(userRow)})${streak}, in zona playoff.`
      : `La tua squadra è ${userRow.position}ª (${recordLabel(userRow)})${streak}, fuori dalla zona playoff.`);
  }
  return {
    id: `news-${state.season}-classifica-${regularPlayed}`,
    kind: 'standings',
    title: regularDone ? 'Classifica finale della stagione regolare' : 'Classifica: leader e zona playoff',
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
    body: `${lines.join(' · ')}.`,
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
    body: `${shown.join(' · ')}${injured.length > shown.length ? ` · e altri ${injured.length - shown.length}` : ''}.`,
  };
}

// Inizio stagione: solo quando non c'è ancora nessuna partita e
// nessuna notizia di mercato, dai dati di calendario e rosa utente.
function seasonStartNews(state) {
  const user = (state.teams ?? []).find((team) => team.id === state.userTeamId);
  const firstFixture = (state.schedule ?? [])
    .filter((fixture) => !fixture.played
      && (fixture.homeId === state.userTeamId || fixture.awayId === state.userTeamId))
    .sort((a, b) => (a.round ?? 0) - (b.round ?? 0))[0] ?? null;
  return {
    id: `news-${state.season}-inizio-stagione`,
    kind: 'season',
    title: `Stagione ${state.season} al via`,
    body: [
      `${(state.teams ?? []).length} squadre, prime ${PLAYOFF_TEAMS} ai playoff.`,
      user ? `La tua squadra: ${teamLabel(state, user.id)}.` : '',
      firstFixture
        ? `Prima partita: ${teamLabel(state, firstFixture.homeId)} – ${teamLabel(state, firstFixture.awayId)} (giornata ${firstFixture.round}).`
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
  const inPlayoffs = ['wildcard', 'semifinal', 'final'].includes(state.phase);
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
