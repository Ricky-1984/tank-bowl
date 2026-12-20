// Cronologia carriera: linea del tempo della tua gestione.
// Eventi registrati da ora in poi (draft, scambi, rinnovi, titolo)
// in state.careerEvents, più ricostruzione dai dati già salvati
// per le carriere esistenti: archivio stagioni, draftInfo dei
// giocatori in rosa, inbox e record. Nessun dato inventato.
import { STAT_CATEGORIES } from '../data/statistics.js';

const EVENT_LIMIT = 300;
export const CAREER_EVENT_KINDS = [
  { id: 'tutti', label: 'Tutti' },
  { id: 'titolo', label: 'Titoli e stagioni' },
  { id: 'draft', label: 'Draft' },
  { id: 'scambio', label: 'Scambi e rinnovi' },
  { id: 'record', label: 'Record' },
];

const KIND_ICONS = { titolo: '🏆', stagione: '📅', draft: '🎓', scambio: '🔁', rinnovo: '✍️', record: '⭐' };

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
    state.careerEvents.splice(0, state.careerEvents.length - EVENT_LIMIT);
  }
  return entry;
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
