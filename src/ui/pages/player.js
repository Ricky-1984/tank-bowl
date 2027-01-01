import { el, teamBadge } from '../components/team-badge.js';
import { playerAvatar, playerNumber } from '../components/player-avatar.js';
import { ROLE_LABELS, teamRosterHref } from './roster.js';
import { renderTabs } from '../components/tabs.js';
import { STAT_SCOPES, playerStatsForScope } from '../../data/statistics.js';
import { PERSONALITY_EFFECTS, effectiveOverall, potentialEstimate, starterIds } from '../../engine/management.js';
import {
  contractCapHit, formatMoney, formatSignedMoney, guaranteedRemaining,
} from '../../engine/finances.js';
import { renewalControl } from '../components/renewal-dialog.js';
import { compareButton } from '../components/player-compare.js';
import {
  IN_SEASON_PHASES, PRACTICE_SQUAD_LIMIT, buyoutQuote, cutPlayer,
  practicePromotionSalary, promotePracticePlayer,
  releasePracticePlayer,
} from '../../engine/market.js';
import { showConfirmDialog } from '../components/message-dialog.js';
import { ensureTeamIdentity, identityFor, isCaptain } from '../../engine/team-identity.js';
import { helmetSvg, kitSvg, monogramSvg, wordmarkHtml } from '../components/team-kit.js';

// Identità visiva (kit/casco/monogramma): solo presentazione, nessun
// effetto sul gioco. Chiamate difensive per i vecchi salvataggi e per
// squadre senza identità salvata: se qualcosa manca, la scheda resta
// quella di sempre senza errori.
function identityArt(svg, size, className) {
  if (!svg) return null;
  const wrap = el('span', className);
  wrap.setAttribute('aria-hidden', 'true');
  wrap.style.cssText = `display:inline-flex;flex:0 0 auto;width:${size}px;height:${size}px;max-width:100%;pointer-events:none`;
  wrap.innerHTML = svg;
  const node = wrap.querySelector('svg');
  if (node) node.style.cssText = 'width:100%;height:100%;display:block';
  return wrap;
}
function safeArt(build) {
  try { return build() || ''; } catch { return ''; }
}

// Striscia divisa nella scheda: maglia fronte e retro con numero e
// cognome, casco, monogramma/wordmark e patch capitano/campione.
function playerKitStrip(player, team, season) {
  if (!team) return null;
  try { ensureTeamIdentity(team); } catch { /* identità opzionale */ }
  const captain = safeArt(() => isCaptain(team, player)) === true;
  const championPatch = season != null
    && Number(safeArt(() => identityFor(team))?.championPatchSeason) === Number(season);
  const surname = player.name.split(' ').slice(-1)[0].toUpperCase();
  const kitOptions = {
    number: playerNumber(player), name: surname, captain,
    championPatch: championPatch ? season : false,
  };
  const strip = el('div', 'player-kit-strip');
  strip.style.cssText = 'display:flex;flex-wrap:wrap;align-items:center;gap:.6rem 1rem;margin-top:.8rem;max-width:100%';
  const figure = (art, caption) => {
    if (!art) return;
    const box = el('figure', 'player-kit-figure');
    box.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:.2rem;margin:0;min-width:0';
    const cap = el('figcaption', 'muted', caption);
    cap.style.cssText = 'font-size:.72rem;font-weight:700;text-align:center';
    box.append(art, cap);
    strip.append(box);
  };
  figure(identityArt(safeArt(() => kitSvg(team, 'home', { ...kitOptions, view: 'front' })), 76, 'player-kit-art'), 'Divisa casa · fronte');
  figure(identityArt(safeArt(() => kitSvg(team, 'home', { ...kitOptions, view: 'back' })), 76, 'player-kit-art'), 'Divisa casa · retro');
  figure(identityArt(safeArt(() => helmetSvg(team, 'home')), 64, 'player-helmet-art'), 'Casco');
  const brand = el('div', 'player-kit-brand');
  brand.style.cssText = 'display:flex;flex-wrap:wrap;align-items:center;gap:.5rem;min-width:0;max-width:100%';
  const monogram = identityArt(safeArt(() => monogramSvg(team)), 44, 'player-monogram-art');
  if (monogram) brand.append(monogram);
  const wordmark = safeArt(() => wordmarkHtml(team));
  if (wordmark) {
    const mark = el('span', 'player-wordmark');
    mark.style.cssText = 'min-width:0;max-width:100%;overflow-wrap:anywhere';
    mark.innerHTML = wordmark;
    brand.append(mark);
  }
  if (captain) brand.append(el('span', 'player-status-badge', 'C · Capitano'));
  if (championPatch) brand.append(el('span', 'player-status-badge', '🏆 Campione in carica'));
  if (brand.children.length) strip.append(brand);
  return strip.children.length ? strip : null;
}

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
  fumbleRecoveries: 'Fumble recuperati',
  defensiveTouchdowns: 'Touchdown difensivi',
  safeties: 'Safety',
  fumblesLost: 'Fumble persi',
  sacksTaken: 'Sack subiti',
  fieldGoalsMade: 'Field goal realizzati',
  fieldGoalsAttempted: 'Field goal tentati',
  extraPointsMade: 'Extra point realizzati',
  extraPointsAttempted: 'Extra point tentati',
  twoPointConversions: 'Conversioni da due punti',
  punts: 'Punt',
  puntYards: 'Yard su punt',
  kickoffReturns: 'Ritorni kickoff',
  kickoffReturnYards: 'Yard su ritorno kickoff',
  puntReturns: 'Ritorni punt',
  puntReturnYards: 'Yard su ritorno punt',
  puntFairCatches: 'Fair catch su punt',
  onsideAttempts: 'Onside kick tentati',
  onsideRecoveries: 'Onside kick recuperati',
  snaps: 'Snap giocati',
};

