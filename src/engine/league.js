// Lega a 32 squadre: calendario NFL-style, classifiche e tiebreaker.
//
// Struttura: 2 conference (levante/ponente) x 4 division
// (est/nord/sud/ovest) x 4 squadre. Stagione regolare: 17 partite
// in 18 settimane, 1 bye a squadra (settimane 5-12, 4 squadre a
// riposo per settimana), settimana 18 tutta divisionale.
//
// Formula avversari (come NFL):
//   6 division (andata/ritorno contro le 3 rivali)
// + 4 contro un'intera division della stessa conference (rotazione 3 anni)
// + 4 contro un'intera division dell'altra conference (rotazione 4 anni)
// + 2 "position": stessa posizione dell'anno prima nelle altre due
//     division della conference
// + 1 "extra" interconference: stessa posizione nella division
//     dell'altra conference affrontata due anni prima
// Casa/trasferta: 9 in casa alla conference che ospita la partita
// extra, 8 all'altra; si alterna ogni stagione (levante ospita
// l'extra nelle stagioni pari, ponente nelle dispari).
//
// Il calendario e' costruito da 4 template canonici precalcolati e
// verificati dai test (accoppiamento divisionale A/C oppure B x
// rotazione interconference pari/dispari): ogni stagione e' una
// rinomina delle division/slot dei template, quindi le proprieta'
// (bye settimane 5-12, serie casa/trasferta max 3, rivincite
// divisionali distanti almeno 6 settimane, settimana 18
// divisionale) valgono per
// costruzione. Le partite divisionali sono mischiate e
// distribuite: per ogni squadra esattamente 2 in ciascun terzo
// di stagione (settimane 1-6, 7-12, 13-18), 3 nelle prime 9 e
// 3 nelle ultime 9, mai più di 6 settimane tra una divisionale
// e la successiva. Le fixture restituite non hanno date/slot: li
// assegna season/calendar.
//
// Classifiche: percentuale vittorie (pareggio = 0.5) e tiebreaker
// NFL integrali, separati per division e wild card, inclusi i casi
// con 3+ squadre (sweep negli scontri diretti, riduzione alla
// migliore di ogni division per le wild card, ritorno alla
// procedura a 2 quando restano due squadre). Ultimo criterio:
// sorteggio deterministico dal seed dello stato.

export const CONFERENCES = ['levante', 'ponente'];
export const DIVISIONS = ['est', 'nord', 'sud', 'ovest'];
export const LEAGUE_TEAMS_COUNT = 32;
export const PLAYOFF_TEAMS_PER_CONFERENCE = 7;
export const LEAGUE_REGULAR_WEEKS = 18;
export const LEAGUE_GAMES_PER_TEAM = 17;

const CONFERENCE_LABELS = { levante: 'East', ponente: 'West' };
const DIVISION_LABELS = { est: 'Atlantic', nord: 'Central', sud: 'Pacific', ovest: 'Mountain' };

// Accoppiamenti divisionali intra-conference, rotazione triennale:
// indice = stagione mod 3. A: est-nord/sud-ovest, B: est-sud/
// nord-ovest, C: est-ovest/nord-sud. Ogni division affronta a turno
// le altre tre.
const INTRA_PAIRING_TYPES = ['A', 'B', 'C'];

