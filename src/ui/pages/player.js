import { el, teamBadge } from '../components/team-badge.js';
import { playerAvatar, playerNumber } from '../components/player-avatar.js';
import { ROLE_LABELS } from './roster.js';

const STAT_LABELS = {
  games: 'Partite',
  starts: 'Partite da titolare',
  passAttempts: 'Passaggi tentati',
  passCompletions: 'Passaggi completati',
  passYards: 'Yard passate',
  passTouchdowns: 'Touchdown passati',
  interceptionsThrown: 'Intercetti subiti',
  rushAttempts: 'Corse',
  rushYards: 'Yard corse',
  rushTouchdowns: 'Touchdown su corsa',
  targets: 'Passaggi ricevibili',
  receptions: 'Ricezioni',
  receivingYards: 'Yard ricevute',
  receivingTouchdowns: 'Touchdown su ricezione',
  tackles: 'Placcaggi',
  sacks: 'Sack',
  interceptions: 'Intercetti',
  forcedFumbles: 'Fumble forzati',
  fieldGoalsMade: 'Field goal realizzati',
  fieldGoalsAttempted: 'Field goal tentati',
  extraPointsMade: 'Extra point realizzati',
  punts: 'Punt',
  puntYards: 'Yard su punt',
  snaps: 'Snap giocati',
};

const ROLE_STATS = {
  QB: ['games', 'starts', 'passAttempts', 'passCompletions', 'passYards', 'passTouchdowns', 'interceptionsThrown', 'rushAttempts', 'rushYards', 'rushTouchdowns'],
  RB: ['games', 'starts', 'rushAttempts', 'rushYards', 'rushTouchdowns', 'targets', 'receptions', 'receivingYards', 'receivingTouchdowns'],
  WR: ['games', 'starts', 'targets', 'receptions', 'receivingYards', 'receivingTouchdowns'],
  TE: ['games', 'starts', 'targets', 'receptions', 'receivingYards', 'receivingTouchdowns'],
  OL: ['games', 'starts', 'snaps'],
  DL: ['games', 'starts', 'tackles', 'sacks', 'forcedFumbles'],
  LB: ['games', 'starts', 'tackles', 'sacks', 'interceptions', 'forcedFumbles'],
  DB: ['games', 'starts', 'tackles', 'interceptions', 'forcedFumbles'],
  K: ['games', 'fieldGoalsMade', 'fieldGoalsAttempted', 'extraPointsMade'],
  P: ['games', 'punts', 'puntYards'],
  LS: ['games', 'snaps'],
};

export function findPlayer(state, playerId) {
  for (const team of state.teams) {
    const player = team.roster.find((candidate) => candidate.id === playerId);
    if (player) return { player, team };
  }
  return null;
}

// Statistiche stagionali del singolo giocatore, consultabili nella sua
// pagina senza passare dalla pagina generale Statistiche. Finche il
// motore non registra le prestazioni individuali, i valori restano a
// zero in modo esplicito; se il salvataggio contiene gia seasonStats
// (o stats), vengono mostrati quelli.
export function playerSeasonStats(player) {
  const source = player.seasonStats ?? player.stats ?? {};
  const keys = ROLE_STATS[player.role] ?? ['games', 'starts'];
  const rows = keys.map((key) => {
    const value = Number(source[key]);
    return [STAT_LABELS[key] ?? key, Number.isFinite(value) ? value : 0];
  });
  return {
    rows,
    hasRecordedStats: rows.some(([, value]) => value > 0),
  };
}

function descriptionValueList(rows, className) {
  const list = el('dl', className);
  for (const [term, value] of rows) {
    const item = el('div', 'description-value-row');
    item.append(el('dt', null, term), el('dd', null, String(value)));
    list.append(item);
  }
  return list;
}

export function renderPlayer(root, ctx, playerId) {
  const found = findPlayer(ctx.state, playerId);
  const back = el('a', 'button', '← Torna alla rosa');
  back.href = '#/rosa';
  root.append(back);

  if (!found) {
    root.append(el('h2', null, 'Giocatore non trovato'));
    root.append(el('p', 'muted', 'Questo giocatore non è più nella rosa o il collegamento è vecchio.'));
    return;
  }

  const { player, team } = found;

  // Una sola card per tutti i dati del giocatore: descrizione a
  // sinistra, valore allineato a destra su ogni riga.
  const card = el('section', 'card player-profile');
  card.setAttribute('aria-labelledby', 'player-name');
  const header = el('div', 'player-profile-header');
  header.append(playerAvatar(player, team, { decorative: false }));
  const titleWrap = el('div');
  const title = el('h2', null, player.name);
  title.id = 'player-name';
  titleWrap.append(
    title,
    el('p', 'player-profile-role', `#${playerNumber(player)} · ${player.role} — ${ROLE_LABELS[player.role] ?? player.role}`),
    teamBadge(team),
  );
  header.append(titleWrap);
  card.append(header);

  card.append(descriptionValueList([
    ['Età', `${player.age} anni`],
    ['Overall', player.overall],
    ['Potenziale', player.potential],
    ['Forma', player.form],
    ['Morale', player.morale],
    ['Personalità', player.personality],
    ['Infortunio', player.injuredWeeks > 0 ? `Fuori circa ${player.injuredWeeks} settimane` : 'Disponibile'],
  ], 'player-facts description-value-list'));
  root.append(card);

  // Statistiche stagionali direttamente sotto la card, cosi non serve
  // andare nella pagina generale delle statistiche.
  const stats = playerSeasonStats(player);
  const statsCard = el('section', 'card player-stats');
  statsCard.setAttribute('aria-labelledby', 'player-stats-title');
  const statsTitle = el('h3', null, `Statistiche stagione ${ctx.state.season ?? ''}`.trim());
  statsTitle.id = 'player-stats-title';
  statsCard.append(statsTitle);
  if (!stats.hasRecordedStats) {
    statsCard.append(el(
      'p',
      'muted player-stats-note',
      'Nessuna statistica registrata finora in questa stagione: i valori partono da zero e si aggiorneranno quando le partite ufficiali alimenteranno le prestazioni individuali.',
    ));
  }
  statsCard.append(descriptionValueList(stats.rows, 'player-stats-list description-value-list'));
  root.append(statsCard);
}
