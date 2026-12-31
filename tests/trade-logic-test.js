// Test logica scambi rivista (2026-12-19): valori giocatori/scelte
// sulla stessa scala, giocatore per sole scelte con taglio
// corrispondente CPU, protezione top-3 su entrambi i lati,
// spendacciona corretta e offerte CPU su tutta la rosa senza regali.
import assert from 'node:assert/strict';
import { createCareer } from '../src/state/game-state.js';
import {
  cutPlayer, ensureInSeasonFreeAgents, estimatedPickPosition,
  evaluateTrade, executeTrade, generateCpuCpuTrades,
  generateTradeOffers, pickValue, playerTradeValue,
  promotePracticePlayer, teamPicks,
} from '../src/engine/market.js';
import { addDays, roundSunday, tradeDeadlineDate } from '../src/engine/calendar.js';

const synthetic = (overall, role = 'WR', age = 27) => ({
  overall, potential: overall, age, role,
  contract: { salary: 3, yearsLeft: 3 },
});

// Scala: rotazione ≈ scelta tarda, titolare ≈ 2ª/3ª, stella ≈ 1ª.
const state = createCareer({ seed: 'scambi-scala' });
const first = pickValue(state, { year: state.season + 1, round: 1, originalTeamId: 'user' });
const third = pickValue(state, { year: state.season + 1, round: 3, originalTeamId: 'user' });
const fifth = pickValue(state, { year: state.season + 1, round: 5, originalTeamId: 'user' });
const seventh = pickValue(state, { year: state.season + 1, round: 7, originalTeamId: 'user' });
assert.ok(first >= 30 && first <= 58, `1ª scelta per posizione stimata: ${first}`);
assert.ok(first > third && third > fifth && fifth > seventh && seventh > 0,
  'valori pick decrescenti round 1-7');
// Fasce scelte Fase 3, alleggerite 2ª-7ª −4% (2026-12-24): valori
// prima/ultima del round e continuità tra round consecutivi.
{
  const at = (round, pickInRound) => pickValue(state, {
    year: state.season + 1, round, originalTeamId: 'user', pickInRound,
  });
  const expected = [
    [58, 34], [27.8, 20.2], [18.2, 13.4], [13, 9.6], [9.1, 7.3], [7.1, 5.4], [5.2, 3.6],
  ];
  expected.forEach(([early, late], index) => {
    assert.equal(at(index + 1, 1), early, `prima scelta round ${index + 1}`);
    assert.equal(at(index + 1, 32), late, `ultima scelta round ${index + 1}`);
    if (index > 0) {
      assert.ok(Math.abs(at(index, 32) - early) <= 6.5,
        `continuità fine round ${index} / inizio round ${index + 1}`);
    }
  });
}
assert.ok(playerTradeValue(synthetic(85)) > third, 'titolare forte sopra una 3ª');
assert.ok(playerTradeValue(synthetic(75)) > fifth, 'titolare sopra una 5ª');
assert.ok(playerTradeValue(synthetic(85, 'QB')) > playerTradeValue(synthetic(85, 'RB')),
  'premio ruolo QB');
assert.ok(playerTradeValue(synthetic(85, 'WR', 24)) > playerTradeValue(synthetic(85, 'WR', 33)),
  'età conta');
// Il potenziale non ribalta più la gerarchia: giovane 73 promettente
// resta sotto un titolare 85.
assert.ok(playerTradeValue({ ...synthetic(73, 'S', 22), potential: 87 })
  < playerTradeValue(synthetic(85, 'S', 27)), 'potenziale con tetto');
// La 1ª della squadra debole vale più di quella della forte.
const strengths = state.teams.map((team) => ({
  team, avg: team.roster.reduce((sum, p) => sum + p.overall, 0) / team.roster.length,
})).sort((a, b) => a.avg - b.avg);
assert.ok(pickValue(state, { year: state.season + 1, round: 1, originalTeamId: strengths[0].team.id })
  > pickValue(state, { year: state.season + 1, round: 1, originalTeamId: strengths.at(-1).team.id }),
  'posizione proiettata conta');
