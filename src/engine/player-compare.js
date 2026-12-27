// Confronto giocatori: due schede affiancate per decidere titolari,
// scambi e rinnovi. Solo dati veri dello stato: rose, practice squad
// e free agent. Nessuna grafica.
import { effectiveOverall, potentialEstimate, starterIds } from './management.js';
import { playerTradeValue } from './market.js';
import { formatMoney } from './finances.js';

export function comparablePlayers(state) {
  const entries = [];
  for (const team of state?.teams ?? []) {
    const teamLabel = `${team.city ?? ''} ${team.name ?? ''}`.trim();
    for (const player of team.roster ?? []) {
      entries.push({ player, team, teamLabel, source: 'Rosa' });
    }
    for (const player of team.practiceSquad ?? []) {
      entries.push({ player, team, teamLabel, source: 'Practice squad' });
    }
  }
  for (const player of state?.freeAgents ?? []) {
    entries.push({ player, team: null, teamLabel: 'Free agent', source: 'Free agent' });
  }
  return entries;
}

export function findComparable(state, playerId) {
  return comparablePlayers(state).find((entry) => entry.player.id === playerId) ?? null;
}

// Alternativa sensata da affiancare: miglior giocatore dello stesso
// ruolo in un'altra squadra (o in rosa, per i titolari).
export function defaultComparePartner(state, playerId, { sameTeam = false } = {}) {
  const base = findComparable(state, playerId);
  if (!base) return null;
  const candidates = comparablePlayers(state)
    .filter((entry) => entry.player.id !== playerId && entry.player.role === base.player.role)
    .filter((entry) => sameTeam
      ? entry.team?.id === base.team?.id
      : entry.team?.id !== base.team?.id);
  candidates.sort((a, b) => b.player.overall - a.player.overall);
  return candidates[0]?.player.id ?? null;
}

function potentialValue(entry) {
  if (entry.team) {
    const estimate = potentialEstimate(entry.team, entry.player);
    return { value: estimate.max, label: estimate.exact ? String(estimate.max) : `${estimate.min}–${estimate.max}` };
  }
  const value = entry.player.potential ?? entry.player.overall;
  return { value, label: String(value) };
}

const SEASON_STAT_ROWS = [
  ['games', 'Partite stagione'],
  ['starts', 'Da titolare'],
  ['passYards', 'Yard passate'],
  ['passTouchdowns', 'TD passati'],
  ['rushYards', 'Yard corse'],
  ['rushTouchdowns', 'TD su corsa'],
  ['receivingYards', 'Yard ricevute'],
  ['receivingTouchdowns', 'TD su ricezione'],
  ['tackles', 'Placcaggi'],
  ['sacks', 'Sack'],
  ['interceptions', 'Intercetti'],
  ['forcedFumbles', 'Fumble forzati'],
  ['fieldGoalsMade', 'Field goal'],
  ['punts', 'Punt'],
  ['kickoffReturnYards', 'Yard ritorno kickoff'],
  ['puntReturnYards', 'Yard ritorno punt'],
];

// Righe di confronto: better = 'higher' | 'lower' | null (neutra).
// left/right: { value numerico per il confronto, label da mostrare }.
export function comparePlayers(state, leftId, rightId) {
  const left = findComparable(state, leftId);
  const right = findComparable(state, rightId);
  if (!left || !right) return null;
  const describe = (entry) => ({
    player: entry.player,
    team: entry.team,
    teamLabel: entry.teamLabel,
    source: entry.source,
    isStarter: entry.team ? starterIds(entry.team).has(entry.player.id) : false,
  });
  const leftInfo = describe(left);
  const rightInfo = describe(right);
  const cell = (entry, info, field) => {
    const player = entry.player;
    switch (field) {
      case 'team': return { value: null, label: `${info.teamLabel}${info.source !== 'Rosa' ? ` · ${info.source}` : ''}${info.isStarter ? ' · ★ titolare' : ''}` };
      case 'role': return { value: null, label: player.role };
      case 'age': return { value: player.age, label: `${player.age} anni` };
      case 'overall': return { value: player.overall, label: String(player.overall) };
      case 'effective': {
        const value = Math.round(effectiveOverall(player) * 10) / 10;
        return { value, label: value.toFixed(1) };
      }
      case 'potential': return potentialValue(entry);
      case 'form': return { value: player.form ?? 0, label: String(player.form ?? '—') };
      case 'condition': return { value: player.condition ?? 0, label: String(player.condition ?? '—') };
      case 'morale': return { value: player.morale ?? 0, label: String(player.morale ?? '—') };
      case 'personality': return { value: null, label: player.personality ?? '—' };
      case 'injury': return {
        value: player.injuryDays ?? 0,
        label: player.injuryDays > 0 ? `🤕 fuori ${player.injuryDays} giorni` : 'Disponibile',
      };
      case 'salary': {
        const value = player.contract?.salary ?? 0;
        return { value, label: player.contract ? `${formatMoney(value)}/anno` : 'Senza contratto' };
      }
      case 'yearsLeft': {
        const value = player.contract?.yearsLeft ?? 0;
        return { value, label: player.contract ? `${value} ${value === 1 ? 'anno' : 'anni'}` : '—' };
      }
      case 'tradeValue': {
        const value = playerTradeValue(player, state);
        return { value, label: String(value) };
      }
      default: {
        const value = player.seasonStats?.[field] ?? 0;
        return { value, label: String(value) };
      }
    }
  };
  const definitions = [
    ['team', 'Squadra', null],
    ['role', 'Ruolo', null],
    ['age', 'Età', 'lower'],
    ['overall', 'Overall', 'higher'],
    ['effective', 'Valore effettivo ora', 'higher'],
    ['potential', 'Potenziale stimato', 'higher'],
    ['form', 'Forma', 'higher'],
    ['condition', 'Condizione', 'higher'],
    ['morale', 'Morale', 'higher'],
    ['personality', 'Personalità', null],
    ['injury', 'Disponibilità', 'lower'],
    ['salary', 'Stipendio', 'lower'],
    ['yearsLeft', 'Contratto rimasto', null],
    ['tradeValue', 'Valore di scambio', 'higher'],
  ];
  // Statistiche stagione solo se almeno uno dei due ne ha registrate.
  for (const [field, label] of SEASON_STAT_ROWS) {
    const leftValue = left.player.seasonStats?.[field] ?? 0;
    const rightValue = right.player.seasonStats?.[field] ?? 0;
    if (leftValue > 0 || rightValue > 0) definitions.push([field, label, 'higher']);
  }
  const rows = definitions.map(([field, label, better]) => {
    const leftCell = cell(left, leftInfo, field);
    const rightCell = cell(right, rightInfo, field);
    let winner = null;
    if (better && leftCell.value != null && rightCell.value != null
      && leftCell.value !== rightCell.value) {
      const leftWins = better === 'higher'
        ? leftCell.value > rightCell.value
        : leftCell.value < rightCell.value;
      winner = leftWins ? 'left' : 'right';
    }
    return { field, label, left: leftCell, right: rightCell, winner };
  });
  const score = {
    left: rows.filter((row) => row.winner === 'left').length,
    right: rows.filter((row) => row.winner === 'right').length,
  };
  return { left: leftInfo, right: rightInfo, rows, score };
}
