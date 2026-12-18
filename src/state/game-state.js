// Stato carriera: lega da 10 squadre, squadra utente, impostazioni.
// Fase 4: stagione, gestione, mercato e finanze.
import { CPU_TEAMS } from '../data/names.js';
import { generateRoster } from '../engine/team-generator.js';
import { createRandom } from '../utils/random.js';
import { startSeason } from '../engine/season.js';

export const SAVE_VERSION = 4;

export function createCareer({ teamName = 'Tank Bowl FC', color = '#008e97', accent = '#f26a21', logo = '🏈', seed = 'carriera-1', salaryCapMode = 'free', setupComplete = true } = {}) {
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
    // false solo per lo stato provvisorio dietro la maschera iniziale:
    // non è una carriera e non deve mai essere salvato come tale.
    setupComplete: setupComplete !== false,
    seed,
    season: 2026,
    week: 1,
    phase: 'regular',
    userTeamId: 'user',
    teams: [userTeam, ...cpuTeams],
    // La velocità cronaca non è un'impostazione: ogni partita parte a x1.
    settings: { animations: true, theme: 'auto', colorTheme: 'brezza-oceanica' },
    // Scelta economica bloccata per tutta la carriera.
    economy: {
      salaryCapMode: salaryCapMode === 'cap130' ? 'cap130' : 'free',
      baseSeason: 2026,
      announcedStep: 0,
    },
    inbox: [{ id: 'benvenuto', title: 'Benvenuto in Tank Bowl', body: 'Stagione da 18 giornate e playoff a sei. Gestisci formazione, allenamento, scambi e finanze; in offseason draft, free agency unica e tagli 60 → 53.', read: false }],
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