const ROLE_STATS = {
  QB: ['games', 'starts', 'passAttempts', 'passCompletions', 'passYards', 'passTouchdowns', 'interceptionsThrown', 'sacksTaken', 'rushAttempts', 'rushYards', 'rushTouchdowns'],
  RB: ['games', 'starts', 'rushAttempts', 'rushYards', 'rushTouchdowns', 'fumblesLost', 'targets', 'receptions', 'receivingYards', 'receivingTouchdowns'],
  WR: ['games', 'starts', 'targets', 'receptions', 'receivingYards', 'receivingTouchdowns'],
  TE: ['games', 'starts', 'targets', 'receptions', 'receivingYards', 'receivingTouchdowns'],
  OL: ['games', 'starts', 'snaps'],
  DL: ['games', 'starts', 'tackles', 'sacks', 'forcedFumbles', 'fumbleRecoveries', 'defensiveTouchdowns', 'safeties'],
  LB: ['games', 'starts', 'tackles', 'sacks', 'interceptions', 'forcedFumbles', 'fumbleRecoveries', 'defensiveTouchdowns', 'safeties'],
  CB: ['games', 'starts', 'interceptions', 'tackles', 'forcedFumbles', 'fumbleRecoveries', 'defensiveTouchdowns', 'safeties'],
  S: ['games', 'starts', 'tackles', 'interceptions', 'forcedFumbles', 'fumbleRecoveries', 'defensiveTouchdowns', 'safeties'],
  K: ['games', 'fieldGoalsMade', 'fieldGoalsAttempted', 'extraPointsMade', 'extraPointsAttempted'],
  P: ['games', 'punts', 'puntYards'],
  LS: ['games', 'snaps'],
};

export function findPlayer(state, playerId) {
  for (const team of state.teams) {
    const player = team.roster.find((candidate) => candidate.id === playerId);
    if (player) return { player, team };
    const practice = (team.practiceSquad ?? []).find((candidate) => candidate.id === playerId);
    if (practice) return { player: practice, team, practice: true };
  }
  const freeAgent = (state.freeAgents ?? []).find((candidate) => candidate.id === playerId);
  if (freeAgent) return { player: freeAgent, team: null, freeAgent: true };
  return null;
}