assert.ok(estimatedPickPosition(state, { originalTeamId: strengths[0].team.id }) <= 3,
  'squadra debole proiettata in testa al draft');
assert.ok(estimatedPickPosition(state, { originalTeamId: strengths.at(-1).team.id }) >= 30,
  'squadra forte proiettata in coda al draft');
assert.equal(Math.min(...state.teams.map((team) => estimatedPickPosition(state, { originalTeamId: team.id }))), 1);
assert.equal(Math.max(...state.teams.map((team) => estimatedPickPosition(state, { originalTeamId: team.id }))), 32);

// Spendacciona: paga il premio per prendere il nome, non sconta
// quando cede lei la stella (prima era invertita).
{
  const s = createCareer({ seed: 'scambi-spendacciona' });
  const cpu = s.teams.find((team) => team.personality === 'spendacciona');
  const userStar = [...s.teams[0].roster].filter((p) => !['K', 'P', 'LS'].includes(p.role)).sort((a, b) => b.overall - a.overall)[0];
  userStar.overall = 88; userStar.potential = 88; userStar.age = 27;
  const cpuPick = teamPicks(s, cpu.id).find((pick) => pick.round === 2);
  const buying = evaluateTrade(s, {
    fromTeamId: 'user', toTeamId: cpu.id,
    givePlayerIds: [userStar.id], receivePickIds: [cpuPick.id],
  });
  assert.equal(buying.threshold, 0.96, 'spendacciona paga per il nome');
  const cpuStar = [...cpu.roster].filter((p) => !['K', 'P', 'LS'].includes(p.role)).sort((a, b) => b.overall - a.overall)[0];
  cpuStar.overall = 88; cpuStar.potential = 88; cpuStar.age = 27;
  const userPick = teamPicks(s, 'user').find((pick) => pick.round === 2);
  const surplus = [...s.teams[0].roster].filter((p) => p.role === 'WR')
    .sort((a, b) => a.overall - b.overall)[0];
  cutPlayer(s, 'user', surplus.id); // posto in rosa per ricevere
  const selling = evaluateTrade(s, {
    fromTeamId: 'user', toTeamId: cpu.id,
    givePickIds: [userPick.id], receivePlayerIds: [cpuStar.id],
  });
  assert.equal(selling.threshold, 1.06, 'spendacciona non svende la sua stella');
}

