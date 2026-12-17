// Stato carriera: lega da 10 squadre, squadra utente, impostazioni.
// Fase 3: stagione completa più gestione base. Mercato dopo.
import { CPU_TEAMS } from '../data/names.js';
import { generateRoster } from '../engine/team-generator.js';
import { createRandom } from '../utils/random.js';
import { startSeason } from '../engine/season.js';

export const SAVE_VERSION = 3;

export function createCareer({ teamName = 'Tank Bowl FC', color = '#008e97', accent = '#f26a21', logo = '🏈', seed = 'carriera-1' } = {}) {
  const random = createRandom(seed);
  const userTeam = {
    id: 'user', city: '', name: teamName, color, accent, logo,
    personality: 'utente', isUser: true,
    roster: generateRoster(`${seed}-user`, 0),
    wins: 0, losses: 0, pointsFor: 0, pointsAgainst: 0,
  };
  const cpuTeams = CPU_TEAMS.map((team, index) => ({
    ...team,
    id: `cpu-${index + 1}`,
    isUser: false,
    roster: generateRoster(`${seed}-cpu-${index + 1}`, random.range(-1.2, 1.2)),
    wins: 0, losses: 0, pointsFor: 0, pointsAgainst: 0,
  }));
  const state = {
    version: SAVE_VERSION,
    seed,
    season: 2026,
    week: 1,
    phase: 'regular',
    userTeamId: 'user',
    teams: [userTeam, ...cpuTeams],
    // La velocità cronaca non è un'impostazione: ogni partita parte a x1.
    settings: { animations: true, theme: 'auto', colorTheme: 'brezza-oceanica' },
    inbox: [{ id: 'benvenuto', title: 'Benvenuto in Tank Bowl', body: 'Stagione da 18 giornate e playoff a sei. In Tattiche scegli formazione e piano gara; in Allenamento gestisci settimana, staff, morale e infortuni.', read: false }],
    schedule: [],
    playoffs: { seeds: [], championId: null },
    history: [],
    statsSplitVersion: 1,
    lastMatch: null,
  };
  return startSeason(state);
}

export function userTeam(state) {
  return state.teams.find((team) => team.id === state.userTeamId);
}