// Statistiche stagionali del singolo giocatore, consultabili nella sua
// pagina senza passare dalla pagina generale Statistiche. Finche il
// motore registra le prestazioni individuali a fine partita in
// seasonStats; prima della prima partita i valori restano a zero in
// modo esplicito.
export function playerSeasonStats(player, scope = 'total') {
  const source = playerStatsForScope(player, scope);
  const keys = [...(ROLE_STATS[player.role] ?? ['games', 'starts'])];
  // Ritorni solo se registrati: niente righe a zero per ogni WR/RB.
  for (const key of ['kickoffReturns', 'kickoffReturnYards', 'puntReturns', 'puntReturnYards', 'puntFairCatches', 'onsideAttempts', 'onsideRecoveries']) {
    if ((Number(source[key]) || 0) > 0 && !keys.includes(key)) keys.push(key);
  }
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
  if (!found) {
    const back = el('a', 'button', '← Torna alla Lega');
    back.href = '#/lega';
    root.append(back);
    root.append(el('h2', null, 'Giocatore non trovato'));
    root.append(el('p', 'muted', 'Questo giocatore non è più in una rosa o il collegamento è vecchio.'));
    return;
  }

  const { player } = found;
  const team = found.team ?? ctx.state.teams.find((candidate) => candidate.id === ctx.state.userTeamId);
  const isUserTeam = Boolean(found.team) && team.id === ctx.state.userTeamId;
  const back = el('a', 'button', found.freeAgent
    ? '← Torna al Mercato'
    : isUserTeam
      ? '← Torna alla rosa'
      : `← Torna alla rosa ${team.city} ${team.name}`.replace(/\s+/g, ' ').trim());
  back.href = found.freeAgent ? '#/mercato' : isUserTeam ? '#/rosa' : teamRosterHref(team.id);
  const topActions = el('div', 'action-row');
  topActions.append(back, compareButton(ctx, player.id, null, 'Confronta con un altro giocatore'));
  root.append(topActions);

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
    found.freeAgent ? el('p', 'muted', 'Free agent') : found.practice ? el('p', 'muted', `Practice squad · ${team.city} ${team.name}`) : teamBadge(team),
  );
  header.append(titleWrap);
  card.append(header);
  // Divisa solo per chi ha una squadra: un free agent non indossa
  // (ancora) i colori di nessuno, niente kit preso in prestito.
  if (found.team) {
    const kitStrip = playerKitStrip(player, team, ctx.state.season);
    if (kitStrip) card.append(kitStrip);
  }

  const estimate = potentialEstimate(team, player);
  const isStarter = starterIds(team).has(player.id);
  const badges = el('div', 'player-status-badges');
  badges.append(
    el('span', 'player-status-badge', isStarter ? '★ Titolare scelto' : 'Riserva'),
    el('span', 'player-status-badge', player.injuryDays > 0 ? `🤕 Fuori ${player.injuryDays} giorni` : '✅ Disponibile'),
    el('span', 'player-status-badge', `Valore effettivo ${effectiveOverall(player).toFixed(1)}`),
  );
  card.append(badges);
  card.append(descriptionValueList([
    ['Età', `${player.age} anni`],
    ['Overall', player.overall],
    ['Potenziale stimato', estimate.exact ? estimate.max : `${estimate.min}–${estimate.max} (scout livello ${team.staff.scout.level}/5)`],
    ['Forma', player.form],
    ['Scala forma', '65 neutro · 75 buona · 80+ ottima · 85 eccezionale'],
    ['Condizione', player.condition],
    ['Morale', player.morale],
    ['Perché questo morale', player.moraleReason ?? 'Nessun evento recente registrato'],
    ['Personalità', player.personality],
    ['Effetto personalità', PERSONALITY_EFFECTS[player.personality] ?? '—'],
    ['Contratto', player.contract
      ? `${formatMoney(player.contract.salary)}/anno · cap hit ${formatMoney(contractCapHit(player, ctx.state.season))} · garantito residuo ${formatMoney(guaranteedRemaining(player))} · ${player.contract.yearsLeft} ${player.contract.yearsLeft === 1 ? 'anno rimasto' : 'anni rimasti'} · ${player.contract.type === 'rookie' ? 'rookie' : player.contract.type === 'practice' ? 'practice' : 'veterano'}`
      : '—'],
    ['Infortunio', player.injuryDays > 0 ? `${player.injuryLabel ?? 'Infortunio'}: fuori circa ${player.injuryDays} giorni${player.injuryReturnDate ? `, rientro ${player.injuryReturnDate}` : ''}` : 'Disponibile'],
  ], 'player-facts description-value-list'));
  if (isUserTeam) {
    const status = el('p', 'management-status');
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    const done = (message) => {
      ctx.save();
      ctx.refresh?.();
      const next = document.querySelector('.management-status');
      if (next) next.textContent = message;
    };
    if (!found.practice) {
      const control = renewalControl(ctx, team, player, done);
      if (control.childNodes.length) {
        card.append(el('p', 'muted',
          'Contratto in scadenza: puoi proporgli il rinnovo ora, senza aspettare la free agency.'));
        card.append(control);
      }
    }
    // Gestione diretta dalla scheda: stessi blocchi e regole del
    // Mercato (fase, cronaca in corso, minimo di ruolo, practice piena).
    const canManage = ctx.state.phase === 'preseason' || IN_SEASON_PHASES.includes(ctx.state.phase);
    // In free agency il taglio è già possibile (libera cap per
    // firmare il sostituto nella stessa finestra); la practice
    // squad si gestisce in preseason e durante la stagione.
    const inFreeAgency = ctx.state.phase === 'offseason-free-agency';
    const practiceFull = (team.practiceSquad ?? []).length >= PRACTICE_SQUAD_LIMIT;
    const blockedReason = ctx.state.liveMatch
      ? 'Partita in corso: gestione bloccata fino a fine cronaca.'
      : !canManage
        ? inFreeAgency
          ? 'In free agency puoi tagliare il giocatore; lo spostamento in practice squad si sblocca in preseason.'
          : 'Rosa e practice si gestiscono in preseason e durante la stagione.'
        : null;
    const cutBlockedReason = ctx.state.liveMatch
      ? 'Partita in corso: gestione bloccata fino a fine cronaca.'
      : !canManage && !inFreeAgency
        ? 'Rosa e practice si gestiscono in preseason e durante la stagione.'
        : null;
    const buyout = found.practice ? null : buyoutQuote(ctx.state, team, player);
    // Previsione reale con la regola dei primi 53: un esubero fuori
    // dai 53 cap hit più cari non libera spazio, il suo dead money
    // lo riduce; dentro i 53 entra nel conteggio il 54° contratto.
    const buyoutCapNote = !buyout || buyout.rosterSize <= 53
      ? ''
      : buyout.countsInTop53
        ? ` Il 54° contratto (${formatMoney(buyout.replacementCapHit)}) entra nel conteggio dei 53.`
        : ' È fuori dai 53 cap hit più cari: il suo stipendio non occupa cap, ma il dead money sì.';
    const buyoutText = buyout
      ? ` Buyout in cassa ${formatMoney(buyout.cash)}, dead cap quest'anno ${formatMoney(buyout.currentDead)} (futuro ${formatMoney(buyout.futureDead)}). `
        + `Variazione reale spazio cap: ${formatSignedMoney(buyout.capSpaceDelta)} `
        + `(spazio ${formatMoney(buyout.capSpaceBefore)} → ${formatMoney(buyout.capSpaceAfter)}).${buyoutCapNote}`
      : '';
    const actions = el('div', 'action-row player-management-actions');
    const addAction = (label, { disabled = false, confirm, run }) => {
      const button = el('button', 'button', label);
      button.type = 'button';
      button.disabled = disabled;
      button.setAttribute('aria-label', `${label}: ${player.name}`);
      button.addEventListener('click', async () => {
        if (confirm && !await showConfirmDialog({ ...confirm, opener: button })) return;
        const result = run();
        if (!result.ok) { status.textContent = result.reason; return; }
        done(result.message);
      });
      actions.append(button);
      return button;
    };
    if (found.practice) {
      addAction(`Promuovi in rosa (${formatMoney(practicePromotionSalary(player, ctx.state))}/anno)`, {
        disabled: Boolean(blockedReason),
        run: () => {
          const result = promotePracticePlayer(ctx.state, team.id, player.id);
          return result.ok
            ? { ok: true, message: `${player.name} promosso in rosa. Rosa a ${team.roster.length}.` }
            : result;
        },
      });
      addAction('Taglia dalla practice', {
        disabled: Boolean(blockedReason),
        confirm: {
          title: `Tagliare ${player.name}?`,
          message: `${player.name} lascia la practice squad e diventa free agent: potrà firmarlo qualsiasi squadra.`,
          confirmLabel: 'Taglia',
          danger: true,
        },
        run: () => {
          const result = releasePracticePlayer(ctx.state, team.id, player.id);
          return result.ok
            ? { ok: true, message: `${player.name} tagliato dalla practice squad: ora è free agent.` }
            : result;
        },
      });
    } else {
      addAction('Sposta in practice squad', {
        disabled: Boolean(blockedReason) || practiceFull,
        confirm: {
          title: `Spostare ${player.name} in practice squad?`,
          message: `${player.name} lascia la rosa e firma un contratto practice ridotto, fuori dal salary cap.${buyoutText} Potrai promuoverlo di nuovo, ma un'altra squadra potrebbe offrirgli un posto in rosa.`,
          confirmLabel: 'Sposta in practice',
          danger: true,
        },
        run: () => {
          const result = cutPlayer(ctx.state, team.id, player.id, { practiceSquad: true });
          return result.ok
            ? { ok: true, message: `${player.name} in practice squad. Rosa a ${team.roster.length}.` }
            : result;
        },
      });
      addAction('Taglia giocatore', {
        disabled: Boolean(cutBlockedReason),
        confirm: {
          title: `Tagliare ${player.name}?`,
          message: `${player.name} lascia la rosa e diventa free agent.${buyoutText} Potrà firmarlo qualsiasi squadra.`,
          confirmLabel: 'Taglia',
          danger: true,
        },
        run: () => {
          const result = cutPlayer(ctx.state, team.id, player.id);
          return result.ok
            ? { ok: true, message: `${player.name} tagliato: ora è free agent. Rosa a ${team.roster.length}.` }
            : result;
        },
      });
    }
    card.append(el('h3', null, 'Gestione rosa'), actions);
    if (blockedReason) card.append(el('p', 'muted', blockedReason));
    else if (!found.practice && practiceFull) {
      card.append(el('p', 'muted',
        `Practice squad piena (${PRACTICE_SQUAD_LIMIT}/${PRACTICE_SQUAD_LIMIT}): libera un posto per spostarlo lì.`));
    }
    card.append(status);
  }
  root.append(card);

  // Statistiche stagionali direttamente sotto la card, cosi non serve
  // andare nella pagina generale delle statistiche.
  const statsCard = el('section', 'card player-stats');
  statsCard.setAttribute('aria-labelledby', 'player-stats-title');
  const statsTitle = el('h3', null, `Statistiche stagione ${ctx.state.season ?? ''}`.trim());
  statsTitle.id = 'player-stats-title';
  statsCard.append(statsTitle);
  statsCard.append(el('p', 'muted',
    'Il totale comprende stagione regolare e playoff; le tab li separano.'));
  const scopePanels = STAT_SCOPES.map(({ id, label }) => {
    const stats = playerSeasonStats(player, id);
    const panel = el('div', 'player-stats-panel');
    if (!stats.hasRecordedStats) {
      panel.append(el(
        'p',
        'muted player-stats-note',
        id === 'playoffs'
          ? 'Nessuna statistica playoff registrata finora in questa stagione.'
          : 'Nessuna statistica registrata finora in questa stagione: i valori partono da zero e si aggiorneranno a fine partita.',
      ));
    }
    panel.append(descriptionValueList(stats.rows, 'player-stats-list description-value-list'));
    return { label, content: panel };
  });
  statsCard.append(renderTabs('Ambito statistiche giocatore', scopePanels, 'player-stats-tabs'));
  root.append(statsCard);
  if (player.careerStats && Object.values(player.careerStats).some((value) => value > 0)) {
    const career = playerSeasonStats({ ...player, seasonStats: player.careerStats });
    const careerCard = el('section', 'card player-stats');
    careerCard.append(el('h3', null, 'Carriera'));
    careerCard.append(descriptionValueList(career.rows, 'player-stats-list description-value-list'));
    root.append(careerCard);
  }
}
