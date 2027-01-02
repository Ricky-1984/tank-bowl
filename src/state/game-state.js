// Stato carriera: lega da 32 squadre (2 conference x 4 Division
// x 4 squadre), squadra utente, impostazioni. L'utente sostituisce
// uno slot template assegnato a sorte tra tutti i 32 all'avvio
// carriera e resta lì per sempre: 31 CPU. Salary cap obbligatorio
// a 132,5 M€ per ogni carriera.
import { CPU_TEAMS, conferenceLabel, divisionLabel } from '../data/names.js';
import { generateRoster } from '../engine/team-generator.js';
import { createRandom } from '../utils/random.js';
import { startSeason } from '../engine/season.js';
import { ensureTeamIdentity } from '../engine/team-identity.js';

export const SAVE_VERSION = 5;
export const LEAGUE_FORMAT = 32;

// Slot utente casuale tra tutti i 32, derivato dal seed carriera:
// l'app usa un seed con timestamp, quindi ogni nuova carriera ha
// una posizione diversa; a parità di seed è deterministico (test).
// Assegnato una sola volta qui e salvato in team.conference/
// division/slot: reload e nuove stagioni non lo rimescolano mai.
export function userSlotForSeed(seed) {
  const index = createRandom(`${seed}-slot-utente`).int(0, CPU_TEAMS.length - 1);
  const template = CPU_TEAMS[index];
  return {
    index,
    conference: template.conference,
    division: template.division,
    slot: `${template.conference}-${template.division}-${(index % 4) + 1}`,
  };
}

// conference/division/salaryCapMode restano in firma per
// compatibilità con i vecchi chiamanti, ma sono ignorati: la
// posizione è casuale e il cap è sempre obbligatorio.
export function createCareer({
  teamName = 'Tank Bowl FC', color = '#008e97', accent = '#f26a21',
  logo = '🏈', seed = 'carriera-1', conference, division,
  salaryCapMode = 'cap130', setupComplete = true,
} = {}) {
  void conference;
  void division;
  void salaryCapMode;
  const userSlot = userSlotForSeed(seed);
  const replacedIndex = userSlot.index;
  const userConference = userSlot.conference;
  const userDivision = userSlot.division;
  const userTeam = {
    id: 'user', city: '', name: teamName, color, accent, logo,
    personality: 'utente', isUser: true,
    conference: userConference, division: userDivision,
    slot: userSlot.slot,
    roster: generateRoster(`${seed}-user`, 0),
    wins: 0, losses: 0, pointsFor: 0, pointsAgainst: 0,
  };
  // Id CPU legati allo slot template (cpu-1..cpu-32, con il buco
  // dello slot sostituito) e forza deterministica per slot, così
  // lo slot casuale dell'utente non rimescola le altre squadre.
  const cpuTeams = CPU_TEAMS
    .map((team, index) => ({ team, index }))
    .filter(({ index }) => index !== replacedIndex)
    .map(({ team, index }) => ({
      ...team,
      id: `cpu-${index + 1}`,
      slot: `${team.conference}-${team.division}-${(index % 4) + 1}`,
      isUser: false,
      roster: generateRoster(
        `${seed}-cpu-${index + 1}`,
        createRandom(`${seed}-cpu-forza-${index + 1}`).range(-1.2, 1.2),
      ),
      wins: 0, losses: 0, pointsFor: 0, pointsAgainst: 0,
    }));
  const state = {
    version: SAVE_VERSION,
    leagueFormat: LEAGUE_FORMAT,
    // false solo per lo stato provvisorio dietro la maschera iniziale:
    // non è una carriera e non deve mai essere salvato come tale.
    setupComplete: setupComplete !== false,
    seed,
    season: 2026,
    week: 1,
    phase: 'regular',
    userTeamId: 'user',
    // Utente per primo (invariante storico), poi le 31 CPU in
    // ordine di slot template.
    teams: [userTeam, ...cpuTeams],
    // La velocità cronaca non è un'impostazione: ogni partita parte a x1.
    settings: { animations: true, theme: 'dark', colorTheme: 'brezza-oceanica' },
    // Salary cap obbligatorio, uguale per tutte le carriere.
    economy: {
      salaryCapMode: 'cap130',
      baseSeason: 2026,
      announcedStep: 0,
      // Combinata cap/stipendi dalla prima stagione (2026-12-29).
      combinedStartSeason: 2026,
      announcedCapSeason: 2026,
      // Riequilibrio economico a regime pieno da subito
      // (2027-01-02): cap +1,25%, introiti +1,6%, TV base 62.
      balanceStartSeason: 2026,
      balanceExistingCareer: false,
    },
    // Posizioni divisionali dell'anno prima per la formula
    // avversari della prima stagione: dal numero di slot, così
    // l'utente non è sempre "primo" e le avversarie same-position
    // corrispondono alla posizione casuale assegnata.
    previousDivisionPositions: Object.fromEntries(
      [userTeam, ...cpuTeams].map((team) => [
        team.id, Number(team.slot.at(-1)),
      ]),
    ),
    inbox: [{
      id: 'benvenuto',
      title: 'Benvenuto in Tank Bowl',
      body: `Lega da 32 squadre: posizione assegnata a sorte all'avvio e fissa per tutta la carriera, Conference ${conferenceLabel(userConference)}, Division ${divisionLabel(userDivision)}. `
        + 'Regular season da 17 partite in 18 settimane (un turno di riposo) e playoff a 14 squadre. '
        + 'Salary cap obbligatorio di 132,5 M€ sui 53 contratti più cari e practice squad fino a 10 giocatori. '
        + 'Gestisci formazione, allenamento, scambi e finanze; in offseason draft, free agency unica e tagli 60 → 53.',
      read: false,
    }],
    schedule: [],
    playoffs: { seeds: [], championId: null },
    history: [],
    statsSplitVersion: 1,
    lastMatch: null,
  };
  // Identità visiva di tutte le squadre fin dalla creazione:
  // utente classico, CPU deterministiche e diverse tra loro.
  for (const team of state.teams) ensureTeamIdentity(team);
  return startSeason(state);
}

export function userTeam(state) {
  return state.teams.find((team) => team.id === state.userTeamId);
}