// Giocatore per sole scelte a rose piene: la CPU taglia un esubero
// dichiarato, le rose restano a 53/52.
{
  const s = createCareer({ seed: 'scambi-sole-scelte' });
  const cpu = s.teams[1];
  const target = [...s.teams[0].roster].filter((p) => p.role === 'WR')
    .sort((a, b) => b.overall - a.overall)[1];
  target.overall = 76; target.potential = 78; target.age = 28;
  const pick = teamPicks(s, cpu.id).find((item) => item.round === 3);
  const evaluation = evaluateTrade(s, {
    fromTeamId: 'user', toTeamId: cpu.id,
    givePlayerIds: [target.id], receivePickIds: [pick.id],
  });
  assert.equal(evaluation.ok, true, evaluation.reason);
  assert.equal(evaluation.correspondingReleases.length, 1, 'taglio corrispondente CPU');
  assert.match(evaluation.reason, /taglierebbe/);
  const released = evaluation.correspondingReleases[0].player;
  const result = executeTrade(s, {
    fromTeamId: 'user', toTeamId: cpu.id,
    givePlayerIds: [target.id], receivePickIds: [pick.id],
  }, { force: true });
  assert.equal(result.ok, true);
  assert.equal(cpu.roster.length, 53, 'CPU resta a 53');
  assert.equal(s.teams[0].roster.length, 52, 'utente a 52, posto libero');
  assert.ok(cpu.roster.some((p) => p.id === target.id), 'giocatore arrivato');
  assert.ok(s.freeAgents.some((p) => p.id === released.id), 'esubero tagliato in free agency');
  assert.equal(pick.ownerTeamId, 'user', 'scelta arrivata');
  // Regressione inbox: accettare un'offerta CPU forza lo scambio
  // anche sotto soglia preventiva, ma il messaggio concluso non deve
  // riusare il testo "rifiuta / aggiungi / taglierebbe".
  const inbox = s.inbox.find((message) => message.title.includes('concluso'));
  assert.ok(inbox, 'messaggio inbox scambio presente');
  assert.match(inbox.body, /^Scambio concluso\. Hai ceduto /);
  assert.match(inbox.body, new RegExp(target.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.match(inbox.body, /ha tagliato/);
  assert.doesNotMatch(inbox.body, /rifiuta|Aggiungi una scelta|taglierebbe/);
  const career = s.careerEvents.find((event) => event.kind === 'scambio');
  assert.equal(career.body, inbox.body, 'cronologia con lo stesso testo concluso');
}

// Sole scelte per un giocatore: a rosa piena l'utente deve prima
// tagliare qualcuno (mai tagli silenziosi sulla sua squadra).
{
  const s = createCareer({ seed: 'scambi-acquisto' });
  const cpu = s.teams[1];
  const target = [...cpu.roster].filter((p) => p.role === 'LB')
    .sort((a, b) => b.overall - a.overall)[1];
  target.overall = 74; target.potential = 76; target.age = 28;
  const pick = teamPicks(s, 'user').find((item) => item.round === 3);
  const blocked = evaluateTrade(s, {
    fromTeamId: 'user', toTeamId: cpu.id,
    givePickIds: [pick.id], receivePlayerIds: [target.id],
  });
  assert.equal(blocked.ok, false);
  assert.match(blocked.reason, /taglia prima un giocatore/);
  const surplus = [...s.teams[0].roster].filter((p) => p.role === 'WR')
    .sort((a, b) => a.overall - b.overall)[0];
  assert.equal(cutPlayer(s, 'user', surplus.id).ok, true);
  const evaluation = evaluateTrade(s, {
    fromTeamId: 'user', toTeamId: cpu.id,
    givePickIds: [pick.id], receivePlayerIds: [target.id],
  });
  assert.equal(evaluation.ok, true, evaluation.reason);
}

// Protezione top-3 sulla 1ª CPU: sconto in valutazione e clausola
// davvero registrata (prima lo sconto c'era, la clausola no).
{
  const s = createCareer({ seed: 'scambi-protezione' });
  const cpu = s.teams[1];
  const star = [...s.teams[0].roster].sort((a, b) => b.overall - a.overall)[0];
  star.overall = 90; star.potential = 90; star.age = 26;
  const cpuFirst = teamPicks(s, cpu.id)
    .find((pick) => pick.round === 1 && pick.originalTeamId === cpu.id);
  const plain = evaluateTrade(s, {
    fromTeamId: 'user', toTeamId: cpu.id,
    givePlayerIds: [star.id], receivePickIds: [cpuFirst.id],
  });
  const protectedEval = evaluateTrade(s, {
    fromTeamId: 'user', toTeamId: cpu.id,
    givePlayerIds: [star.id], receivePickIds: [cpuFirst.id],
    protectReceivePickId: cpuFirst.id,
  });
  assert.ok(protectedEval.receiveValue < plain.receiveValue, 'protezione sconta il valore');
  const result = executeTrade(s, {
    fromTeamId: 'user', toTeamId: cpu.id,
    givePlayerIds: [star.id], receivePickIds: [cpuFirst.id],
    protectReceivePickId: cpuFirst.id,
  }, { force: true });
  assert.equal(result.ok, true);
  assert.equal(cpuFirst.ownerTeamId, 'user');
  assert.equal(cpuFirst.protection, 'top3', 'clausola registrata anche lato CPU');
  // Protezione chiesta su una scelta non propria: nessun sconto.
  const s2 = createCareer({ seed: 'scambi-protezione-finta' });
  const foreign = teamPicks(s2, 'user').find((pick) => pick.round === 1);
  foreign.originalTeamId = s2.teams[1].id;
  const cpuDepth = [...s2.teams[1].roster].sort((a, b) => a.overall - b.overall)[0];
  const noDiscount = evaluateTrade(s2, {
    fromTeamId: 'user', toTeamId: s2.teams[1].id,
    givePickIds: [foreign.id], receivePlayerIds: [cpuDepth.id],
    protectGivePickId: foreign.id,
  });
  const baseline = evaluateTrade(s2, {
    fromTeamId: 'user', toTeamId: s2.teams[1].id,
    givePickIds: [foreign.id], receivePlayerIds: [cpuDepth.id],
  });
  assert.equal(noDiscount.giveValue, baseline.giveValue, 'niente sconto su scelta altrui');
}

// Scambi CPU-CPU: 0-2 a tornata, equilibrati, idempotenti nella
// stessa settimana, mai dopo la trade deadline, utente mai coinvolto.
{
  const s = createCareer({ seed: 'scambi-cpu-cpu' });
  let totalTrades = 0;
  for (let week = 3; week <= 8; week++) {
    s.week = week;
    s.calendar.date = addDays(roundSunday(s.season, week), 2); // martedì chiusura
    s.teams.forEach((team, index) => {
      team.wins = (index + week) % 6;
      team.losses = Math.max(0, week - 1 - team.wins);
    });
    const trades = week === 3
      ? generateCpuCpuTrades(s, { random: () => 0 }) // tornata tranquilla forzata dal dado
      : generateCpuCpuTrades(s);
    assert.ok(trades.length <= 2, `max 2 scambi CPU a tornata: ${trades.length}`);
    assert.equal(generateCpuCpuTrades(s).length, 0,
      'idempotente: richiamo nella stessa tornata senza nuovi scambi');
    for (const trade of trades) {
      assert.ok(trade.ratio >= 0.9 && trade.ratio <= 1.1,
        `pacchetto equilibrato: ${trade.summary} ratio ${trade.ratio}`);
      assert.notEqual(trade.fromTeamId, 'user');
      assert.notEqual(trade.toTeamId, 'user');
    }
    assert.ok(s.teams.every((team) => team.roster.length <= 53), 'rose CPU entro il limite');
    totalTrades += trades.length;
  }
  assert.ok(totalTrades > 0, 'la lega CPU si muove durante la stagione');
  s.week = 10;
  s.calendar.date = addDays(tradeDeadlineDate(s.season), 1);
  assert.equal(generateCpuCpuTrades(s, { force: true }).length, 0,
    'niente scambi CPU dopo la trade deadline');
  const blocked = evaluateTrade(s, {
    fromTeamId: 'user', toTeamId: s.teams[1].id,
    givePlayerIds: [s.teams[0].roster[0].id],
    receivePlayerIds: [s.teams[1].roster[0].id],
  });
  assert.equal(blocked.ok, false, 'deadline passata blocca anche le proposte utente');
  assert.match(blocked.reason, /Trade deadline passata/);
}

// Parita in entrambe le direzioni (2026-12-20): niente premio
// automatico del 3% per chi propone. Una CPU equilibrata accetta
// un pacchetto di pari valore; il rifiuto dice quanti punti mancano.
{
  const s = createCareer({ seed: 'scambi-parita' });
  const cpu = s.teams.find((team) => !team.isUser
    && !['ricostruzione', 'spendacciona', 'difensiva'].includes(team.personality))
    ?? s.teams[1];
  cpu.personality = 'equilibrata';
  cpu.wins = 0; cpu.losses = 0; cpu.ties = 0;
  const mine = [...s.teams[0].roster].filter((p) => p.role === 'WR')
    .sort((a, b) => b.overall - a.overall)[1];
  const theirs = [...cpu.roster].filter((p) => p.role === 'WR')
    .sort((a, b) => Math.abs(playerTradeValue(a) - playerTradeValue(mine))
      - Math.abs(playerTradeValue(b) - playerTradeValue(mine)))[0];
  // Stesso valore esatto: deve accettare alla pari.
  theirs.overall = mine.overall; theirs.potential = mine.potential;
  theirs.age = mine.age; theirs.contract = { ...mine.contract };
  const even = evaluateTrade(s, {
    fromTeamId: 'user', toTeamId: cpu.id,
    givePlayerIds: [mine.id], receivePlayerIds: [theirs.id],
  });
  assert.equal(even.threshold, 0.99, 'soglia base quasi parità');
  assert.ok(Math.abs(even.requiredValue - even.receiveValue * 0.99) <= 0.1, 'richiesto = 99% del valore chiesto');
  assert.equal(even.accepted, true, `pari valore accettato: ${even.reason}`);
  assert.match(even.thresholdReason, /parità/);
  const surplus = [...s.teams[0].roster].filter((p) => p.role === 'WR' && p.id !== mine.id)
    .sort((a, b) => a.overall - b.overall)[0];
  cutPlayer(s, 'user', surplus.id); // posto in rosa per ricevere
  const short = evaluateTrade(s, {
    fromTeamId: 'user', toTeamId: cpu.id,
    givePickIds: [teamPicks(s, 'user').find((pick) => pick.round === 7).id],
    receivePlayerIds: [theirs.id],
  });
  assert.equal(short.accepted, false);
  assert.match(short.reason, /Mancano [\d.]+ punti/);
}

// Massa offerte: tutta la rosa, tipi realistici, niente regali.
{
  const kinds = {};
  const targets = [];
  const ratios = [];
  let offerCount = 0;
  let sameRoleOffers = 0;
  let sameRoleWithPicks = 0;
  for (let i = 0; i < 80; i++) {
    const s = createCareer({ seed: `scambi-massa-${i}` });
    if (i % 2 === 0) {
      s.phase = 'preseason';
    } else {
      // Martedì di settimana 5, record sparsi per il contesto.
      s.week = 5;
      s.calendar.date = addDays(roundSunday(s.season, 5), -5);
      s.teams.forEach((team, index) => {
        team.wins = (i + index * 2) % 6;
        team.losses = 5 - team.wins;
      });
    }
    const offers = generateTradeOffers(s, { force: i % 2 === 0 });
    offerCount += offers.length;
    for (const offer of offers) {
      kinds[offer.kind] = (kinds[offer.kind] ?? 0) + 1;
      ratios.push(offer.offerValue / offer.targetValue);
      const target = s.teams[0].roster.find((p) => p.id === offer.givePlayerIds[0]);
      targets.push(target);
      const cpu = s.teams.find((team) => team.id === offer.fromTeamId);
      const received = offer.receivePlayerIds
        .map((id) => cpu.roster.find((p) => p.id === id)).filter(Boolean);
      if (received.some((p) => p.role === target.role)) {
        sameRoleOffers += 1;
        if (offer.receivePickIds.length) sameRoleWithPicks += 1;
      }
      assert.ok(offer.offerValue / offer.targetValue <= 1.08,
        `offerta-regalo: ${offer.summary}`);
      assert.ok(offer.offerValue / offer.targetValue >= 0.95,
        `offerta-sotto-parita: ${offer.summary}`);
    }
    // Accettare la prima offerta lascia rose valide.
    if (offers.length && i % 16 === 0) {
      const offer = offers[0];
      const result = executeTrade(s, {
        fromTeamId: 'user', toTeamId: offer.fromTeamId,
        givePlayerIds: offer.givePlayerIds, receivePlayerIds: offer.receivePlayerIds,
        givePickIds: offer.givePickIds, receivePickIds: offer.receivePickIds,
      }, { force: true });
      assert.equal(result.ok, true, result.reason);
      assert.ok(s.teams.every((team) => team.roster.length <= (s.phase === 'preseason' ? 60 : 53)), 'rose entro il limite');
    }
  }
  assert.ok(offerCount / 80 > 2, `offerte per tornata: ${offerCount / 80}`);
  const picksShare = kinds.scelte / offerCount;
  // Pari ruolo preferito dal 2026-12-31 (bonus punteggio + candidati
  // pari ruolo nei misti): sole scelte circa 47%, pari ruolo circa
  // un terzo delle offerte, spesso con scelte di conguaglio.
  assert.ok(picksShare > 0.36 && picksShare < 0.58,
    `sole scelte circa 47%: ${(picksShare * 100).toFixed(1)}% ${JSON.stringify(kinds)}`);
  const sameRoleShare = sameRoleOffers / offerCount;
  assert.ok(sameRoleShare > 0.22 && sameRoleShare < 0.48,
    `pari ruolo circa un terzo: ${(sameRoleShare * 100).toFixed(1)}%`);
  assert.ok(sameRoleWithPicks > sameRoleOffers * 0.4,
    `pari ruolo spesso con scelte: ${sameRoleWithPicks}/${sameRoleOffers}`);
  assert.ok(kinds.giocatore > 0 && kinds.misto > 0, 'anche scambi giocatore e misti');
  const below78 = targets.filter((p) => p.overall < 78).length / targets.length;
  // Combinata cap/stipendi 2026-12-29: i prezzi nuovi -15% rendono
  // i contratti già firmati (e quelli iniziali) sopra mercato, il
  // valore di scambio dei titolari cala e le chiamate si spostano
  // leggermente verso di loro. Resta la maggioranza sotto 78:
  // 51,0% su 960 offerte (320 tornate, verifica 2026-12-29).
  assert.ok(below78 >= 0.5, `non solo i migliori: sotto 78 il ${(below78 * 100).toFixed(0)}%`);
  assert.ok(targets.some((p) => p.overall >= 84), 'anche le stelle ricevono chiamate');
  assert.ok(targets.some((p) => p.overall < 70), 'anche la rotazione riceve chiamate');
  const medianRatio = [...ratios].sort((a, b) => a - b)[Math.floor(ratios.length / 2)];
  assert.ok(medianRatio >= 1 && medianRatio <= 1.04,
    `offerte CPU dalla parita in su, mediana ${medianRatio.toFixed(3)}`);
  console.log(`trade-logic-test PASS · offerte ${offerCount} su 80 tornate · tipi ${JSON.stringify(kinds)}`
    + ` · rapporto mediano ${medianRatio.toFixed(2)} · target sotto 78 ${(below78 * 100).toFixed(0)}%`);
}

// Ruolo da titolare scoperto (2026-12-20, screenshot Riccardo):
// unico LS ceduto per una 6ª scelta pari valore. Con un sostituto
// in practice squad o tra i free agent lo scambio passa e il
// verdetto lo dichiara; l'utente sceglie lui se promuovere/firmare,
// le CPU si riparano in esecuzione. Senza alternativa, blocco con
// squadra, ruolo e cosa fare prima.
{
  // Caso screenshot: sostituto free agent.
  const s = createCareer({ seed: 'scambi-ls-free-agent' });
  ensureInSeasonFreeAgents(s); // come aprendo Mercato
  const cpu = s.teams[1];
  const ls = s.teams[0].roster.find((p) => p.role === 'LS');
  ls.overall = 73; ls.potential = 73; ls.age = 31;
  const pick = teamPicks(s, cpu.id).find((item) => item.round === 6);
  const evaluation = evaluateTrade(s, {
    fromTeamId: 'user', toTeamId: cpu.id,
    givePlayerIds: [ls.id], receivePickIds: [pick.id],
  });
  assert.equal(evaluation.ok, true, evaluation.reason);
  assert.equal(evaluation.replacementMoves.length, 1, 'sostituto individuato');
  assert.equal(evaluation.replacementMoves[0].kind, 'free-agent');
  assert.match(evaluation.reason, /resteresti senza LS da titolare/);
  assert.match(evaluation.reason, /firma .* dai free agent/);
  const replacement = evaluation.replacementMoves[0].player;
  const result = executeTrade(s, {
    fromTeamId: 'user', toTeamId: cpu.id,
    givePlayerIds: [ls.id], receivePickIds: [pick.id],
  }, { force: true });
  assert.equal(result.ok, true, result.reason);
  assert.ok(cpu.roster.some((p) => p.id === ls.id), 'LS arrivato alla CPU');
  assert.equal(pick.ownerTeamId, 'user', '6ª scelta arrivata');
  assert.ok(!s.teams[0].roster.some((p) => p.role === 'LS'),
    'nessuna firma silenziosa sulla squadra utente');
  assert.ok(s.freeAgents.some((p) => p.id === replacement.id),
    'sostituto ancora firmabile');
  const inbox = s.inbox.find((message) => message.title.includes('concluso'));
  assert.match(inbox.body, /Resti senza LS da titolare: firma /);
}
{
  // Sostituto in practice squad: verdetto dice di promuoverlo.
  const s = createCareer({ seed: 'scambi-ls-practice' });
  ensureInSeasonFreeAgents(s);
  const cpu = s.teams[1];
  const ls = s.teams[0].roster.find((p) => p.role === 'LS');
  const backup = s.freeAgents.find((p) => p.role === 'LS');
  s.freeAgents = s.freeAgents.filter((p) => p.id !== backup.id);
  s.teams[0].practiceSquad.push(backup);
  const pick = teamPicks(s, cpu.id).find((item) => item.round === 6);
  const evaluation = evaluateTrade(s, {
    fromTeamId: 'user', toTeamId: cpu.id,
    givePlayerIds: [ls.id], receivePickIds: [pick.id],
  });
  assert.equal(evaluation.ok, true, evaluation.reason);
  assert.equal(evaluation.replacementMoves[0].kind, 'practice');
  assert.match(evaluation.reason, /promuovi .* dalla practice squad/);
  const result = executeTrade(s, {
    fromTeamId: 'user', toTeamId: cpu.id,
    givePlayerIds: [ls.id], receivePickIds: [pick.id],
  }, { force: true });
  assert.equal(result.ok, true, result.reason);
  assert.ok(s.teams[0].practiceSquad.some((p) => p.id === backup.id),
    'promozione lasciata alla scelta utente');
  assert.equal(promotePracticePlayer(s, 'user', backup.id).ok, true,
    'promozione possibile dopo lo scambio');
  assert.ok(s.teams[0].roster.some((p) => p.id === backup.id), 'LS coperto');
}
{
  // Nessuna alternativa: blocco chiaro, non generico.
  const s = createCareer({ seed: 'scambi-ls-nessuno' });
  const cpu = s.teams[1];
  const ls = s.teams[0].roster.find((p) => p.role === 'LS');
  const pick = teamPicks(s, cpu.id).find((item) => item.round === 6);
  const blocked = evaluateTrade(s, {
    fromTeamId: 'user', toTeamId: cpu.id,
    givePlayerIds: [ls.id], receivePickIds: [pick.id],
  });
  assert.equal(blocked.ok, false);
  assert.match(blocked.reason, /La tua squadra resterebbe senza LS da titolare/);
  assert.match(blocked.reason, /nessun LS disponibile in practice squad o tra i free agent/);
}
{
  // CPU che cede il suo unico LS: si ripara firmando il sostituto.
  const s = createCareer({ seed: 'scambi-ls-cpu' });
  ensureInSeasonFreeAgents(s);
  const cpu = s.teams[1];
  const cpuLs = cpu.roster.find((p) => p.role === 'LS');
  const surplus = [...s.teams[0].roster].filter((p) => p.role === 'WR')
    .sort((a, b) => a.overall - b.overall)[0];
  cutPlayer(s, 'user', surplus.id); // posto per ricevere il LS
  const pick = teamPicks(s, 'user').find((item) => item.round === 6);
  const evaluation = evaluateTrade(s, {
    fromTeamId: 'user', toTeamId: cpu.id,
    givePickIds: [pick.id], receivePlayerIds: [cpuLs.id],
  });
  assert.equal(evaluation.ok, true, evaluation.reason);
  assert.equal(evaluation.replacementMoves.length, 1, 'sostituto CPU individuato');
  assert.match(evaluation.reason, /firmerebbe il free agent|promuoverebbe/);
  const result = executeTrade(s, {
    fromTeamId: 'user', toTeamId: cpu.id,
    givePickIds: [pick.id], receivePlayerIds: [cpuLs.id],
  }, { force: true });
  assert.equal(result.ok, true, result.reason);
  assert.ok(cpu.roster.some((p) => p.role === 'LS'), 'CPU di nuovo con un LS');
  assert.ok(cpu.roster.length <= 53, 'rosa CPU entro il limite');
  const inbox = s.inbox.find((message) => message.title.includes('concluso'));
  assert.match(inbox.body, /ha firmato il free agent|ha promosso/);
}
