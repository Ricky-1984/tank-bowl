// Cronologia carriera: linea del tempo della tua gestione.
// Eventi registrati da ora in poi (draft, scambi, rinnovi, titolo)
// in state.careerEvents, più ricostruzione dai dati già salvati
// per le carriere esistenti: archivio stagioni, draftInfo dei
// giocatori in rosa, inbox e record. Nessun dato inventato.
import { STAT_CATEGORIES } from '../data/statistics.js';

export const CAREER_EVENT_LIMIT = 600;
const EVENT_LIMIT = CAREER_EVENT_LIMIT;
// Sei filtri (Fase 0): i conteggi in UI sono sempre sul totale,
// anche quando la tabella renderizza a blocchi.
export const CAREER_EVENT_KINDS = [
  { id: 'tutti', label: 'Tutti', kinds: null },
  { id: 'stagioni', label: 'Stagioni', kinds: ['titolo', 'stagione', 'finale', 'division'] },
  { id: 'draft', label: 'Draft', kinds: ['draft'] },
  { id: 'mercato', label: 'Mercato', kinds: ['scambio', 'rinnovo', 'firma', 'taglio', 'ritiro'] },
  { id: 'staff-stadio', label: 'Staff e stadio', kinds: ['staff', 'stadio', 'numero-ritirato'] },
  { id: 'record', label: 'Record', kinds: ['record'] },
];

const KIND_ICONS = {
  titolo: '🏆', stagione: '📅', finale: '🥈', division: '👑', draft: '🎓',
  scambio: '🔁', rinnovo: '✍️', firma: '🖊️', taglio: '✂️', ritiro: '👋',
  staff: '🧠', stadio: '🏟️', 'numero-ritirato': '🎽', record: '⭐',
};

// Priorità di potatura: titoli, staff e stadio non vengono espulsi
// dagli eventi recenti; si potano prima draft/scambi/rinnovi vecchi.
const PRUNE_PRIORITY = {
  draft: 0, scambio: 1, rinnovo: 2, firma: 3, taglio: 3, record: 4,
  stagione: 5, ritiro: 6, division: 7, finale: 8,
  'numero-ritirato': 9, staff: 10, stadio: 10, titolo: 11,
};

export function pruneCareerEvents(events, limit = CAREER_EVENT_LIMIT) {
  if (!Array.isArray(events) || events.length <= limit) return events;
  const excess = events.length - limit;
  const removable = events
    .map((event, index) => ({ event, index }))
    .sort((a, b) => (PRUNE_PRIORITY[a.event.kind] ?? 4) - (PRUNE_PRIORITY[b.event.kind] ?? 4)
      || (a.event.season ?? 0) - (b.event.season ?? 0)
      || (a.event.week ?? 0) - (b.event.week ?? 0)
      || a.index - b.index)
    .slice(0, excess);
  const drop = new Set(removable.map(({ index }) => index));
  return events.filter((_, index) => !drop.has(index));
}

export function recordCareerEvent(state, event) {
  if (!state || !event?.title) return null;
  state.careerEvents = Array.isArray(state.careerEvents) ? state.careerEvents : [];
  const entry = {
    id: event.id ?? `evento-${state.season}-${state.week ?? 0}-${state.careerEvents.length}`,
    kind: event.kind ?? 'stagione',
    season: event.season ?? state.season,
    week: event.week ?? state.week ?? 0,
    title: event.title,
    body: event.body ?? '',
    href: event.href ?? null,
  };
  if (state.careerEvents.some((item) => item.id === entry.id)) return null;
  state.careerEvents.push(entry);
  if (state.careerEvents.length > EVENT_LIMIT) {
    state.careerEvents = pruneCareerEvents(state.careerEvents, EVENT_LIMIT);
  }
  return entry;
}

// Hook per moduli non di mercato (staff, stadio, numeri ritirati):
// stessi eventi e stessa potatura, nessuna ricostruzione del passato.
// Soglie consigliate al chiamante: stadio solo investimenti >= 10 M€,
// staff sempre (assunzione/ritiro/livello/scadenza non rinnovata).
export function recordCareerMilestone(state, event) {
  if (!event || !['staff', 'stadio', 'numero-ritirato', 'finale', 'division'].includes(event.kind)) {
    return null;
  }
  return recordCareerEvent(state, event);
}

function userTeamOf(state) {
  return (state.teams ?? []).find((team) => team.id === state.userTeamId) ?? null;
}

