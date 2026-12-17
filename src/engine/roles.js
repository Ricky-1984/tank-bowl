// Ruoli giocatore e migrazione della secondaria: il vecchio ruolo
// unico DB e separato in CB (cornerback) e S (safety), cosi rosa,
// formazione, draft, mercato e statistiche possono specializzarli.

export const PLAYER_ROLES = [
  'QB', 'RB', 'WR', 'TE', 'OL', 'DL', 'LB', 'CB', 'S', 'K', 'P', 'LS',
];

export const ROLE_LABELS = {
  QB: 'Quarterback', RB: 'Running back', WR: 'Wide receiver', TE: 'Tight end',
  OL: 'Linea offensiva', DL: 'Linea difensiva', LB: 'Linebacker',
  CB: 'Cornerback', S: 'Safety',
  K: 'Kicker', P: 'Punter', LS: 'Long snapper',
};

export const DEFENSIVE_ROLES = ['DL', 'LB', 'CB', 'S'];
export const SECONDARY_ROLES = ['CB', 'S'];

// Distribuzione di riferimento della secondaria in una rosa da 53:
// 6 cornerback e 4 safety, con 2 titolari per ruolo.
export const SECONDARY_ROSTER_COUNTS = { CB: 6, S: 4 };

function legacyHash(value) {
  const text = String(value ?? 'tank-bowl');
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function targetCornerbacks(total) {
  if (total <= 0) return 0;
  if (total === 1) return 1;
  // Con almeno 4 secondarie devono esistere entrambi i ruoli da
  // titolare (2 CB + 2 S); oltre, rapporto 60/40 come in rosa.
  return Math.min(total - (total >= 4 ? 2 : 1),
    Math.max(total >= 4 ? 2 : 1, Math.round(total * 0.6)));
}

// Divide una lista di vecchi DB in CB/S. forcedById conserva le
// posizioni gia scelte in formazione: DB 1 e 4 erano i corner larghi,
// DB 2 e 3 le safety profonde. Le riserve sono distribuite per
// overall in modo alternato, senza concentrare tutto il talento in
// un solo ruolo e senza cambiare overall, contratto o statistiche.
export function splitLegacySecondary(players = [], forcedById = new Map()) {
  const legacy = players.filter((player) => player?.role === 'DB');
  if (!legacy.length) return players;
  const targetCb = targetCornerbacks(legacy.length);
  const counts = { CB: 0, S: 0 };
  const remaining = [];

  for (const player of legacy) {
    const forced = forcedById.get(player.id);
    if (forced === 'CB' || forced === 'S') {
      player.role = forced;
      counts[forced]++;
    } else {
      remaining.push(player);
    }
  }

  remaining.sort((a, b) =>
    (b.overall ?? 0) - (a.overall ?? 0)
    || String(a.id ?? a.name).localeCompare(String(b.id ?? b.name)));
  // La migliore riserva va al ruolo con la quota residua maggiore;
  // a parita si alterna, cosi CB e S restano competitivi.
  let preferSafety = true;
  for (const player of remaining) {
    const cbLeft = targetCb - counts.CB;
    const sLeft = (legacy.length - targetCb) - counts.S;
    let role;
    if (cbLeft <= 0) role = 'S';
    else if (sLeft <= 0) role = 'CB';
    else if (cbLeft === sLeft) role = preferSafety ? 'S' : 'CB';
    else role = cbLeft > sLeft ? 'CB' : 'S';
    player.role = role;
    counts[role]++;
    preferSafety = !preferSafety;
  }
  return players;
}

export function migrateTeamSecondaryRoles(team) {
  if (!team || !Array.isArray(team.roster)) return team;
  const oldDepth = Array.isArray(team.depthChart?.DB) ? team.depthChart.DB : [];
  const forcedById = new Map();
  if (oldDepth[0]) forcedById.set(oldDepth[0], 'CB');
  if (oldDepth[1]) forcedById.set(oldDepth[1], 'S');
  if (oldDepth[2]) forcedById.set(oldDepth[2], 'S');
  if (oldDepth[3]) forcedById.set(oldDepth[3], 'CB');

  splitLegacySecondary(team.roster, forcedById);
  splitLegacySecondary(team.practiceSquad ?? []);

  if (team.depthChart && (oldDepth.length || 'DB' in team.depthChart)) {
    const byId = new Map(team.roster.map((player) => [player.id, player]));
    const cornerIds = [oldDepth[0], oldDepth[3]]
      .filter((id) => byId.get(id)?.role === 'CB');
    const safetyIds = [oldDepth[1], oldDepth[2]]
      .filter((id) => byId.get(id)?.role === 'S');
    // Conserva anche eventuali scelte CB/S gia presenti in un
    // salvataggio parzialmente migrato, senza duplicati.
    for (const id of team.depthChart.CB ?? []) {
      if (byId.get(id)?.role === 'CB' && !cornerIds.includes(id)) cornerIds.push(id);
    }
    for (const id of team.depthChart.S ?? []) {
      if (byId.get(id)?.role === 'S' && !safetyIds.includes(id)) safetyIds.push(id);
    }
    team.depthChart.CB = cornerIds.slice(0, 2);
    team.depthChart.S = safetyIds.slice(0, 2);
    delete team.depthChart.DB;
  }
  return team;
}

function collectKnownRoles(state) {
  const known = new Map();
  const add = (player) => {
    if (player?.id && SECONDARY_ROLES.includes(player.role)) known.set(player.id, player.role);
  };
  for (const team of state.teams ?? []) {
    for (const player of team.roster ?? []) add(player);
    for (const player of team.practiceSquad ?? []) add(player);
  }
  for (const player of state.freeAgents ?? []) add(player);
  for (const player of state.draft?.prospects ?? []) add(player);
  return known;
}

function migrateRoleSnapshots(value, known, seen = new Set()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return;
  seen.add(value);
  if (Array.isArray(value)) {
    for (const item of value) migrateRoleSnapshots(item, known, seen);
    return;
  }
  if (value.role === 'DB') {
    const id = value.playerId ?? value.id;
    value.role = known.get(id)
      ?? (legacyHash(id ?? value.playerName ?? value.name) % 5 < 3 ? 'CB' : 'S');
  }
  for (const item of Object.values(value)) migrateRoleSnapshots(item, known, seen);
}

// Migrazione completa e idempotente di un salvataggio: rose,
// practice squad, free agent, prospetti draft e copie storiche del
// ruolo in box score, infortuni, offerte e albo d'oro.
export function migrateStateSecondaryRoles(state) {
  if (!state || !Array.isArray(state.teams)) return state;
  for (const team of state.teams) migrateTeamSecondaryRoles(team);
  // Un prospetto gia draftato e la copia in rosa sono oggetti distinti
  // nel salvataggio: devono ricevere lo stesso ruolo specializzato.
  const rosterRoles = collectKnownRoles(state);
  splitLegacySecondary(state.freeAgents ?? [], rosterRoles);
  splitLegacySecondary(state.draft?.prospects ?? [], rosterRoles);

  // Le copie storiche si migrano una sola volta: ensureManagement
  // viene chiamata spesso e non deve ripercorrere box score e albo
  // a ogni azione. Rose/pool sopra restano comunque protetti se un
  // vecchio DB ricompare da un import parziale.
  if (state.secondaryRolesVersion !== 1) {
    const known = collectKnownRoles(state);
    migrateRoleSnapshots(state.schedule ?? [], known);
    migrateRoleSnapshots(state.history ?? [], known);
    migrateRoleSnapshots(state.market?.tradeOffers ?? [], known);
    migrateRoleSnapshots(state.lastMatch ?? null, known);
  }
  state.secondaryRolesVersion = 1;
  return state;
}
