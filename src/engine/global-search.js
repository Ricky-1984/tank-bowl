// Ricerca globale (desktop): giocatore, squadra o notizia da
// ovunque. Solo dati veri dello stato: rose, practice squad, free
// agent, prospetti draft, squadre, notizie di lega e inbox.
import { generateLeagueNews } from './news.js';

export function normalizeSearchText(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

function scoreMatch(haystack, query) {
  const text = normalizeSearchText(haystack);
  if (!text || !query) return -1;
  if (text === query) return 100;
  if (text.startsWith(query)) return 80;
  if (text.split(/\s+/).some((word) => word.startsWith(query))) return 60;
  if (text.includes(query)) return 40;
  return -1;
}

function teamLabel(team) {
  return `${team.city ?? ''} ${team.name ?? ''}`.trim();
}

export function searchGlobal(state, rawQuery, { limit = 8, translate = (text) => text } = {}) {
  const scoreTranslated = (haystack, query) => Math.max(
    scoreMatch(haystack, query), scoreMatch(translate(haystack), query));
  const query = normalizeSearchText(rawQuery);
  if (!state || query.length < 2) return [];
  const results = [];
  const push = (score, item) => { if (score >= 0) results.push({ score, ...item }); };

  for (const team of state.teams ?? []) {
    push(scoreTranslated(teamLabel(team), query), {
      kind: 'squadra', icon: team.logo ?? '🏈',
      title: teamLabel(team),
      detail: team.isUser ? 'La tua squadra' : 'Squadra',
      href: team.isUser ? '#/rosa' : `#/squadra/${encodeURIComponent(team.id)}`,
    });
    const pools = [
      ...(team.roster ?? []).map((player) => [player, teamLabel(team)]),
      ...(team.practiceSquad ?? []).map((player) => [player, `${teamLabel(team)} · practice squad`]),
    ];
    for (const [player, where] of pools) {
      push(scoreMatch(player.name, query), {
        kind: 'giocatore', icon: '👤',
        title: player.name,
        detail: `${player.role} ${player.overall} · ${where}`,
        href: `#/giocatore/${encodeURIComponent(player.id)}`,
      });
    }
  }
  for (const player of state.freeAgents ?? []) {
    push(scoreMatch(player.name, query), {
      kind: 'giocatore', icon: '👤',
      title: player.name,
      detail: `${player.role} ${player.overall} · free agent`,
      href: '#/mercato',
    });
  }
  for (const prospect of state.draft?.prospects ?? []) {
    if (prospect.draftedBy) continue;
    push(scoreMatch(prospect.name, query), {
      kind: 'giocatore', icon: '🎓',
      title: prospect.name,
      detail: `${prospect.role} · prospetto draft ${state.draft.year ?? state.season}`,
      href: '#/mercato',
    });
  }
  const news = [
    ...generateLeagueNews(state, { limit: Number.POSITIVE_INFINITY }),
    ...(state.inbox ?? []).map((message) => ({
      id: message.id, title: message.title, body: message.body, fixtureId: message.fixtureId,
      inboxId: message.id,
    })),
  ];
  const seenNews = new Set();
  for (const item of news) {
    const key = normalizeSearchText(item.title);
    if (!key || seenNews.has(key)) continue;
    seenNews.add(key);
    push(Math.max(scoreTranslated(item.title, query), scoreTranslated(item.body, query) - 10), {
      kind: 'notizia', icon: '📰',
      title: item.title,
      detail: 'Notizia',
      href: item.inboxId ? `#/inbox/${encodeURIComponent(item.inboxId)}` : item.fixtureId ? `#/partita/${encodeURIComponent(item.fixtureId)}` : '#/home',
    });
  }
  const kindOrder = { giocatore: 0, squadra: 1, notizia: 2 };
  return results
    .sort((a, b) => b.score - a.score
      || kindOrder[a.kind] - kindOrder[b.kind]
      || a.title.localeCompare(b.title))
    .slice(0, limit)
    .map(({ score, ...item }) => item);
}