export function buildCareerTimeline(state) {
  if (!state) return [];
  const events = [];
  const seen = new Set();
  const add = (event) => {
    const key = event.id ?? `${event.kind}-${event.season}-${event.title}`;
    if (seen.has(key)) return;
    seen.add(key);
    events.push({ icon: KIND_ICONS[event.kind] ?? '•', week: 0, body: '', href: null, ...event });
  };

  for (const event of state.careerEvents ?? []) add(event);

  // Stagioni archiviate: titolo o piazzamento finale della tua squadra.
  for (const entry of state.history ?? []) {
    const record = entry.userRecord ? `${entry.userRecord.wins}-${entry.userRecord.losses}-${entry.userRecord.ties ?? 0}` : null;
    if (entry.championId === state.userTeamId) {
      add({
        id: `titolo-${entry.season}`, kind: 'titolo', season: entry.season, week: 23,
        title: `Campione Tank Bowl ${entry.season}`,
        body: [
          entry.final ? `Finale: ${entry.final.homeName} ${entry.final.score[0]}–${entry.final.score[1]} ${entry.final.awayName}.` : '',
          record ? `Record finale ${record}.` : '',
        ].filter(Boolean).join(' '),
        href: '#/albo',
      });
    } else if (entry.userPosition || record) {
      add({
        id: `stagione-${entry.season}`, kind: 'stagione', season: entry.season, week: 23,
        title: `Stagione ${entry.season}: ${entry.userPosition ? `${entry.userPosition}º posto` : 'chiusa'}`,
        body: [
          record ? `Record ${record}.` : '',
          entry.championName ? `Campione: ${entry.championName}.` : '',
        ].filter(Boolean).join(' '),
        href: '#/albo',
      });
    }
    // Finale raggiunta e titolo Division ricostruiti dall'archivio.
    if (entry.runnerUpId === state.userTeamId) {
      add({
        id: `finale-${entry.season}`, kind: 'finale', season: entry.season, week: 23,
        title: `Finale Tank Bowl ${entry.season}`,
        body: entry.final
          ? `Finale: ${entry.final.homeName} ${entry.final.score[0]}–${entry.final.score[1]} ${entry.final.awayName}.`
          : (record ? `Record finale ${record}.` : ''),
        href: '#/albo',
      });
    }
    if (entry.userDivisionRank === 1) {
      add({
        id: `division-${entry.season}`, kind: 'division', season: entry.season, week: 18,
        title: `Titolo Division ${entry.season}`,
        body: record ? `Record ${record}.` : '',
        href: '#/albo',
      });
    }
    // Leader di lega della tua squadra in quella stagione.
    const leaders = entry.leaders?.total ?? {};
    for (const { label, field } of STAT_CATEGORIES) {
      const top = leaders[field]?.[0];
      if (top?.teamId === state.userTeamId) {
        add({
          id: `record-${entry.season}-${field}`, kind: 'record', season: entry.season, week: 23,
          title: `${top.playerName} leader di lega: ${label.toLowerCase()}`,
          body: `${top.value} nella stagione ${entry.season}.`,
          href: top.playerId ? `#/giocatore/${encodeURIComponent(top.playerId)}` : '#/albo',
        });
      }
    }
  }

  // Titolo della stagione corrente appena vinto, prima dell'archivio.
  const final = (state.schedule ?? []).find((fixture) => fixture.stage === 'final' && fixture.played);
  if (final && final.winnerId === state.userTeamId
    && !(state.history ?? []).some((entry) => entry.season === state.season)) {
    add({
      id: `titolo-${state.season}`, kind: 'titolo', season: state.season, week: 23,
      title: `Campione Tank Bowl ${state.season}`,
      body: 'Trofeo in bacheca: guarda la finale nel box score.',
      href: `#/partita/${encodeURIComponent(final.id)}`,
    });
  }

  // Scelte draft ancora in rosa/practice: draftInfo è salvato sul giocatore.
  const user = userTeamOf(state);
  for (const player of [...(user?.roster ?? []), ...(user?.practiceSquad ?? [])]) {
    const info = player.draftInfo;
    if (!info?.year) continue;
    add({
      id: `draft-${info.year}-${player.id}`, kind: 'draft', season: info.year, week: 0,
      title: `Draft ${info.year}: ${player.name} (round ${info.round}, scelta n. ${info.overallPick})`,
      body: `${player.role} · overall ${player.overall}${info.college ? ` · ${info.college}` : ''}.`,
      href: `#/giocatore/${encodeURIComponent(player.id)}`,
    });
  }

  // Scambi e rinnovi già in inbox (carriere prima degli eventi registrati).
  for (const message of state.inbox ?? []) {
    const title = message.title ?? '';
    const kind = title.startsWith('Scambio con') ? 'scambio'
      : title.startsWith('Rinnovo firmato') ? 'rinnovo' : null;
    if (!kind) continue;
    add({
      id: `inbox-${message.id}`, kind, season: message.season ?? state.season, week: 0,
      title, body: message.body ?? '', href: '#/mercato',
    });
  }

  // Record carriera attuali dei tuoi giocatori (migliore per categoria).
  for (const { label, field } of STAT_CATEGORIES) {
    const best = [...(user?.roster ?? [])]
      .map((player) => ({ player, value: player.careerStats?.[field] ?? 0 }))
      .filter((row) => row.value > 0)
      .sort((a, b) => b.value - a.value)[0];
    if (best) {
      add({
        id: `record-carriera-${field}`, kind: 'record', season: state.season, week: state.week ?? 0,
        title: `Record in rosa: ${label.toLowerCase()} di ${best.player.name}`,
        body: `${best.value} in carriera finora.`,
        href: `#/giocatore/${encodeURIComponent(best.player.id)}`,
      });
    }
  }

  return events.sort((a, b) =>
    b.season - a.season || (b.week ?? 0) - (a.week ?? 0)
    || a.title.localeCompare(b.title));
}

export function careerSummary(state, timeline = buildCareerTimeline(state)) {
  const titles = timeline.filter((event) => event.kind === 'titolo').length;
  const seasons = new Set([
    ...(state?.history ?? []).map((entry) => entry.season),
    state?.season,
  ].filter(Boolean)).size;
  const pct = (record) => {
    const played = record.wins + record.losses + (record.ties ?? 0);
    return played ? (record.wins + (record.ties ?? 0) / 2) / played : 0;
  };
  const bestRecord = (state?.history ?? [])
    .map((entry) => entry.userRecord)
    .filter(Boolean)
    .sort((a, b) => pct(b) - pct(a) || b.wins - a.wins || a.losses - b.losses)[0] ?? null;
  return { titles, seasons, bestRecord, events: timeline.length };
}
