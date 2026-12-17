// Categorie statistiche condivise da Statistiche, scheda giocatore
// e Albo d'oro. Gli scope distinguono stagione regolare, playoff e
// totale: il totale e sempre regular + playoff.
export const STAT_SCOPES = [
  { id: 'total', label: 'Totale stagione', shortLabel: 'Totale' },
  { id: 'regular', label: 'Stagione regolare', shortLabel: 'Regular' },
  { id: 'playoffs', label: 'Playoff', shortLabel: 'Playoff' },
];

export const STAT_CATEGORIES = [
  { label: 'Yard passate', field: 'passYards' },
  { label: 'Touchdown passati', field: 'passTouchdowns' },
  { label: 'Yard corse', field: 'rushYards' },
  { label: 'Touchdown su corsa', field: 'rushTouchdowns' },
  { label: 'Ricezioni', field: 'receptions' },
  { label: 'Yard ricevute', field: 'receivingYards' },
  { label: 'Touchdown su ricezione', field: 'receivingTouchdowns' },
  { label: 'Placcaggi', field: 'tackles' },
  { label: 'Sack', field: 'sacks' },
  { label: 'Intercetti', field: 'interceptions' },
  { label: 'Touchdown difensivi', field: 'defensiveTouchdowns' },
  { label: 'Field goal', field: 'fieldGoalsMade' },
];

export function normalizeStatScope(scope) {
  return STAT_SCOPES.some((item) => item.id === scope) ? scope : 'total';
}

export function playerStatsForScope(player, scope = 'total') {
  const normalized = normalizeStatScope(scope);
  if (normalized === 'regular') return player?.regularSeasonStats ?? {};
  if (normalized === 'playoffs') return player?.playoffStats ?? {};
  return player?.seasonStats ?? player?.stats ?? {};
}
