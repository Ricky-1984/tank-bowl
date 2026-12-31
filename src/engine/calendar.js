// Calendario datato (Bozza C): date, slot domenica/lunedì in prima
// TV, playoff sabato/domenica con settimana di riposo prima della
// finale e timeline offseason. Modulo puro: nessuna dipendenza da
// stato o UI, così stagione, mercato e gestione possono usarlo.

export const DAY_NAMES = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];
export const DAY_NAMES_CAP = ['Domenica', 'Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato'];
const MONTHS = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno',
  'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];

const DAY_MS = 86400000;

export function parseDate(iso) {
  const [year, month, day] = String(iso).split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

export function toISODate(date) {
  return date.toISOString().slice(0, 10);
}

export function addDays(iso, days) {
  return toISODate(new Date(parseDate(iso).getTime() + days * DAY_MS));
}

export function diffDays(fromIso, toIso) {
  return Math.round((parseDate(toIso) - parseDate(fromIso)) / DAY_MS);
}

export function weekday(iso) {
  return parseDate(iso).getUTCDay(); // 0 domenica ... 6 sabato
}

export function formatDate(iso, { weekdayName = true, year = false } = {}) {
  if (!iso) return '';
  const date = parseDate(iso);
  const base = `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}${year ? ` ${date.getUTCFullYear()}` : ''}`;
  return weekdayName ? `${DAY_NAMES_CAP[weekday(iso)]} ${base}` : base;
}

export function formatDateShort(iso) {
  if (!iso) return '';
  const date = parseDate(iso);
  const shortDay = ['dom', 'lun', 'mar', 'mer', 'gio', 'ven', 'sab'][weekday(iso)];
  return `${shortDay} ${date.getUTCDate()} ${MONTHS[date.getUTCMonth()].slice(0, 3)}`;
}

// Prima domenica di settembre: apertura stagione regolare.
export function seasonStartSunday(season) {
  let iso = `${season}-09-01`;
  while (weekday(iso) !== 0) iso = addDays(iso, 1);
  return iso;
}

export function roundSunday(season, round) {
  return addDays(seasonStartSunday(season), (round - 1) * 7);
}

// Date playoff NFL: Wild Card sabato/domenica/lunedì, Divisional
// sabato/domenica, Conference Finals domenica, settimana di
// riposo e Tank Bowl neutro la domenica successiva (settimana 23).
export function playoffDate(season, stage, index = 0) {
  const lastSunday = roundSunday(season, 18);
  if (stage === 'wildcard') {
    if (index < 2) return addDays(lastSunday, 6); // sabato
    if (index < 5) return addDays(lastSunday, 7); // domenica
    return addDays(lastSunday, 8); // lunedì
  }
  if (stage === 'divisional' || stage === 'semifinal') {
    return addDays(lastSunday, index < 2 ? 13 : 14); // sab, dom
  }
  if (stage === 'conference') return addDays(lastSunday, 21); // domenica
  if (stage === 'final') return addDays(lastSunday, 35); // domenica, dopo riposo
  return lastSunday;
}

export function finalDate(season) {
  return playoffDate(season, 'final', 0);
}

// Assegna data/ora/prima TV alle 272 partite regolari: domenica in
// finestre 15:00/18:00/20:45 e 1 lunedì 20:45 in prima TV per le
// settimane 1-17; settimana 18 tutta domenica, sole Division.
// Rotazione equa del lunedì: greedy deterministico che minimizza
// posticipi totali, in casa/fuori e lunedì consecutivi.
export function assignRegularSlots(fixtures, season) {
  const regular = fixtures.filter((fixture) => fixture.stage === 'regular');
  const mondayCount = new Map();
  const mondayHome = new Map();
  const lastMondayRound = new Map();
  const bump = (map, id) => map.set(id, (map.get(id) ?? 0) + 1);
  for (let round = 1; round <= 18; round++) {
    const roundFixtures = regular.filter((fixture) => fixture.round === round);
    const sunday = roundSunday(season, round);
    let mondayFixture = null;
    if (round < 18 && roundFixtures.length) {
      const score = (fixture) => {
        let value = 0;
        for (const [id, isHome] of [[fixture.homeId, true], [fixture.awayId, false]]) {
          value += (mondayCount.get(id) ?? 0) * 10;
          const home = mondayHome.get(id) ?? 0;
          const away = (mondayCount.get(id) ?? 0) - home;
          value += isHome ? Math.max(0, home - away) * 3 : Math.max(0, away - home) * 3;
          if (lastMondayRound.get(id) === round - 1) value += 25;
        }
        return value;
      };
      mondayFixture = [...roundFixtures].sort((a, b) => score(a) - score(b)
        || a.id.localeCompare(b.id))[0];
      bump(mondayCount, mondayFixture.homeId);
      bump(mondayCount, mondayFixture.awayId);
      bump(mondayHome, mondayFixture.homeId);
      lastMondayRound.set(mondayFixture.homeId, round);
      lastMondayRound.set(mondayFixture.awayId, round);
    }
    let sundayIndex = 0;
    for (const fixture of roundFixtures) {
      if (fixture === mondayFixture) {
        fixture.date = addDays(sunday, 1);
        fixture.time = '20:45';
        fixture.slot = 'monday';
        fixture.primeTime = true;
      } else {
        fixture.date = sunday;
        fixture.slot = 'sunday';
        if (round === 18 && sundayIndex === roundFixtures.length - 1) {
          fixture.time = '20:45';
          fixture.primeTime = true;
        } else if (round < 18 && sundayIndex === roundFixtures.length - 2) {
          // Sunday night: una gara in prima TV anche la domenica.
          fixture.time = '20:45';
          fixture.primeTime = true;
        } else {
          const early = Math.ceil((roundFixtures.length - (round < 18 ? 2 : 1)) / 2);
          fixture.time = sundayIndex < early ? '15:00' : '18:00';
          fixture.primeTime = false;
        }
        sundayIndex++;
      }
    }
  }
  return fixtures;
}

export function assignPlayoffSlot(fixture, season, index = 0) {
  fixture.date = playoffDate(season, fixture.stage, index);
  const day = weekday(fixture.date);
  fixture.slot = day === 6 ? 'saturday' : day === 1 ? 'monday' : 'sunday';
  if (fixture.stage === 'final') fixture.time = '20:45';
  else if (fixture.stage === 'conference') fixture.time = index === 0 ? '18:00' : '20:45';
  else if (fixture.stage === 'wildcard') fixture.time = ['18:00', '20:45', '15:00', '18:00', '20:45', '20:45'][index] ?? '18:00';
  else fixture.time = ['18:00', '20:45', '18:00', '20:45'][index] ?? '18:00';
  fixture.primeTime = true;
  return fixture;
}

// Trade deadline: venerdì della settimana 10, così l'ultima tornata
// di offerte (martedì-venerdì) resta decidibile fino alla scadenza.
export function tradeDeadlineDate(season) {
  return addDays(roundSunday(season, 9), 5);
}

// Timeline offseason datata, ancorata alla finale: chiusura il
// martedì dopo, draft giovedì-sabato, free agency 7 giorni, tagli
// preseason 7 giorni, poi pausa estiva fino alla preparazione di
// settembre. Le fasi si possono chiudere in anticipo dall'utente;
// alla scadenza avanzando di giorno si chiudono da sole.
export function offseasonTimeline(season) {
  const final = finalDate(season);
  const closure = addDays(final, 2); // martedì
  const draftStart = addDays(final, 4); // giovedì
  const draftEnd = addDays(draftStart, 2); // sabato
  const freeAgencyStart = addDays(draftEnd, 1);
  const freeAgencyEnd = addDays(freeAgencyStart, 6);
  const preseasonStart = addDays(freeAgencyEnd, 1);
  const preseasonEnd = addDays(preseasonStart, 6);
  return {
    finalDate: final,
    closureDate: closure,
    draftStart, draftEnd,
    freeAgencyStart, freeAgencyEnd,
    preseasonStart, preseasonEnd,
    preparationDate: addDays(seasonStartSunday(season + 1), -5), // martedì prima
    seasonStartDate: seasonStartSunday(season + 1),
  };
}

export function phaseWindow(timeline, phase) {
  if (!timeline) return null;
  if (phase === 'offseason-draft') return { start: timeline.draftStart, end: timeline.draftEnd, label: 'Draft' };
  if (phase === 'offseason-free-agency') return { start: timeline.freeAgencyStart, end: timeline.freeAgencyEnd, label: 'Free agency' };
  if (phase === 'preseason') return { start: timeline.preseasonStart, end: timeline.preseasonEnd, label: 'Tagli preseason' };
  return null;
}

// Tema del giorno: cosa succede e quali decisioni hanno senso.
export function dayTheme(iso, { phase } = {}) {
  if (phase === 'offseason-draft') return { title: 'Draft', body: 'Giornata di draft: scegli o simula fino alla tua scelta.' };
  if (phase === 'offseason-free-agency') return { title: 'Free agency', body: 'Finestra unica aperta: firma chi ti serve fino a 60.' };
  if (phase === 'preseason') return { title: 'Preseason', body: 'Tagli 60 → 53 e practice squad prima della stagione.' };
  switch (weekday(iso)) {
    case 2: return { title: 'Chiusura e ripartenza', body: 'Rapporti, finanze, offerte di scambio e candidati staff nuovi.' };
    case 3: return { title: 'Preparazione', body: 'Scouting avversaria e seduta principale.' };
    case 4: return { title: 'Allenamento', body: 'Seduta programmata e rapporto medico.' };
    case 5: return { title: 'Mercato e strutture', body: 'Scadenze offerte, practice squad, rinnovi e cantiere stadio.' };
    case 6: return { title: 'Rifinitura', body: 'Disponibilità finale, walkthrough e ultime scelte.' };
    case 0: return { title: 'Domenica di partite', body: 'Programma domenicale: classifica aggiornata in serata.' };
    case 1: return { title: 'Posticipo in prima TV', body: 'Lunedì sera chiude la giornata; revisione piano per chi ha giocato domenica.' };
    default: return { title: 'Giornata', body: '' };
  }
}