// Template canonici. Squadra canonica: indice 0-31 in base32
// (0-9a-v) = conference*16 + division*4 + slot, dove slot =
// posizione nella division l'anno prima (0 = prima). Ogni partita:
// "<casa><trasferta><categoria>", categoria d=division,
// i=intra-conference, x=inter-conference, p=position,
// e=extra-interconference. Una stringa per settimana (1-18).
const TEMPLATE_ALPHABET = '0123456789abcdefghijklmnopqrstuv';
const TEMPLATE_CATEGORIES = {
  d: 'division',
  i: 'intra-conference',
  x: 'inter-conference',
  p: 'position',
  e: 'extra-interconference',
};
const SCHEDULE_TEMPLATES = {
  // Accoppiamento A/C, rotazione interconference pari (extra in
  // casa per il levante: 9 partite casalinghe a levante, 8 ponente).
  'A-even': [
    '19p 24i 30d 56d b8d eme fai gki hid jli n7x pod qui rvi scx tdx',
    '1jx 2ix 4nx 5mx 63i 70i 8ox a9d edd fcd khi lgi qbx rpd usd vtd',
    '08p 1hx 26i 47d 95p bpx cvx dai i3x jgd lnd mkd oqd sex tfx uri',
    '31d 72i 84p 9bd aox dfd ecd gmi h0x jrp k6x lii n5x pti qsi uvd',
    '02d 5dp 6lx a8d b7p c9i f3p hgd iki mnd oui rqd std vjp',
    '21d 3hx 46d 75d 9px brx c0p f8i gop jid kld nvp tqi uex',
    '5te 61i 8ei 9he aie bfi dcd g3x knd l7x m4x qpd rod svd',
    '0oe 15i 23d 4se 7kx 89d ctx dux fed hjd igd lmd pax vqi',
    '01d 3re 54d 76d 8ge abd cke e2p hpp jni osi qmp utd vdx',
    '17i 2gx 4lx 50i 6ep aci b9d d8i fne ihd mji prd qod sud',
    '03d 1pe 74d 8ad 9rx ded fux hli j2x ksp m6x nii obx tvd',
    '04i 12d 3bp 65d aqx cfd dsx e9i gjd kmd nld pvi rti uip',
    '20d 43i 7fp 9di a6p bje etx g1x hni imi l5x okp pqd r8x ucx vsd',
    '0gx 2ap 37i 5kx 64d 8bd ced dle i1x jhd mup q9x rnp spi toi vfx',
    '06i 35i 41i 7mx 8ci 9ad bdi evx fsx h2x iqp kji ngi ord plp tud',
    '13d 52i 6nx 7ve 8qx aei cbi fdd gid j0x k4x ltp mhi o9x sri upi',
    '0ix 2qe 3jx 4cp 57d 6ue 9fi d1p ebi mld nkd p8x rax sgp thp voi',
    '10d 32d 45d 67d 98d bad cdd efd ghd ijd lkd nmd opd qrd tsd vud',
  ],
  // Accoppiamento A/C, rotazione interconference dispari (extra in
  // casa per il ponente).
  'A-odd': [
    '0mx 3nx 46d 5ox 8ad b9d cfd gki hdx jrp l2x p7x qee t1e uip vsd',
    '15i 20d a6p b7p ded f3p gcx hjd imi knd l9e osi prd q4x tud v8x',
    '26i 31d 4cp 75d 9vx dai ejx hfx igd k8e mld n0x qod rti spi ubx',
    '0kx 43i 5qx 6rx 7fp 9ad b8d dcd e2p ihd jli m1x ngi oui pvi std',
    '06i 19p 5dp 74d 8sx aux cbi fed gjd khi lii mnd rqd v3e',
    '21d 30d 65d 84p bfi dgx e9i hni j7e kld pod qmp tax uvd',
    '35i 6px 70i 9bd a8d ced fdd gmi jid nvp qsi rod thp u2e',
    '02d 41i 76d 8ci 9di btx hgd iex lnd m3x okp pqd sri vax',
    '13d 2ap 54d c9i ebi hpp iqp jfx kmd l0x o6x rnp sud vtd',
    '1lx 4px 89d abd edd fcd gid h5e ksp mji n2x qui r7x toi',
    '08p 37i 52i 64d 9fi d1p icx jhd lgi nkd oqd pti svd uri',
    '01d 23d 57d 6ep asx bvx dix f8i g4e kji lmd oce rpd utd',
    '1nx 3lx 4rx 56d 72i 8bd c0p ehx fai iki jgd mup pde s9x tqi voi',
    '24i 61i 7ox 8ux 95p cjx dfd gex hid k3x ltp mae nbe qpd rvi s0e',
    '17i 2kx 3bp 50i a9d ecd i6e jdx mhi nld o4x rfe sgp t8x upi vqi',
    '03d 2mx 47d 8ei 9tx aci bdi fgx hli k1x nii ord p5x q6x usd vjp',
    '04i 12d 63i 7qx aei chx d8i fix gop jni mkd plp r5x sbx tvd u9x',
    '10d 32d 45d 67d 98d bad cdd efd ghd ijd lkd nmd opd qrd tsd vud',
  ],
  // Accoppiamento B (est-sud/nord-ovest), rotazione pari.
  'B-even': [
    '20d 31d 4ei 5mx 6ue 7bp 89d aox dle igd jpi nkd qhi rvp scx tfx',
    '0ai 3hx 57d 64d 92i brx cfd ded i1x jnp kui lti oqd p8x sgp vmi',
    '0ix 15p 3bi 4nx 7di a8d cke e2p f6i goi hjd mld q9x rpd usd vtd',
    '21d 47d 56d 83i b9d dcd eme fsx gkp ioi j0x nvi pqd rax thp uli',
    '1pe 30d 6ci 7ve 8ox 9dp b2i fed hgd jid k4x l5x nrp tud',
    '08i 1jx 4ci 5di 7fi 9he abd gqi lnd mkd ord pii svd uex',
    '01d 23d 6ap 9rx b8d c7i dfd e5i hpi imp jgd ksi nti qup',
    '26p 3jx 54d 7mx a9d b0i ecd g1x hid pod rqd sli tki vdx',
    '19i 76d 8cp aep f4i i3x j2x kld mnd ohi qbx rgi std uvd',
    '13d 2gx 4se 5kx 6nx 8ad 9bd ctx edd h0x lpp mui qod vfx',
    '02d 39i 46d 75d 8qx a1i dsx fcd gid lvi oji prd tmi uni',
    '0oe 2ai 37p 5fi 6ei bpx d4i iqi jhd kmd nld r8x sud tvd',
    '12d 6lx 7kx 8bd 90i a3i cvx etx fdd hri m4x n5x osp pgi qji uip',
    '0gx 1hx 2ix 3re 48p 5te 9ad ced dux fne k6x l7x msi obx qpd vjp',
    '03d 4lx 65d 81i 9px aie bfp gjd h2x mqp n7x rod sex tdx ucx vki',
    '1bi 28i 59p 74d aqx c0p d6i evx fux g3x ihd jri kop lmd ptp sni',
    '04p 2qe 8ge bje c5i d1p e7i f3p hlp knd m6x o9x pax rii utd vsd',
    '10d 32d 45d 67d 98d bad cdd efd ghd ijd lkd nmd opd qrd tsd vud',
  ],
  // Accoppiamento B, rotazione dispari.
  'B-odd': [
    '47d 90i a3i b8d fcd gex hlp iqi jdx kmd n2x o6x p5x rvp sud t1e',
    '04p 12d 65d 7bp 8ux a9d chx dix f3p gkp jnp lpp msi qee rod vtd',
    '19i 28i 30d 4ci 5ox 6rx 7fi edd hjd igd nkd qpd sbx tax uli vmi',
    '39i 57d 8ad b2i d6i hfx iex jri k1x mld n0x oce pgi q4x svd utd',
    '1nx 23d 64d 7qx 9bd asx ecd fdd k8e lvi ohi pii r5x tmi',
    '01d 2ai 4ei 8sx btx c7i f6i gjd hid mui nld oqd rpd vki',
    '13d 5di 89d abd e2p gcx jfx kop l0x nrp p7x qhi std uvd',
    '20d 3bi 76d d4i e5i hpi jid kld mnd rqd sgp t8x u9x vax',
    '0kx 1bi 54d 92i aux dcd fed hgd i6e m3x pod r7x sli vjp',
    '03d 21d 4px 59p 6ap 7di 8cp goi imp knd qji rfe tvd usd',
    '3nx 46d 75d 81i 9tx bvx c0p ejx fgx hdx lmd ord pqd uip',
    '15p 26p 3lx a8d b9d ced dfd gid jhd kui mqp nti o4x s0e',
    '0mx 2kx 4rx 5fi 6px 83i a1i dgx ehx icx j7e l9e nbe qod tud vsd',
    '31d 6ei 74d 9dp b0i c5i fix gqi hri ksi lnd mae oji ptp u2e v8x',
    '02d 1lx 48p 56d 9ad bfp cjx e7i ioi mkd pde qup rgi sni thp v3e',
    '08i 2mx 5qx 6ci 7ox aep d1p f4i ihd jgd k3x lti nvi prd s9x ubx',
    '0ai 37p 8bd 9vx cfd ded g4e h5e jpi l2x m1x osp q6x rii tki uni',
    '10d 32d 45d 67d 98d bad cdd efd ghd ijd lkd nmd opd qrd tsd vud',
  ],
};

export function divisionKey(team, division) {
  if (typeof team === 'string') return `${team}-${division}`;
  return `${team.conference}-${team.division}`;
}

export function conferenceLabel(conference) {
  const key = typeof conference === 'string' ? conference : conference?.conference;
  return CONFERENCE_LABELS[key] ?? key ?? '';
}

// divisionLabel('est') -> 'Atlantic'; divisionLabel(team) -> 'East Atlantic'. ID interni invariati (salvataggi).
export function divisionLabel(division) {
  if (typeof division === 'string') return DIVISION_LABELS[division] ?? division;
  if (division && typeof division === 'object') {
    const base = DIVISION_LABELS[division.division] ?? division.division ?? '';
    return division.conference ? `${conferenceLabel(division.conference)} ${base}` : base;
  }
  return '';
}

function validateTeams(teams) {
  if (!Array.isArray(teams) || teams.length !== LEAGUE_TEAMS_COUNT) {
    throw new Error(`La lega richiede ${LEAGUE_TEAMS_COUNT} squadre`);
  }
  const ids = new Set();
  const counts = new Map();
  for (const team of teams) {
    if (!team || team.id === undefined || team.id === null) {
      throw new Error('Ogni squadra deve avere un id');
    }
    if (ids.has(team.id)) throw new Error(`Id squadra duplicato: ${team.id}`);
    ids.add(team.id);
    if (!CONFERENCES.includes(team.conference)) {
      throw new Error(`Conference non valida per ${team.id}: ${team.conference}`);
    }
    if (!DIVISIONS.includes(team.division)) {
      throw new Error(`Division non valida per ${team.id}: ${team.division}`);
    }
    const key = divisionKey(team);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  for (const conference of CONFERENCES) {
    for (const division of DIVISIONS) {
      const key = `${conference}-${division}`;
      if (counts.get(key) !== 4) {
        throw new Error(`La division ${key} deve avere 4 squadre`);
      }
    }
  }
  return teams;
}

// Posizioni dell'anno prima nella division (1-4), da formati
// flessibili: Map/oggetto teamId -> posizione, Map/oggetto
// divisionKey -> [teamId in ordine], oggetto annidato
// {levante: {est: [ids]}}, array di righe {teamId, position}.
// Senza indicazioni: ordine di slot nella division (slot
// `conference-division-1..4`), così la squadra utente, prima in
// lista, non risulta sempre "prima l'anno scorso"; senza slot,
// ordine di apparizione. Posizioni parziali: le restanti sono
// riempite nello stesso ordine.
function slotOrder(team) {
  const match = /-(\d+)$/.exec(team?.slot ?? '');
  return match ? Number(match[1]) : 99;
}

function resolvePreviousPositions(teams, input) {
  const specified = new Map();
  const teamIds = new Set(teams.map((team) => team.id));
  const setPosition = (teamId, position) => {
    const value = Number(position?.position ?? position?.divisionRank ?? position?.rank ?? position);
    if (!teamIds.has(teamId) || !Number.isInteger(value) || value < 1 || value > 4) return;
    specified.set(teamId, value);
  };
  const readDivisionList = (ids) => {
    if (Array.isArray(ids)) ids.forEach((teamId, index) => setPosition(teamId, index + 1));
  };
  const readEntry = (key, value) => {
    if (teamIds.has(key)) { setPosition(key, value); return; }
    if (Array.isArray(value)) { readDivisionList(value); return; }
    if (value && typeof value === 'object') {
      for (const [subKey, subValue] of Object.entries(value)) readEntry(subKey, subValue);
    }
  };
  if (input instanceof Map) {
    for (const [key, value] of input) readEntry(key, value);
  } else if (Array.isArray(input)) {
    for (const row of input) {
      if (Array.isArray(row) && row.length === 2) setPosition(row[0], row[1]);
      else if (row && typeof row === 'object') {
        setPosition(row.teamId ?? row.id, row.position ?? row.divisionRank ?? row.rank);
      }
    }
  } else if (input && typeof input === 'object') {
    for (const [key, value] of Object.entries(input)) readEntry(key, value);
  }
  // Fallback: campo sulla squadra stessa.
  for (const team of teams) {
    if (!specified.has(team.id)) {
      const own = team.previousDivisionPosition ?? team.divisionPosition ?? team.previousPosition;
      if (own !== undefined) setPosition(team.id, own);
    }
  }
  const positions = new Map();
  for (const conference of CONFERENCES) {
    for (const division of DIVISIONS) {
      const members = teams
        .map((team, index) => ({ team, index }))
        .filter(({ team }) => team.conference === conference && team.division === division)
        .sort((a, b) => slotOrder(a.team) - slotOrder(b.team) || a.index - b.index)
        .map(({ team }) => team);
      const used = new Set();
      for (const team of members) {
        const position = specified.get(team.id);
        if (position !== undefined) {
          if (used.has(position)) {
            throw new Error(
              `Posizione precedente duplicata in ${conference}-${division}: ${position}`,
            );
          }
          used.add(position);
          positions.set(team.id, position);
        }
      }
      const free = [1, 2, 3, 4].filter((position) => !used.has(position));
      for (const team of members) {
        if (!positions.has(team.id)) positions.set(team.id, free.shift());
      }
    }
  }
  return positions;
}

// Calendario stagione regolare: 272 fixture base senza date/slot
// (li assegna season), ordinate per settimana. Ogni fixture:
// {id, season, stage:'regular', round, homeId, awayId, category,
//  played:false, score:null, winnerId:null, seed, boxScore:null}.
export function createLeagueSchedule(teams, season = 2026, { previousDivisionPositions } = {}) {
  validateTeams(teams);
  if (!Number.isInteger(season)) throw new Error(`Stagione non valida: ${season}`);
  const positions = resolvePreviousPositions(teams, previousDivisionPositions);
  // Squadra per (conference, division, posizione precedente).
  const bySlot = new Map();
  for (const team of teams) {
    bySlot.set(`${team.conference}|${team.division}|${positions.get(team.id) - 1}`, team.id);
  }
  const pairingType = INTRA_PAIRING_TYPES[((season % 3) + 3) % 3];
  const interShift = ((season % 4) + 4) % 4;
  const template = SCHEDULE_TEMPLATES[
    `${pairingType === 'B' ? 'B' : 'A'}-${interShift % 2 === 0 ? 'even' : 'odd'}`
  ];
  // Rinominazione division canoniche -> reali: per il levante una
  // rotazione k (1 solo per l'accoppiamento C, che e' A ruotato),
  // per il ponente k + c con c in {0,2} pari allo scarto tra la
  // rotazione interconference della stagione e quella del template.
  const rotationLevante = pairingType === 'C' ? 1 : 0;
  const rotationPonente = rotationLevante + (interShift - (interShift % 2));
  const actualTeamId = (canonicalIndex) => {
    const conference = CONFERENCES[Math.floor(canonicalIndex / 16)];
    const canonicalDivision = Math.floor((canonicalIndex % 16) / 4);
    const slot = canonicalIndex % 4;
    const rotation = conference === 'levante' ? rotationLevante : rotationPonente;
    const division = DIVISIONS[(canonicalDivision + rotation) % 4];
    return bySlot.get(`${conference}|${division}|${slot}`);
  };
  const fixtures = [];
  template.forEach((week, weekIndex) => {
    const round = weekIndex + 1;
    week.split(' ').forEach((code, index) => {
      const homeId = actualTeamId(TEMPLATE_ALPHABET.indexOf(code[0]));
      const awayId = actualTeamId(TEMPLATE_ALPHABET.indexOf(code[1]));
      fixtures.push({
        id: `${season}-regular-${round}-${index + 1}`,
        season,
        stage: 'regular',
        round,
        homeId,
        awayId,
        category: TEMPLATE_CATEGORIES[code[2]],
        played: false,
        score: null,
        winnerId: null,
        seed: `${season}-regular-${round}-${homeId}-${awayId}`,
        boxScore: null,
      });
    });
  });
  return fixtures;
}

// ------------------------------------------------------------------
// Record e contesto tiebreaker
// ------------------------------------------------------------------

function emptyRecord(team) {
  return {
    teamId: team.id,
    team,
    conference: team.conference,
    division: team.division,
    played: 0, wins: 0, losses: 0, ties: 0, pct: 0,
    pointsFor: 0, pointsAgainst: 0, pointDiff: 0,
    divisionPlayed: 0, divisionWins: 0, divisionLosses: 0, divisionTies: 0, divisionPct: 0,
    conferencePlayed: 0, conferenceWins: 0, conferenceLosses: 0, conferenceTies: 0,
    conferencePct: 0,
    homeWins: 0, homeLosses: 0, homeTies: 0,
    awayWins: 0, awayLosses: 0, awayTies: 0,
    touchdownsFor: 0, touchdownsAgainst: 0, netTouchdowns: 0,
    games: [],
  };
}

function fixtureTouchdowns(fixture) {
  const teams = fixture.boxScore?.teams ?? fixture.boxScore?.stats;
  if (!Array.isArray(teams) || teams.length < 2) return [0, 0];
  // Contratto: touchdown = touchdowns + defensiveTouchdowns.
  return teams.slice(0, 2).map(
    (stats) => (Number(stats?.touchdowns) || 0) + (Number(stats?.defensiveTouchdowns) || 0),
  );
}

// Record da sole partite di stagione regolare giocate. Ritorna una
// Map teamId -> record (come computeRecords in season.js).
export function computeLeagueRecords(state) {
  const teams = state?.teams ?? [];
  const teamById = new Map(teams.map((team) => [team.id, team]));
  const records = new Map(teams.map((team) => [team.id, emptyRecord(team)]));
  const fixtures = [...(state?.schedule ?? [])]
    .filter((fixture) => fixture.stage === 'regular' && fixture.played
      && Array.isArray(fixture.score) && fixture.score.length >= 2)
    .sort((a, b) => (a.round ?? 0) - (b.round ?? 0));
  for (const fixture of fixtures) {
    const home = records.get(fixture.homeId);
    const away = records.get(fixture.awayId);
    if (!home || !away) continue;
    const [homePoints, awayPoints] = fixture.score.map(Number);
    const [homeTouchdowns, awayTouchdowns] = fixtureTouchdowns(fixture);
    const result = homePoints > awayPoints ? 'W' : homePoints < awayPoints ? 'L' : 'T';
    const sides = [
      {
        record: home, opponentId: fixture.awayId, outcome: result, isHome: true,
        pointsFor: homePoints, pointsAgainst: awayPoints,
        touchdownsFor: homeTouchdowns, touchdownsAgainst: awayTouchdowns,
      },
      {
        record: away, opponentId: fixture.homeId, isHome: false,
        outcome: result === 'W' ? 'L' : result === 'L' ? 'W' : 'T',
        pointsFor: awayPoints, pointsAgainst: homePoints,
        touchdownsFor: awayTouchdowns, touchdownsAgainst: homeTouchdowns,
      },
    ];
    for (const side of sides) {
      const record = side.record;
      const opponent = teamById.get(side.opponentId);
      const sameDivision = opponent
        && opponent.conference === record.conference
        && opponent.division === record.division;
      const sameConference = opponent && opponent.conference === record.conference;
      record.played++;
      record.pointsFor += side.pointsFor;
      record.pointsAgainst += side.pointsAgainst;
      record.touchdownsFor += side.touchdownsFor;
      record.touchdownsAgainst += side.touchdownsAgainst;
      if (side.outcome === 'W') record.wins++;
      else if (side.outcome === 'L') record.losses++;
      else record.ties++;
      if (side.isHome) {
        if (side.outcome === 'W') record.homeWins++;
        else if (side.outcome === 'L') record.homeLosses++;
        else record.homeTies++;
      } else if (side.outcome === 'W') record.awayWins++;
      else if (side.outcome === 'L') record.awayLosses++;
      else record.awayTies++;
      if (sameDivision) {
        record.divisionPlayed++;
        if (side.outcome === 'W') record.divisionWins++;
        else if (side.outcome === 'L') record.divisionLosses++;
        else record.divisionTies++;
      }
      if (sameConference) {
        record.conferencePlayed++;
        if (side.outcome === 'W') record.conferenceWins++;
        else if (side.outcome === 'L') record.conferenceLosses++;
        else record.conferenceTies++;
      }
      record.games.push({
        opponentId: side.opponentId,
        outcome: side.outcome,
        pointsFor: side.pointsFor,
        pointsAgainst: side.pointsAgainst,
        touchdownsFor: side.touchdownsFor,
        touchdownsAgainst: side.touchdownsAgainst,
        divisionGame: Boolean(sameDivision),
        conferenceGame: Boolean(sameConference),
        round: fixture.round ?? null,
      });
    }
  }
  const pctOf = (wins, ties, played) => (played ? (wins + ties / 2) / played : 0);
  for (const record of records.values()) {
    record.pct = pctOf(record.wins, record.ties, record.played);
    record.divisionPct = pctOf(record.divisionWins, record.divisionTies, record.divisionPlayed);
    record.conferencePct = pctOf(
      record.conferenceWins, record.conferenceTies, record.conferencePlayed,
    );
    record.pointDiff = record.pointsFor - record.pointsAgainst;
    record.netTouchdowns = record.touchdownsFor - record.touchdownsAgainst;
  }
  return records;
}

const EPS = 1e-12;

function hashString(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  hash ^= hash >>> 13;
  hash = Math.imul(hash, 0x5bd1e995);
  hash ^= hash >>> 15;
  return hash >>> 0;
}

function buildContext(state) {
  const teams = validateTeams(state?.teams ?? []);
  const records = computeLeagueRecords(state);
  const teamById = new Map(teams.map((team) => [team.id, team]));
  const ctx = {
    state,
    teams,
    teamById,
    records,
    divisionRank: new Map(),
    divisionReason: new Map(),
    conferenceRank: new Map(),
    conferenceReason: new Map(),
    seed: new Map(),
    playoffStatus: new Map(),
    clinchedDivision: new Map(),
    clinchedPlayoff: new Map(),
    strengthOfVictory: new Map(),
    strengthOfSchedule: new Map(),
    combinedRank: { conference: new Map(), league: new Map() },
  };
  // Strength of victory / schedule: percentuale combinata degli
  // avversari battuti (pareggio = mezzo avversario) / di tutti gli
  // avversari, contando ogni partita (rivali divisionali due volte).
  for (const team of teams) {
    const record = records.get(team.id);
    let sovNumerator = 0; let sovDenominator = 0;
    let sosNumerator = 0; let sosDenominator = 0;
    for (const game of record.games) {
      const opponent = records.get(game.opponentId);
      if (!opponent || !opponent.played) continue;
      const opponentValue = opponent.wins + opponent.ties / 2;
      sosNumerator += opponentValue;
      sosDenominator += opponent.played;
      const weight = game.outcome === 'W' ? 1 : game.outcome === 'T' ? 0.5 : 0;
      sovNumerator += weight * opponentValue;
      sovDenominator += weight * opponent.played;
    }
    ctx.strengthOfVictory.set(team.id, sovDenominator ? sovNumerator / sovDenominator : 0);
    ctx.strengthOfSchedule.set(team.id, sosDenominator ? sosNumerator / sosDenominator : 0);
  }
  // Classifica combinata punti segnati/subiti: somma dei ranghi
  // (1 = migliore; pari merito = stesso rango) in conference e lega.
  const combinedFor = (scopeTeams) => {
    const rankBy = (valueOf, descending) => {
      const sorted = [...scopeTeams].sort((a, b) => (descending
        ? valueOf(b) - valueOf(a) : valueOf(a) - valueOf(b)));
      const ranks = new Map();
      sorted.forEach((team, index) => {
        if (index > 0 && valueOf(team) === valueOf(sorted[index - 1])) {
          ranks.set(team.id, ranks.get(sorted[index - 1].id));
        } else {
          ranks.set(team.id, index + 1);
        }
      });
      return ranks;
    };
    const scored = rankBy((team) => records.get(team.id).pointsFor, true);
    const allowed = rankBy((team) => records.get(team.id).pointsAgainst, false);
    return new Map(scopeTeams.map(
      (team) => [team.id, scored.get(team.id) + allowed.get(team.id)],
    ));
  };
  for (const conference of CONFERENCES) {
    const scope = teams.filter((team) => team.conference === conference);
    for (const [teamId, value] of combinedFor(scope)) {
      ctx.combinedRank.conference.set(teamId, value);
    }
  }
  ctx.combinedRank.league = combinedFor(teams);
  // Ranghi divisionali prima: servono alla riduzione wild card.
  for (const conference of CONFERENCES) {
    for (const division of DIVISIONS) {
      const ids = teams
        .filter((team) => team.conference === conference && team.division === division)
        .map((team) => team.id);
      const { order, reasons } = rankCandidates(ctx, ids, 'division');
      order.forEach((teamId, index) => {
        ctx.divisionRank.set(teamId, index + 1);
        ctx.divisionReason.set(teamId, reasons.get(teamId));
      });
    }
  }
  // Conference: campioni di division teste di serie 1-4, poi wild
  // card 5-7 e resto 8-16 con procedura wild card.
  for (const conference of CONFERENCES) {
    const champions = DIVISIONS.map((division) => teams.find(
      (team) => team.conference === conference && team.division === division
        && ctx.divisionRank.get(team.id) === 1,
    ).id);
    const rest = teams
      .filter((team) => team.conference === conference && !champions.includes(team.id))
      .map((team) => team.id);
    const seeded = rankCandidates(ctx, champions, 'wildcard');
    const others = rankCandidates(ctx, rest, 'wildcard');
    const order = [...seeded.order, ...others.order];
    order.forEach((teamId, index) => {
      ctx.conferenceRank.set(teamId, index + 1);
      ctx.conferenceReason.set(
        teamId,
        seeded.reasons.get(teamId) ?? others.reasons.get(teamId),
      );
      const seed = index < PLAYOFF_TEAMS_PER_CONFERENCE ? index + 1 : null;
      ctx.seed.set(teamId, seed);
      ctx.playoffStatus.set(
        teamId,
        seed === null ? 'out' : seed <= 4 ? 'division-champion' : 'wild-card',
      );
    });
  }
  computeClinched(ctx);
  return ctx;
}

// Certezze matematiche (* playoff, x titolo Division) senza falsi
// positivi: punti = vittorie + mezzo pareggio; una squadra puo'
// ancora raggiungere chi ha punti massimi (attuali + partite
// rimaste) maggiori o uguali ai punti attuali dell'altra, perche'
// a pari punti il tiebreaker potrebbe ribaltare l'ordine. Il
// titolo Division e' certo anche con un solo rivale che puo' al
// massimo pareggiare i punti, se il tiebreaker a due e' gia'
// garantito dagli scontri diretti completati (o, a scontri pari,
// dal record in Division ormai irraggiungibile). Per i playoff:
// chi non vince la Division puo' essere scavalcato in wild card
// solo da non-campioni; in ogni Division il campione esce dal
// gruppo wild card, quindi i possibili scavalcatori sono al
// massimo (squadre che possono raggiungere i suoi punti - 1) per
// Division. Se sono al massimo 2, il posto wild card e' certo.
// Criterio prudente: puo' ritardare una certezza che dipende da
// tiebreaker multipli o incroci di calendario, mai anticiparla.
function computeClinched(ctx) {
  const remaining = new Map(ctx.teams.map((team) => [team.id, 0]));
  const divisionRemaining = new Map(ctx.teams.map((team) => [team.id, 0]));
  for (const fixture of ctx.state?.schedule ?? []) {
    if (fixture.stage !== 'regular' || fixture.played) continue;
    for (const teamId of [fixture.homeId, fixture.awayId]) {
      if (!remaining.has(teamId)) continue;
      remaining.set(teamId, remaining.get(teamId) + 1);
      const opponentId = teamId === fixture.homeId ? fixture.awayId : fixture.homeId;
      const team = ctx.teamById.get(teamId);
      const opponent = ctx.teamById.get(opponentId);
      if (opponent && opponent.conference === team.conference
        && opponent.division === team.division) {
        divisionRemaining.set(teamId, divisionRemaining.get(teamId) + 1);
      }
    }
  }
  const points = (teamId) => {
    const record = ctx.records.get(teamId);
    return record.wins + record.ties / 2;
  };
  const maxPoints = (teamId) => points(teamId) + remaining.get(teamId);
  const guaranteedTiebreak = (teamId, rivalId) => {
    const games = ctx.records.get(teamId).games
      .filter((game) => game.opponentId === rivalId);
    const remainingVsRival = (ctx.state?.schedule ?? []).some((fixture) =>
      fixture.stage === 'regular' && !fixture.played
      && ((fixture.homeId === teamId && fixture.awayId === rivalId)
        || (fixture.homeId === rivalId && fixture.awayId === teamId)));
    if (!games.length || remainingVsRival) return false;
    const headToHeadPct = pctOfGames(games);
    const rivalPct = 1 - headToHeadPct;
    if (headToHeadPct > rivalPct + EPS) return true;
    if (Math.abs(headToHeadPct - rivalPct) > EPS) return false;
    const divisionPctRange = (id) => {
      const record = ctx.records.get(id);
      const total = record.divisionPlayed + divisionRemaining.get(id);
      const earned = record.divisionWins + record.divisionTies / 2;
      return total
        ? { min: earned / total, max: (earned + divisionRemaining.get(id)) / total }
        : { min: 0, max: 0 };
    };
    return divisionPctRange(teamId).min > divisionPctRange(rivalId).max + EPS;
  };
  for (const team of ctx.teams) {
    const rivals = ctx.teams.filter((candidate) =>
      candidate.id !== team.id
      && candidate.conference === team.conference
      && candidate.division === team.division);
    const canCatch = rivals.filter(
      (rival) => maxPoints(rival.id) >= points(team.id) - EPS,
    );
    const divisionDone = remaining.get(team.id) === 0
      && rivals.every((rival) => remaining.get(rival.id) === 0);
    // Piu' rivali possono al massimo pareggiare i punti: titolo
    // certo solo se li ha battuti tutti in ogni scontro diretto
    // completato (sweep nel gruppo a pari punti, primo passo del
    // tiebreaker divisionale a 3+ squadre).
    const sweptAllCatchers = canCatch.length > 0
      && canCatch.every((rival) => {
        if (maxPoints(rival.id) > points(team.id) + EPS) return false;
        const games = ctx.records.get(team.id).games
          .filter((game) => game.opponentId === rival.id);
        const remainingVsRival = (ctx.state?.schedule ?? []).some((fixture) =>
          fixture.stage === 'regular' && !fixture.played
          && ((fixture.homeId === team.id && fixture.awayId === rival.id)
            || (fixture.homeId === rival.id && fixture.awayId === team.id)));
        return games.length > 0 && !remainingVsRival
          && games.every((game) => game.outcome === 'W');
      });
    const clinchedDivision = divisionDone
      ? ctx.divisionRank.get(team.id) === 1
      : canCatch.length === 0
        || sweptAllCatchers
        || (canCatch.length === 1
          && maxPoints(canCatch[0].id) <= points(team.id) + EPS
          && guaranteedTiebreak(team.id, canCatch[0].id));
    ctx.clinchedDivision.set(team.id, clinchedDivision);
  }
  for (const team of ctx.teams) {
    if (ctx.clinchedDivision.get(team.id)) {
      ctx.clinchedPlayoff.set(team.id, true);
      continue;
    }
    const conferenceTeams = ctx.teams
      .filter((candidate) => candidate.conference === team.conference);
    const conferenceDone = conferenceTeams
      .every((candidate) => remaining.get(candidate.id) === 0);
    if (conferenceDone) {
      ctx.clinchedPlayoff.set(team.id, ctx.seed.get(team.id) !== null);
      continue;
    }
    let possibleBlockers = 0;
    for (const division of DIVISIONS) {
      const count = conferenceTeams.filter((candidate) =>
        candidate.id !== team.id
        && candidate.division === division
        && maxPoints(candidate.id) >= points(team.id) - EPS).length;
      possibleBlockers += Math.max(0, count - 1);
    }
    ctx.clinchedPlayoff.set(team.id, possibleBlockers <= 2);
  }
}

function gamesAgainst(ctx, teamId, opponentIds) {
  return ctx.records.get(teamId).games.filter((game) => opponentIds.has(game.opponentId));
}

function pctOfGames(games) {
  if (!games.length) return null;
  const wins = games.filter((game) => game.outcome === 'W').length;
  const ties = games.filter((game) => game.outcome === 'T').length;
  return (wins + ties / 2) / games.length;
}

function commonOpponents(ctx, candidateIds) {
  let common = null;
  for (const teamId of candidateIds) {
    const opponents = new Set(
      ctx.records.get(teamId).games.map((game) => game.opponentId),
    );
    common = common === null
      ? opponents
      : new Set([...common].filter((id) => opponents.has(id)));
  }
  return common ?? new Set();
}

function coinTossValue(ctx, procedure, candidateIds, teamId) {
  const seed = ctx.state?.seed ?? ctx.state?.careerSeed ?? 'tank-bowl';
  const season = ctx.state?.season ?? '';
  const group = [...candidateIds].sort().join(',');
  return hashString(`${seed}|${season}|${procedure}|${group}|${teamId}`);
}

// Passi di tiebreaker: metric(teamId, candidateIds) -> numero
// (piu' alto = meglio) oppure null se il passo non si applica.
function tiebreakSteps(ctx, procedure, candidateCount) {
  const record = (teamId) => ctx.records.get(teamId);
  const headToHead = {
    label: 'Scontri diretti',
    metric: (teamId, candidates) => pctOfGames(
      gamesAgainst(ctx, teamId, new Set(candidates.filter((id) => id !== teamId))),
    ),
  };
  const sweep = { label: 'Scontri diretti (sweep)', sweep: true };
  // Nessuna partita in division/conference = percentuale 0, come
  // da record ufficiale (non passo saltato).
  const divisionPct = {
    label: 'Record in Division',
    metric: (teamId) => record(teamId).divisionPct,
  };
  const conferencePct = {
    label: 'Record in Conference',
    metric: (teamId) => record(teamId).conferencePct,
  };
  const commonPct = (minimum) => ({
    label: 'Record contro avversari comuni',
    metric: (teamId, candidates) => {
      const games = gamesAgainst(ctx, teamId, commonOpponents(ctx, candidates));
      return games.length >= minimum ? pctOfGames(games) : null;
    },
  });
  const strengthOfVictory = {
    label: 'Forza delle vittorie (strength of victory)',
    metric: (teamId) => ctx.strengthOfVictory.get(teamId),
  };
  const strengthOfSchedule = {
    label: 'Forza del calendario (strength of schedule)',
    metric: (teamId) => ctx.strengthOfSchedule.get(teamId),
  };
  const combinedConference = {
    label: 'Classifica combinata punti in Conference',
    metric: (teamId) => -ctx.combinedRank.conference.get(teamId),
  };
  const combinedLeague = {
    label: 'Classifica combinata punti in lega',
    metric: (teamId) => -ctx.combinedRank.league.get(teamId),
  };
  const netPointsCommon = {
    label: 'Differenza punti contro avversari comuni',
    metric: (teamId, candidates) => {
      const games = gamesAgainst(ctx, teamId, commonOpponents(ctx, candidates));
      return games.length
        ? games.reduce((sum, game) => sum + game.pointsFor - game.pointsAgainst, 0)
        : null;
    },
  };
  const netPointsConference = {
    label: 'Differenza punti in Conference',
    metric: (teamId) => record(teamId).games
      .filter((game) => game.conferenceGame)
      .reduce((sum, game) => sum + game.pointsFor - game.pointsAgainst, 0),
  };
  const netPoints = {
    label: 'Differenza punti totale',
    metric: (teamId) => record(teamId).pointDiff,
  };
  const netTouchdowns = {
    label: 'Differenza touchdown totale',
    metric: (teamId) => record(teamId).netTouchdowns,
  };
  const coinToss = {
    label: 'Sorteggio deterministico',
    metric: (teamId, candidates) => coinTossValue(ctx, procedure, candidates, teamId),
  };
  if (procedure === 'division') {
    return [
      ...(candidateCount >= 3 ? [sweep] : [headToHead]),
      divisionPct,
      commonPct(1),
      conferencePct,
      strengthOfVictory,
      strengthOfSchedule,
      combinedConference,
      combinedLeague,
      netPointsCommon,
      netPoints,
      netTouchdowns,
      coinToss,
    ];
  }
  if (procedure === 'wildcard') {
    return [
      ...(candidateCount >= 3 ? [sweep] : [headToHead]),
      conferencePct,
      commonPct(4),
      strengthOfVictory,
      strengthOfSchedule,
      combinedConference,
      combinedLeague,
      netPointsConference,
      netPoints,
      netTouchdowns,
      coinToss,
    ];
  }
  // Lega (conference diverse): nessun criterio NFL ufficiale, si
  // usano i criteri comuni alle due conference.
  return [
    ...(candidateCount >= 3 ? [sweep] : [headToHead]),
    commonPct(1),
    strengthOfVictory,
    strengthOfSchedule,
    combinedLeague,
    netPoints,
    netTouchdowns,
    coinToss,
  ];
}

// Sweep 3+: una squadra ha battuto tutte le altre (almeno una
// partita contro ciascuna, nessuna sconfitta/pareggio) oppure una
// ha perso contro tutte le altre.
function sweepOutcome(ctx, candidateIds) {
  for (const teamId of candidateIds) {
    const others = candidateIds.filter((id) => id !== teamId);
    const beatAll = others.every((opponentId) => {
      const games = gamesAgainst(ctx, teamId, new Set([opponentId]));
      return games.length > 0 && games.every((game) => game.outcome === 'W');
    });
    if (beatAll) return { winnerId: teamId };
  }
  for (const teamId of candidateIds) {
    const others = candidateIds.filter((id) => id !== teamId);
    const lostToAll = others.every((opponentId) => {
      const games = gamesAgainst(ctx, teamId, new Set([opponentId]));
      return games.length > 0 && games.every((game) => game.outcome === 'L');
    });
    if (lostToAll) return { loserId: teamId };
  }
  return null;
}

// Sceglie la migliore tra squadre a pari percentuale con la
// procedura indicata. Se un passo riduce il gruppo a 2 squadre si
// riparte dalla procedura a 2; se lo riduce a 3+ si prosegue con i
// passi successivi (regole NFL).
function selectBest(ctx, candidateIds, procedure) {
  if (candidateIds.length === 1) {
    return { teamId: candidateIds[0], reason: 'Percentuale vittorie' };
  }
  let candidates = [...candidateIds];
  if (procedure === 'wildcard' && candidates.length >= 3) {
    // Riduzione: resta solo la migliore di ogni division.
    const bestByDivision = new Map();
    for (const teamId of candidates) {
      const key = divisionKey(ctx.teamById.get(teamId));
      const current = bestByDivision.get(key);
      if (!current
        || ctx.divisionRank.get(teamId) < ctx.divisionRank.get(current)) {
        bestByDivision.set(key, teamId);
      }
    }
    const reduced = [...bestByDivision.values()];
    if (reduced.length === 1) {
      return {
        teamId: reduced[0],
        reason: 'Migliore della propria Division tra le squadre a pari record',
      };
    }
    if (reduced.length < candidates.length) {
      if (reduced.length === 2) return selectBest(ctx, reduced, procedure);
      candidates = reduced;
    }
  }
  for (const step of tiebreakSteps(ctx, procedure, candidates.length)) {
    if (step.sweep) {
      const outcome = sweepOutcome(ctx, candidates);
      if (outcome?.winnerId) return { teamId: outcome.winnerId, reason: step.label };
      if (outcome?.loserId) {
        const remaining = candidates.filter((id) => id !== outcome.loserId);
        return selectBest(ctx, remaining, procedure);
      }
      continue;
    }
    const values = candidates.map((teamId) => step.metric(teamId, candidates));
    if (values.some((value) => value === null || value === undefined)) continue;
    const best = Math.max(...values);
    const winners = candidates.filter((teamId, index) => Math.abs(values[index] - best) <= EPS);
    if (winners.length === 1) return { teamId: winners[0], reason: step.label };
    if (winners.length < candidates.length) {
      if (winners.length === 2) return selectBest(ctx, winners, procedure);
      candidates = winners;
    }
  }
  // Irrangiungibile: il sorteggio chiude sempre la procedura.
  return { teamId: candidates[0], reason: 'Sorteggio deterministico' };
}

function effectiveProcedure(ctx, candidateIds, procedure) {
  if (procedure !== 'league') return procedure;
  const teams = candidateIds.map((teamId) => ctx.teamById.get(teamId));
  if (teams.every((team) => divisionKey(team) === divisionKey(teams[0]))) return 'division';
  if (teams.every((team) => team.conference === teams[0].conference)) return 'wildcard';
  return 'league';
}

// Ordina un gruppo: percentuale decrescente, a pari percentuale
// selezione con tiebreaker una squadra alla volta (la procedura
// riparte per ogni posto, come da regole NFL).
function rankCandidates(ctx, teamIds, procedure) {
  const remaining = [...teamIds];
  const order = [];
  const reasons = new Map();
  // Chi resta in un gruppo a pari percentuale eredita il criterio
  // che ha separato il gruppo, invece di un generico "percentuale".
  const pendingReason = new Map();
  while (remaining.length) {
    const bestPct = Math.max(...remaining.map((teamId) => ctx.records.get(teamId).pct));
    const group = remaining.filter(
      (teamId) => Math.abs(ctx.records.get(teamId).pct - bestPct) <= EPS,
    );
    const selected = group.length === 1
      ? {
        teamId: group[0],
        reason: pendingReason.get(group[0])?.pct === bestPct
          ? pendingReason.get(group[0]).reason
          : 'Percentuale vittorie',
      }
      : selectBest(ctx, group, effectiveProcedure(ctx, group, procedure));
    if (group.length > 1) {
      for (const teamId of group) {
        if (teamId !== selected.teamId) {
          pendingReason.set(teamId, { pct: bestPct, reason: selected.reason });
        }
      }
    }
    order.push(selected.teamId);
    reasons.set(selected.teamId, selected.reason);
    remaining.splice(remaining.indexOf(selected.teamId), 1);
  }
  return { order, reasons };
}

const PLAYOFF_STATUS_LABELS = {
  'division-champion': 'Campione di Division',
  'wild-card': 'Wild card',
  out: 'Fuori dai playoff',
};

function makeRow(ctx, teamId, { position, tiebreakReason }) {
  const record = ctx.records.get(teamId);
  const team = ctx.teamById.get(teamId);
  return {
    teamId,
    team,
    conference: team.conference,
    division: team.division,
    position,
    played: record.played,
    wins: record.wins,
    losses: record.losses,
    ties: record.ties,
    pct: record.pct,
    pointsFor: record.pointsFor,
    pointsAgainst: record.pointsAgainst,
    pointDiff: record.pointDiff,
    divisionPlayed: record.divisionPlayed,
    divisionWins: record.divisionWins,
    divisionLosses: record.divisionLosses,
    divisionTies: record.divisionTies,
    divisionPct: record.divisionPct,
    conferencePlayed: record.conferencePlayed,
    conferenceWins: record.conferenceWins,
    conferenceLosses: record.conferenceLosses,
    conferenceTies: record.conferenceTies,
    conferencePct: record.conferencePct,
    homeWins: record.homeWins,
    homeLosses: record.homeLosses,
    homeTies: record.homeTies,
    awayWins: record.awayWins,
    awayLosses: record.awayLosses,
    awayTies: record.awayTies,
    touchdownsFor: record.touchdownsFor,
    touchdownsAgainst: record.touchdownsAgainst,
    netTouchdowns: record.netTouchdowns,
    strengthOfVictory: ctx.strengthOfVictory.get(teamId),
    strengthOfSchedule: ctx.strengthOfSchedule.get(teamId),
    divisionRank: ctx.divisionRank.get(teamId),
    conferenceRank: ctx.conferenceRank.get(teamId),
    seed: ctx.seed.get(teamId),
    playoffStatus: ctx.playoffStatus.get(teamId),
    clinchedDivision: Boolean(ctx.clinchedDivision.get(teamId)),
    clinchedPlayoff: Boolean(ctx.clinchedPlayoff.get(teamId)),
    clinchMarker: `${ctx.clinchedPlayoff.get(teamId) ? '*' : ''}${ctx.clinchedDivision.get(teamId) ? 'x' : ''}`,
    playoffStatusLabel: PLAYOFF_STATUS_LABELS[ctx.playoffStatus.get(teamId)],
    tiebreakReason,
    divisionTiebreakReason: ctx.divisionReason.get(teamId),
    conferenceTiebreakReason: ctx.conferenceReason.get(teamId),
  };
}

// Classifica di una division (4 righe, tiebreaker divisionale).
export function rankDivision(state, conference, division) {
  const ctx = buildContext(state);
  const ids = ctx.teams
    .filter((team) => team.conference === conference && team.division === division)
    .map((team) => team.id)
    .sort((a, b) => ctx.divisionRank.get(a) - ctx.divisionRank.get(b));
  if (ids.length !== 4) throw new Error(`Division non valida: ${conference}-${division}`);
  return ids.map((teamId, index) => makeRow(ctx, teamId, {
    position: index + 1,
    tiebreakReason: ctx.divisionReason.get(teamId),
  }));
}

// Classifica di conference (16 righe): teste di serie 1-4 campioni
// di division, 5-7 wild card, 8-16 fuori. A stagione in corso e'
// la proiezione con i risultati attuali.
export function conferenceStandings(state, conference) {
  if (!CONFERENCES.includes(conference)) {
    throw new Error(`Conference non valida: ${conference}`);
  }
  const ctx = buildContext(state);
  const ids = ctx.teams
    .filter((team) => team.conference === conference)
    .map((team) => team.id)
    .sort((a, b) => ctx.conferenceRank.get(a) - ctx.conferenceRank.get(b));
  return ids.map((teamId, index) => makeRow(ctx, teamId, {
    position: index + 1,
    tiebreakReason: ctx.conferenceReason.get(teamId),
  }));
}

// Classifica generale di lega (32 righe) per percentuale e
// tiebreaker; ogni riga conserva divisionRank/conferenceRank/seed.
export function leagueStandings(state) {
  const ctx = buildContext(state);
  const { order, reasons } = rankCandidates(
    ctx, ctx.teams.map((team) => team.id), 'league',
  );
  return order.map((teamId, index) => makeRow(ctx, teamId, {
    position: index + 1,
    tiebreakReason: reasons.get(teamId),
  }));
}

// Teste di serie playoff per conference: [1..7] con 1-4 campioni
// di division e 5-7 wild card.
export function playoffSeeds(state) {
  const ctx = buildContext(state);
  const seeds = {};
  for (const conference of CONFERENCES) {
    seeds[conference] = ctx.teams
      .filter((team) => team.conference === conference && ctx.seed.get(team.id) !== null)
      .sort((a, b) => ctx.seed.get(a.id) - ctx.seed.get(b.id))
      .map((team) => team.id);
  }
  return seeds;
}

// ------------------------------------------------------------------
// Ordine draft
// ------------------------------------------------------------------

const ELIMINATION_STAGE_RANK = {
  wildcard: 1, 'wild-card': 1, 'wild card': 1,
  divisional: 2, division: 2, semifinal: 2, semifinals: 2, semifinali: 2,
  conference: 3, 'conference-championship': 3, 'conference championship': 3,
  final: 4, finale: 4, 'tank-bowl': 4, 'super-bowl': 4, finalist: 4,
  champion: 5, campione: 5, winner: 5,
};

function eliminationRank(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') return value;
  if (typeof value === 'object') {
    return eliminationRank(value.stage ?? value.round ?? value.eliminatedRound ?? value.rank);
  }
  const key = String(value).toLowerCase();
  return ELIMINATION_STAGE_RANK[key] ?? null;
}

// Gruppi di eliminazione playoff: da `eliminated` esplicito
// (Map/oggetto teamId -> stage|round, oppure array di righe
// {teamId, stage}) o inferiti dalle fixture playoff giocate
// (per round crescente; campione per ultimo). Un array di soli id
// e' trattato come ordine di eliminazione gia' deciso.
function eliminationGroups(state, ctx, eliminated) {
  const playoffIds = new Set(
    ctx.teams.filter((team) => ctx.seed.get(team.id) !== null).map((team) => team.id),
  );
  const championId = state?.playoffs?.championId ?? null;
  if (Array.isArray(eliminated) && eliminated.length
    && eliminated.every((item) => typeof item === 'string' || typeof item === 'number')) {
    return {
      orderedIds: eliminated.filter((teamId) => playoffIds.has(teamId)),
      groups: null,
      championId,
    };
  }
  const rankByTeam = new Map();
  const readEntry = (teamId, value) => {
    const rank = eliminationRank(value);
    if (playoffIds.has(teamId) && rank !== null) rankByTeam.set(teamId, rank);
  };
  if (eliminated instanceof Map) {
    for (const [teamId, value] of eliminated) readEntry(teamId, value);
  } else if (Array.isArray(eliminated)) {
    for (const row of eliminated) {
      if (row && typeof row === 'object') readEntry(row.teamId ?? row.id, row);
    }
  } else if (eliminated && typeof eliminated === 'object') {
    for (const [teamId, value] of Object.entries(eliminated)) readEntry(teamId, value);
  }
  if (!rankByTeam.size) {
    const playoffFixtures = (state?.schedule ?? []).filter(
      (fixture) => fixture.stage !== 'regular' && fixture.played && fixture.winnerId,
    );
    for (const fixture of playoffFixtures) {
      const loserId = fixture.winnerId === fixture.homeId ? fixture.awayId : fixture.homeId;
      const rank = fixture.round ?? eliminationRank(fixture.stage) ?? 1;
      if (playoffIds.has(loserId) && !rankByTeam.has(loserId)) {
        rankByTeam.set(loserId, rank);
      }
    }
  }
  const groups = new Map();
  for (const [teamId, rank] of rankByTeam) {
    if (teamId === championId) continue;
    if (!groups.has(rank)) groups.set(rank, []);
    groups.get(rank).push(teamId);
  }
  return {
    orderedIds: null,
    groups: [...groups.entries()].sort((a, b) => a[0] - b[0]).map(([, ids]) => ids),
    championId,
  };
}

// Dentro un gruppo draft: percentuale crescente, poi strength of
// schedule crescente (calendario piu' facile = scelta prima), poi
// chi perde il tiebreaker applicabile sceglie prima.
function draftGroupOrder(ctx, teamIds) {
  const remaining = [...teamIds];
  const order = [];
  while (remaining.length) {
    const worstPct = Math.min(...remaining.map((teamId) => ctx.records.get(teamId).pct));
    let group = remaining.filter(
      (teamId) => Math.abs(ctx.records.get(teamId).pct - worstPct) <= EPS,
    );
    if (group.length > 1) {
      const worstSos = Math.min(
        ...group.map((teamId) => ctx.strengthOfSchedule.get(teamId)),
      );
      group = group.filter(
        (teamId) => Math.abs(ctx.strengthOfSchedule.get(teamId) - worstSos) <= EPS,
      );
    }
    let selectedId = group[0];
    if (group.length > 1) {
      const ranked = rankCandidates(
        ctx, group, effectiveProcedure(ctx, group, 'league'),
      ).order;
      selectedId = ranked[ranked.length - 1];
    }
    order.push(selectedId);
    remaining.splice(remaining.indexOf(selectedId), 1);
  }
  return order;
}

// Ordine di scelta draft (32 id): prima le 18 non playoff, poi le
// eliminate turno per turno (wild card, divisional, conference,
// finalista), campione ultimo. Senza informazioni playoff e' una
// proiezione: squadre playoff ordinate con gli stessi criteri.
export function draftOrder(state, { eliminated } = {}) {
  const ctx = buildContext(state);
  const nonPlayoff = ctx.teams
    .filter((team) => ctx.seed.get(team.id) === null)
    .map((team) => team.id);
  const playoff = ctx.teams
    .filter((team) => ctx.seed.get(team.id) !== null)
    .map((team) => team.id);
  const { orderedIds, groups, championId } = eliminationGroups(state, ctx, eliminated);
  const order = [...draftGroupOrder(ctx, nonPlayoff)];
  const placed = new Set(order);
  if (orderedIds) {
    for (const teamId of orderedIds) {
      if (!placed.has(teamId) && teamId !== championId) {
        order.push(teamId);
        placed.add(teamId);
      }
    }
  } else {
    for (const group of groups) {
      for (const teamId of draftGroupOrder(ctx, group)) {
        if (!placed.has(teamId)) {
          order.push(teamId);
          placed.add(teamId);
        }
      }
    }
  }
  const remainingPlayoff = playoff.filter(
    (teamId) => !placed.has(teamId) && teamId !== championId,
  );
  order.push(...draftGroupOrder(ctx, remainingPlayoff));
  if (championId && playoff.includes(championId)) order.push(championId);
  return order;
}
