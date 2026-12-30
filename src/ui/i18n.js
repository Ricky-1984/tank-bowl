// Lingua dell'interfaccia: italiano (sorgente), inglese e spagnolo.
//
// Il gioco è nato con le stringhe italiane nel codice. Per non
// riscrivere motore e salvataggi (messaggi e cronache già salvati
// restano come sono stati generati), la traduzione avviene sul DOM
// renderizzato: dizionario per etichette e frasi intere, più pochi
// pattern con numeri/date. Le stringhe non ancora in dizionario
// restano in italiano (fallback), così la copertura può crescere
// senza rompere nulla. La scelta è una preferenza del dispositivo,
// salvata anche in state.settings.language e nel mirror sincrono.

export const LANGUAGES = [
  { id: 'it', label: 'Italiano', locale: 'it-IT' },
  { id: 'en', label: 'English', locale: 'en-GB' },
  { id: 'es', label: 'Español', locale: 'es-ES' },
];
export const LANGUAGE_STORAGE_KEY = 'tank-bowl-language-v1';

export function normalizeLanguage(language) {
  return LANGUAGES.some((entry) => entry.id === language) ? language : 'it';
}
export function languageLocale(language) {
  return LANGUAGES.find((entry) => entry.id === normalizeLanguage(language)).locale;
}
export function loadLanguage(storage = globalThis.localStorage) {
  try {
    const direct = storage?.getItem(LANGUAGE_STORAGE_KEY);
    if (direct) return normalizeLanguage(direct);
    const mirror = JSON.parse(storage?.getItem('tank-bowl-settings-v2') || 'null');
    return normalizeLanguage(mirror?.language);
  } catch {
    return 'it';
  }
}
export function saveLanguage(language, storage = globalThis.localStorage) {
  const normalized = normalizeLanguage(language);
  try { storage?.setItem(LANGUAGE_STORAGE_KEY, normalized); } catch { /* preferenza non salvata */ }
  return normalized;
}

// [italiano, inglese, spagnolo] — etichette e frasi intere.
const ENTRIES = [
  // Shell, navigazione, aree mobile
  ['Continua', 'Continue', 'Continuar'],
  ['Salta al contenuto', 'Skip to content', 'Saltar al contenido'],
  ['Manageriale testuale di football americano', 'Text-based American football manager', 'Mánager textual de fútbol americano'],
  ['Impostazioni e aspetto', 'Settings and appearance', 'Ajustes y aspecto'],
  ['Cerca giocatore, squadra o notizia', 'Search player, team or news', 'Buscar jugador, equipo o noticia'],
  ['Cerca giocatore, squadra, notizia…', 'Search player, team, news…', 'Buscar jugador, equipo, noticia…'],
  ['Chiudi ricerca', 'Close search', 'Cerrar búsqueda'],
  ['Risultati ricerca', 'Search results', 'Resultados de búsqueda'],
  ['Menu principale', 'Main menu', 'Menú principal'],
  ['Aree', 'Areas', 'Áreas'],
  ['Home', 'Home', 'Inicio'],
  ['Inbox', 'Inbox', 'Bandeja de entrada'],
  ['Rosa', 'Roster', 'Plantilla'],
  ['Tattiche', 'Tactics', 'Tácticas'],
  ['Allenamento', 'Training', 'Entrenamiento'],
  ['Mercato', 'Market', 'Mercado'],
  ['Finanze', 'Finances', 'Finanzas'],
  ['Stadio', 'Stadium', 'Estadio'],
  ['Lega', 'League', 'Liga'],
  ['Partita', 'Match', 'Partido'],
  ['Statistiche', 'Statistics', 'Estadísticas'],
  ['Albo d’oro', 'Hall of Fame', 'Palmarés'],
  ['Cronologia', 'History', 'Historial'],
  ['Impostazioni', 'Settings', 'Ajustes'],
  ['Oggi', 'Today', 'Hoy'],
  ['Squadra', 'Team', 'Equipo'],
  ['Club', 'Club', 'Club'],
  ['Panoramica', 'Overview', 'Resumen'],
  ['Messaggi', 'Messages', 'Mensajes'],
  ['Prossima partita e cose da fare', 'Next match and things to do', 'Próximo partido y tareas'],
  ['Novità, rapporti e scadenze', 'News, reports and deadlines', 'Novedades, informes y vencimientos'],
  ['Giocatori, ruoli e contratti', 'Players, roles and contracts', 'Jugadores, roles y contratos'],
  ['Formazione e piano gara', 'Lineup and game plan', 'Alineación y plan de partido'],
  ['Settimana e condizione', 'Week and condition', 'Semana y condición'],
  ['Cronaca e box score', 'Play-by-play and box score', 'Crónica y box score'],
  ['Draft, free agency e scambi', 'Draft, free agency and trades', 'Draft, agencia libre e intercambios'],
  ['Cap, contratti e cassa', 'Cap, contracts and cash', 'Cap, contratos y caja'],
  ['Tribune, servizi e sponsor', 'Stands, services and sponsors', 'Gradas, servicios y patrocinadores'],
  ['Classifica', 'Standings', 'Clasificación'],
  ['Division, Conference e calendario', 'Divisions, conferences and schedule', 'Divisiones, conferencias y calendario'],
  ['Leader e numeri della lega', 'League leaders and numbers', 'Líderes y números de la liga'],
  ['Storia', 'History', 'Historia'],
  ['Titoli, finali e leader storici', 'Titles, finals and all-time leaders', 'Títulos, finales y líderes históricos'],
  ['Gli eventi della tua carriera', 'Your career events', 'Los eventos de tu carrera'],
  ['Divise e identità', 'Kits and identity', 'Uniformes e identidad'],
  ['Maglie, casco e monogramma', 'Jerseys, helmet and monogram', 'Camisetas, casco y monograma'],
  ['Continua non disponibile durante la cronaca', 'Continue is unavailable during play-by-play', 'Continuar no está disponible durante la crónica'],
  // Azioni e parole comuni
  ['Chiudi', 'Close', 'Cerrar'],
  ['Annulla', 'Cancel', 'Cancelar'],
  ['Conferma', 'Confirm', 'Confirmar'],
  ['Salva', 'Save', 'Guardar'],
  ['Elimina', 'Delete', 'Eliminar'],
  ['Modifica', 'Edit', 'Editar'],
  ['Dettagli', 'Details', 'Detalles'],
  ['Dettaglio', 'Detail', 'Detalle'],
  ['Cerca', 'Search', 'Buscar'],
  ['Azzera', 'Reset', 'Restablecer'],
  ['Azzera filtri', 'Clear filters', 'Borrar filtros'],
  ['Mostra', 'Show', 'Mostrar'],
  ['Mostra altri', 'Show more', 'Mostrar más'],
  ['Automatico', 'Automatic', 'Automático'],
  ['Nessuno', 'None', 'Ninguno'],
  ['Nessuna', 'None', 'Ninguna'],
  ['Tutti', 'All', 'Todos'],
  ['Tutte', 'All', 'Todas'],
  ['Nome', 'Name', 'Nombre'],
  ['Ruolo', 'Role', 'Rol'],
  ['Età', 'Age', 'Edad'],
  ['Overall', 'Overall', 'Overall'],
  ['Potenziale', 'Potential', 'Potencial'],
  ['Salario', 'Salary', 'Salario'],
  ['Condizione', 'Condition', 'Condición'],
  ['Forma', 'Form', 'Forma'],
  ['Morale', 'Morale', 'Moral'],
  ['Stato', 'Status', 'Estado'],
  ['Stagione', 'Season', 'Temporada'],
  ['Settimana', 'Week', 'Semana'],
  ['Giocatore', 'Player', 'Jugador'],
  ['Giocatori', 'Players', 'Jugadores'],
  ['Squadre', 'Teams', 'Equipos'],
  ['Anteprima', 'Preview', 'Vista previa'],
  ['Gestione', 'Management', 'Gestión'],
  ['Sponsor', 'Sponsor', 'Patrocinador'],
  ['Box score', 'Box score', 'Box score'],
  ['Apri box score', 'Open box score', 'Abrir box score'],
  ['Ordina per', 'Sort by', 'Ordenar por'],
  ['← Torna alla Lega', '← Back to League', '← Volver a la Liga'],
  ['Personalità', 'Personality', 'Personalidad'],
  ['Aspetto', 'Appearance', 'Aspecto'],
  ['Prezzi', 'Prices', 'Precios'],
  ['Staff', 'Staff', 'Staff'],
  ['V-P-N', 'W-L-T', 'V-D-E'],
  ['Calendario', 'Schedule', 'Calendario'],
  ['Playoff', 'Playoffs', 'Playoffs'],
  ['Finale', 'Final', 'Final'],
  ['Campione', 'Champion', 'Campeón'],
  ['🏆 Campione', '🏆 Champion', '🏆 Campeón'],
  ['Titoli', 'Titles', 'Títulos'],
  ['Migliori', 'Best', 'Mejores'],
  ['Risultati', 'Results', 'Resultados'],
  ['Notizie', 'News', 'Noticias'],
  ['Classifiche', 'Standings', 'Clasificaciones'],
  ['Cassa', 'Cash', 'Caja'],
  ['Bilancio', 'Balance', 'Balance'],
  ['Contratti', 'Contracts', 'Contratos'],
  ['Editor', 'Editor', 'Editor'],
  ['Servizi', 'Services', 'Servicios'],
  ['Effetti', 'Effects', 'Efectos'],
  ['Settori', 'Sections', 'Sectores'],
  ['Personalizza', 'Customise', 'Personalizar'],
  ['Divise', 'Kits', 'Uniformes'],
  ['App', 'App', 'App'],
  ['Riepilogo', 'Summary', 'Resumen'],
  ['Sintesi', 'Summary', 'Síntesis'],
  ['Attacco', 'Offence', 'Ataque'],
  ['Difesa', 'Defence', 'Defensa'],
  ['Ritmo', 'Tempo', 'Ritmo'],
  ['Formazione', 'Lineup', 'Alineación'],
  ['Piano gara', 'Game plan', 'Plan de partido'],
  ['Playbook', 'Playbook', 'Playbook'],
  ['Avversaria', 'Opponent', 'Rival'],
  ['Preparazione', 'Preparation', 'Preparación'],
  ['Carriera', 'Career', 'Carrera'],
  ['Free agent', 'Free agent', 'Agente libre'],
  ['Draft', 'Draft', 'Draft'],
  ['Free agency', 'Free agency', 'Agencia libre'],
  ['Scambi', 'Trades', 'Intercambios'],
  ['Offerte', 'Offers', 'Ofertas'],
  ['Scelte', 'Picks', 'Elecciones'],
  ['Firma', 'Sign', 'Firmar'],
  ['Rifiuta', 'Reject', 'Rechazar'],
  ['Accetta', 'Accept', 'Aceptar'],
  ['Proponi', 'Propose', 'Proponer'],
  ['Proponi scambio', 'Propose trade', 'Proponer intercambio'],
  ['Taglia', 'Cut', 'Cortar'],
  ['Scegli', 'Pick', 'Elegir'],
  ['Promuovi', 'Promote', 'Ascender'],
  ['Rinnova', 'Renew', 'Renovar'],
  ['Ristruttura', 'Restructure', 'Reestructurar'],
  ['Practice', 'Practice', 'Practice'],
  ['Avversarie', 'Opponents', 'Rivales'],
  ['Rosa e practice', 'Roster and practice', 'Plantilla y practice'],
  ['Practice avversarie', 'Opponent practice squads', 'Practice de los rivales'],
  ['Offri indennizzo', 'Offer compensation', 'Ofrecer compensación'],
  ['Accetta indennizzo', 'Accept compensation', 'Aceptar compensación'],
  ['Firma in practice', 'Sign to practice squad', 'Firmar para practice'],
  ['Ceduta', 'Traded away', 'Cedida'],
  ['Niente', 'Nothing', 'Nada'],
  ['Da decidere', 'To be decided', 'Por decidir'],
  ['vincente', 'winner', 'ganador'],
  ['Tabellone playoff', 'Playoff bracket', 'Cuadro de playoffs'],
  ['Tank Bowl · Finale', 'Tank Bowl · Final', 'Tank Bowl · Final'],
  ['🏆 Campioni!', '🏆 Champions!', '🏆 ¡Campeones!'],
  ['Vincono il Tank Bowl e alzano il trofeo.', 'They win the Tank Bowl and lift the trophy.', 'Ganan el Tank Bowl y levantan el trofeo.'],
  ['Confronto squadre', 'Team comparison', 'Comparación de equipos'],
  ['Confronto giocatori', 'Player comparison', 'Comparación de jugadores'],
  ['⇄ Scambia lati', '⇄ Swap sides', '⇄ Cambiar lados'],
  ['Scheda giocatore', 'Player card', 'Ficha del jugador'],
  ['Gestione rosa', 'Roster management', 'Gestión de plantilla'],
  ['Rosa squadra', 'Team roster', 'Plantilla del equipo'],
  ['Cambia formazione', 'Change lineup', 'Cambiar alineación'],
  ['Filtro per ruolo', 'Filter by role', 'Filtrar por rol'],
  ['Cerca giocatore', 'Search player', 'Buscar jugador'],
  ['Practice squad vuota.', 'Practice squad is empty.', 'Practice squad vacía.'],
  ['Giocatore non trovato', 'Player not found', 'Jugador no encontrado'],
  ['Squadra non trovata', 'Team not found', 'Equipo no encontrado'],
  ['Nessun messaggio.', 'No messages.', 'Sin mensajes.'],
  ['Seleziona un messaggio', 'Select a message', 'Selecciona un mensaje'],
  ['← Messaggi', '← Messages', '← Mensajes'],
  ['Già letti', 'Already read', 'Ya leídos'],
  ['Segnati come letti', 'Marked as read', 'Marcados como leídos'],
  ['Calendario stagione regolare', 'Regular season schedule', 'Calendario de temporada regular'],
  ['Nessuna tua partita in programma: avanza giorno per giorno.', 'No match of yours scheduled: advance day by day.', 'No tienes partido programado: avanza día a día.'],
  ['Ancora niente da mostrare qui: gioca la prima partita.', 'Nothing to show here yet: play the first match.', 'Aún nada que mostrar aquí: juega el primer partido.'],
  ['Stagione in corso', 'Season in progress', 'Temporada en curso'],
  ['Record carriera', 'Career record', 'Récord de carrera'],
  ['Cronologia carriera', 'Career history', 'Historial de carrera'],
  ['Eventi della carriera', 'Career events', 'Eventos de la carrera'],
  ['Mostra altri eventi', 'Show more events', 'Mostrar más eventos'],
  ['Nessun evento in questa categoria, per ora: la cronologia si riempie giocando.', 'No events in this category yet: history fills up as you play.', 'Sin eventos en esta categoría por ahora: el historial se llena jugando.'],
  ['Titoli Tank Bowl per squadra', 'Tank Bowl titles by team', 'Títulos Tank Bowl por equipo'],
  ['Box score finale', 'Final box score', 'Box score final'],
  ['Nessuna statistica registrata.', 'No statistics recorded.', 'Sin estadísticas registradas.'],
  ['Scegli titolare', 'Choose starter', 'Elegir titular'],
  ['Formazioni salvate', 'Saved lineups', 'Alineaciones guardadas'],
  ['Salva attuale', 'Save current', 'Guardar actual'],
  ['Matchup uomo a uomo', 'Man-to-man matchup', 'Matchup hombre a hombre'],
  ['Squadra da scoutare', 'Team to scout', 'Equipo a analizar'],
  ['Vedi rosa avversaria', 'View opponent roster', 'Ver plantilla rival'],
  ['Formazione automatica', 'Automatic lineup', 'Alineación automática'],
  ['Turnover automatico', 'Automatic rotation', 'Rotación automática'],
  ['Vai alla partita', 'Go to match', 'Ir al partido'],
  ['Nessun piano attivo: avanza di un giorno e lo staff lo prepara.', 'No active plan: advance a day and the staff will prepare it.', 'Sin plan activo: avanza un día y el staff lo preparará.'],
  ['Approva piano', 'Approve plan', 'Aprobar plan'],
  ['Sedute per giorno e reparto', 'Sessions by day and unit', 'Sesiones por día y unidad'],
  ['Vedi candidati', 'View candidates', 'Ver candidatos'],
  ['Nessun candidato disponibile nel pool per questo ruolo.', 'No candidate available in the pool for this role.', 'Sin candidatos disponibles en el pool para este rol.'],
  ['Rinnova 2 anni a mercato', 'Renew 2 years at market price', 'Renovar 2 años a precio de mercado'],
  ['Proponi rinnovo', 'Propose renewal', 'Proponer renovación'],
  ['Durata (stagioni oltre questa):', 'Length (seasons beyond this one):', 'Duración (temporadas además de esta):'],
  ['Stipendio rispetto alla richiesta:', 'Salary vs asking price:', 'Salario respecto a lo pedido:'],
  ['Carico la vista 3D…', 'Loading 3D view…', 'Cargando vista 3D…'],
  ['Trascina · pizzica o rotella per zoom', 'Drag · pinch or scroll to zoom', 'Arrastra · pellizca o usa la rueda para zoom'],
  ['Vista iniziale', 'Initial view', 'Vista inicial'],
  ['Ripristina aspetto', 'Reset appearance', 'Restablecer aspecto'],
  ['Bacheca', 'Trophy board', 'Vitrina'],
  ['Settore', 'Section', 'Sector'],
  ['Tipo di tribuna', 'Stand type', 'Tipo de grada'],
  ['Servizi in questo settore', 'Services in this section', 'Servicios en este sector'],
  ['Applica alla bozza', 'Apply to draft', 'Aplicar al borrador'],
  ['Annulla modifiche', 'Discard changes', 'Descartar cambios'],
  ['Nome personale', 'Custom name', 'Nombre personalizado'],
  ['Salva nome', 'Save name', 'Guardar nombre'],
  ['Applica sponsor', 'Apply sponsor', 'Aplicar patrocinador'],
  ['Nessuno sponsor naming attivo.', 'No active naming sponsor.', 'Sin patrocinador naming activo.'],
  ['Penale di uscita', 'Exit penalty', 'Penalización de salida'],
  ['Come funziona lo sponsor dello stadio', 'How the stadium sponsor works', 'Cómo funciona el patrocinador del estadio'],
  ['Contratti giocatori', 'Player contracts', 'Contratos de jugadores'],
  ['Prezzi e sponsor', 'Prices and sponsors', 'Precios y patrocinadores'],
  ['Movimenti recenti', 'Recent transactions', 'Movimientos recientes'],
  ['Maglia più venduta', 'Best-selling jersey', 'Camiseta más vendida'],
  ['Lancio divisa alternativa', 'Alternate kit launch', 'Lanzamiento del uniforme alternativo'],
  ['Cassa insufficiente per il lancio.', 'Not enough cash for the launch.', 'Caja insuficiente para el lanzamiento.'],
  ['Nessuno sponsor attivo: contratto scaduto, firma ora.', 'No active sponsor: contract expired, sign now.', 'Sin patrocinador activo: contrato vencido, firma ahora.'],
  ['Bisogni rosa:', 'Roster needs:', 'Necesidades de plantilla:'],
  ['Età max', 'Max age', 'Edad máx.'],
  ['Rookie', 'Rookie', 'Rookie'],
  ['Situazione', 'Situation', 'Situación'],
  ['Simula fino alla tua scelta', 'Simulate to your pick', 'Simular hasta tu elección'],
  ['Firma consigliati', 'Sign recommended', 'Firmar recomendados'],
  ['Chiudi free agency', 'Close free agency', 'Cerrar agencia libre'],
  ['Tagli automatici a 53', 'Automatic cuts to 53', 'Cortes automáticos a 53'],
  ['Inizia stagione regolare', 'Start regular season', 'Iniciar temporada regular'],
  ['Draft precedente', 'Previous draft', 'Draft anterior'],
  ['Dettaglio scelte', 'Pick details', 'Detalle de elecciones'],
  ['★ In lista', '★ Shortlisted', '★ En lista'],
  ['Taglia e scegli', 'Cut and pick', 'Cortar y elegir'],
  ['Vai a Rosa e practice', 'Go to Roster and practice', 'Ir a Plantilla y practice'],
  ['Squadra con cui scambiare', 'Team to trade with', 'Equipo con el que intercambiar'],
  ['Pareggia con una scelta', 'Balance with a pick', 'Equilibrar con una elección'],
  ['Niente ancora: scegli un giocatore o una scelta.', 'Nothing yet: choose a player or a pick.', 'Nada aún: elige un jugador o una elección.'],
  ['Nessun giocatore', 'No players', 'Sin jugadores'],
  ['Nessun giocatore con questi filtri.', 'No players with these filters.', 'Sin jugadores con estos filtros.'],
  ['Nessuna scelta disponibile.', 'No picks available.', 'Sin elecciones disponibles.'],
  ['Cerca prima per ruolo · tutta la lega', 'Search by role first · whole league', 'Buscar primero por rol · toda la liga'],
  ['Bisogno rosa', 'Roster need', 'Necesidad de plantilla'],
  ['Nessuna offerta in arrivo questa settimana: proponi tu uno scambio.', 'No incoming offers this week: propose a trade yourself.', 'Sin ofertas entrantes esta semana: propón tú un intercambio.'],
  ['Nessuna scelta: le hai cedute tutte.', 'No picks: you traded them all away.', 'Sin elecciones: las cediste todas.'],
  ['Nessuna scelta futura', 'No future picks', 'Sin elecciones futuras'],
  ['Registro scelte lega', 'League pick register', 'Registro de elecciones de la liga'],
  ['protetta top-3', 'top-3 protected', 'protegida top-3'],
  ['Protezione top-3 sulla 1ª scelta', 'Top-3 protection on the 1st-round pick', 'Protección top-3 en la elección de 1ª ronda'],
  ['non più in lega', 'no longer in the league', 'ya no está en la liga'],
  ['Nessun free agent con questi filtri. Azzera i filtri per rivederli tutti.', 'No free agents with these filters. Clear filters to see them all.', 'Sin agentes libres con estos filtros. Borra los filtros para verlos todos.'],
  ['Nessun prospetto con questi filtri. Azzera i filtri per rivederli tutti.', 'No prospects with these filters. Clear filters to see them all.', 'Sin prospectos con estos filtros. Borra los filtros para verlos todos.'],
  ['Nessun giocatore con questo filtro nelle practice avversarie.', 'No players with this filter in opponent practice squads.', 'Sin jugadores con este filtro en las practice rivales.'],
  ['Vuota: firma un free agent qui sotto o manda qui un giocatore tagliato.', 'Empty: sign a free agent below or send a cut player here.', 'Vacía: firma un agente libre abajo o envía aquí un jugador cortado.'],
  ['Le firme in practice squad si fanno in preseason e durante la stagione.', 'Practice squad signings happen in preseason and during the season.', 'Las firmas para practice se hacen en pretemporada y durante la temporada.'],
  ['🤕 Infortuni in partita', '🤕 Match injuries', '🤕 Lesiones en el partido'],
  ['Risultato non trovato o partita non ancora giocata.', 'Result not found or match not played yet.', 'Resultado no encontrado o partido aún no jugado.'],
  ['Dettaglio dei punti fatti in ogni quarto', 'Points scored in each quarter', 'Detalle de puntos en cada cuarto'],
  ['Scheda riassuntiva della partita', 'Match summary card', 'Ficha resumen del partido'],
  ['Uno dei due giocatori non è più disponibile.', 'One of the two players is no longer available.', 'Uno de los dos jugadores ya no está disponible.'],
  // Impostazioni
  ['Sezioni impostazioni', 'Settings sections', 'Secciones de ajustes'],
  ['Tema e palette si applicano subito e restano salvati.', 'Theme and palette apply immediately and stay saved.', 'Tema y paleta se aplican al instante y quedan guardados.'],
  ['Tema', 'Theme', 'Tema'],
  ['🌙 Scuro', '🌙 Dark', '🌙 Oscuro'],
  ['☀️ Chiaro', '☀️ Light', '☀️ Claro'],
  ['Palette colori', 'Colour palette', 'Paleta de colores'],
  ['Lingua', 'Language', 'Idioma'],
  ['La lingua si applica subito e resta salvata su questo dispositivo.', 'Language applies immediately and stays saved on this device.', 'El idioma se aplica al instante y queda guardado en este dispositivo.'],
  ['Salvataggio', 'Save', 'Guardado'],
  ['Salvataggio automatico su questo dispositivo. Esporta il file per backup o cambio computer.', 'Automatic save on this device. Export the file for backup or switching computers.', 'Guardado automático en este dispositivo. Exporta el archivo como copia o para cambiar de ordenador.'],
  ['Esporta salvataggio', 'Export save', 'Exportar partida'],
  ['Importa salvataggio', 'Import save', 'Importar partida'],
  ['File non valido: salvataggio non importato.', 'Invalid file: save not imported.', 'Archivo no válido: partida no importada.'],
  ['Nuova carriera (cancella salvataggio)', 'New career (deletes save)', 'Nueva carrera (borra la partida)'],
  ['App e offline', 'App and offline', 'App y sin conexión'],
  ['Scarica e installa', 'Download and install', 'Descargar e instalar'],
  ['Pagina iniziale', 'Home page', 'Página inicial'],
  ['Nome squadra', 'Team name', 'Nombre del equipo'],
  ['Colore principale', 'Primary colour', 'Color principal'],
  ['Colore secondario', 'Secondary colour', 'Color secundario'],
  ['Logo', 'Logo', 'Logo'],
  ['Scegli logo', 'Choose logo', 'Elegir logo'],
  ['Scegli il logo', 'Choose the logo', 'Elige el logo'],
  ['Cerca per nome', 'Search by name', 'Buscar por nombre'],
  ['Es. leone, onda, corona', 'E.g. lion, wave, crown', 'Ej. león, ola, corona'],
  ['Categoria loghi', 'Logo category', 'Categoría de logos'],
  ['Loghi disponibili', 'Available logos', 'Logos disponibles'],
  ['Salva impostazioni', 'Save settings', 'Guardar ajustes'],
  ['Impostazioni salvate.', 'Settings saved.', 'Ajustes guardados.'],
  ['Nessun logo con questo nome. Prova un’altra parola.', 'No logo with this name. Try another word.', 'Sin logos con este nombre. Prueba otra palabra.'],
  ['Dettagli divisa', 'Kit details', 'Detalles del uniforme'],
  ['Monogramma sul casco', 'Monogram on helmet', 'Monograma en el casco'],
  ['Inverti colori alternativa', 'Swap alternate colours', 'Invertir colores del alternativo'],
  ['Monogramma e nome', 'Monogram and name', 'Monograma y nombre'],
  ['Mascotte', 'Mascot', 'Mascota'],
  ['Nome mascotte', 'Mascot name', 'Nombre de la mascota'],
  ['Numero maglia (0-99)', 'Jersey number (0-99)', 'Número de camiseta (0-99)'],
  ['Capitano e numeri ritirati', 'Captain and retired numbers', 'Capitán y números retirados'],
  ['Ritira numero', 'Retire number', 'Retirar número'],
  ['Numeri ritirati', 'Retired numbers', 'Números retirados'],
  ['Nessun numero ritirato finora.', 'No retired numbers yet.', 'Sin números retirados todavía.'],
  ['Personalizzazione gratis: cambia solo l’aspetto della squadra, nessun bonus in partita o al morale. Ogni modifica si salva subito.', 'Free customisation: it only changes how the team looks, no match or morale bonus. Every change saves immediately.', 'Personalización gratis: solo cambia el aspecto del equipo, sin bonus en partido ni moral. Cada cambio se guarda al instante.'],
  // Landing
  ['Tank Bowl — Manageriale di football americano', 'Tank Bowl — American football manager', 'Tank Bowl — Mánager de fútbol americano'],
  ['Gioca o scarica', 'Play or download', 'Jugar o descargar'],
  ['Immagini', 'Images', 'Imágenes'],
  ['Come funziona', 'How it works', 'Cómo funciona'],
  ['Salvataggi', 'Saves', 'Partidas guardadas'],
  ['Sezioni della pagina', 'Page sections', 'Secciones de la página'],
  ['Il manageriale testuale di football americano', 'The text-based American football manager', 'El mánager textual de fútbol americano'],
  ['Costruisci la tua squadra in una lega a 32 squadre, preparala settimana dopo settimana e portala fino alla finale. Rosa da 53 giocatori, draft, scambi, tattiche, allenamenti, finanze e stadio: le decisioni sono tue, la partita si vive in cronaca, azione dopo azione.',
   'Build your team in a 32-team league, prepare it week after week and take it to the final. A 53-man roster, draft, trades, tactics, training, finances and stadium: the decisions are yours, the match unfolds in play-by-play, snap after snap.',
   'Construye tu equipo en una liga de 32 equipos, prepáralo semana a semana y llévalo hasta la final. Plantilla de 53 jugadores, draft, intercambios, tácticas, entrenamientos, finanzas y estadio: las decisiones son tuyas, el partido se vive en crónica, jugada a jugada.'],
  ['🏈 Lega a 32 squadre', '🏈 32-team league', '🏈 Liga de 32 equipos'],
  ['💻📱 Desktop e mobile', '💻📱 Desktop and mobile', '💻📱 Ordenador y móvil'],
  ['🆓 Gratis, senza account', '🆓 Free, no account', '🆓 Gratis, sin cuenta'],
  ['💾 Salvataggi sul tuo dispositivo', '💾 Saves on your device', '💾 Partidas en tu dispositivo'],
  ['⬇️ Scaricabile: giochi anche offline', '⬇️ Downloadable: play offline too', '⬇️ Descargable: juega también sin conexión'],
  ['Gioca online o scarica l’app', 'Play online or download the app', 'Juega online o descarga la app'],
  ['▶️ Entra nel gioco', '▶️ Enter the game', '▶️ Entra en el juego'],
  ['Gioca online', 'Play online', 'Jugar online'],
  ['Continua la carriera', 'Continue career', 'Continuar la carrera'],
  ['Recupera un salvataggio', 'Restore a save', 'Recuperar una partida'],
  ['⬇️ Scarica e installa', '⬇️ Download and install', '⬇️ Descargar e instalar'],
  ['Uno sguardo al gioco', 'A look at the game', 'Un vistazo al juego'],
  ['La settimana', 'The week', 'La semana'],
  ['La lega', 'The league', 'La liga'],
  ['Lo stadio 3D', 'The 3D stadium', 'El estadio 3D'],
  ['Per iniziare', 'Getting started', 'Para empezar'],
  ['Salvataggi e privacy', 'Saves and privacy', 'Partidas y privacidad'],
  ['💾 Tutto sul tuo dispositivo', '💾 Everything on your device', '💾 Todo en tu dispositivo'],
  ['🔁 Backup e cambio computer', '🔁 Backup and switching computers', '🔁 Copia y cambio de ordenador'],
  ['⬆️ Aggiornamenti', '⬆️ Updates', '⬆️ Actualizaciones'],
  ['Tank Bowl — manageriale testuale di football americano. Squadre e giocatori sono di fantasia.',
   'Tank Bowl — text-based American football manager. Teams and players are fictional.',
   'Tank Bowl — mánager textual de fútbol americano. Equipos y jugadores son ficticios.'],
  ['Crea la tua squadra', 'Create your team', 'Crea tu equipo'],
  ['Prima di giocare scegli nome, logo e colori. La posizione nella lega sarà casuale e resterà fissa per tutta la carriera; il salary cap è obbligatorio.',
   'Before playing, choose name, logo and colours. Your league position is random and stays fixed for the whole career; the salary cap is mandatory.',
   'Antes de jugar elige nombre, logo y colores. Tu posición en la liga será aleatoria y quedará fija toda la carrera; el salary cap es obligatorio.'],
  ['Scegli nome, logo e colori', 'Choose name, logo and colours', 'Elige nombre, logo y colores'],
  ['Offseason', 'Offseason', 'Offseason'],
  ['Sezioni home', 'Home sections', 'Secciones de inicio'],
  ['Classifica non disponibile.', 'Standings unavailable.', 'Clasificación no disponible.'],
  ['Offseason · Free agency unica', 'Offseason · Single free agency', 'Offseason · Agencia libre única'],
  ['Preseason · Tagli 60 → 53', 'Preseason · Cuts 60 → 53', 'Pretemporada · Cortes 60 → 53'],
  ['Stagione conclusa: offseason pronta', 'Season over: offseason ready', 'Temporada terminada: offseason lista'],
  ['🏆 Hai vinto il Tank Bowl!', '🏆 You won the Tank Bowl!', '🏆 ¡Ganaste el Tank Bowl!'],
  ['Domenica di partite', 'Game Sunday', 'Domingo de partidos'],
  ['Programma domenicale: classifica aggiornata in serata.', 'Sunday slate: standings updated in the evening.', 'Programa dominical: clasificación actualizada por la noche.'],
  ['Chiusura e ripartenza', 'Wrap-up and restart', 'Cierre y reinicio'],
  ['Rapporti, finanze, offerte di scambio e candidati staff nuovi.', 'Reports, finances, trade offers and new staff candidates.', 'Informes, finanzas, ofertas de intercambio y nuevos candidatos de staff.'],
  ['Scouting avversaria e seduta principale.', 'Opponent scouting and main session.', 'Análisis del rival y sesión principal.'],
  ['Seduta programmata e rapporto medico.', 'Scheduled session and medical report.', 'Sesión programada e informe médico.'],
  ['Mercato e strutture', 'Market and facilities', 'Mercado e instalaciones'],
  ['Scadenze offerte, practice squad, rinnovi e cantiere stadio.', 'Offer deadlines, practice squad, renewals and stadium works.', 'Vencimientos de ofertas, practice squad, renovaciones y obras del estadio.'],
  ['Rifinitura', 'Final touches', 'Ajustes finales'],
  ['Disponibilità finale, walkthrough e ultime scelte.', 'Final availability, walkthrough and last choices.', 'Disponibilidad final, walkthrough y últimas decisiones.'],
  ['Posticipo in prima TV', 'Prime-time Monday game', 'Partido del lunes en prime time'],
  ['Lunedì sera chiude la giornata; revisione piano per chi ha giocato domenica.', 'Monday night closes the week; plan review for Sunday teams.', 'El lunes por la noche cierra la jornada; revisión del plan para quien jugó el domingo.'],
  ['Giornata di draft: scegli o simula fino alla tua scelta.', 'Draft day: pick or simulate to your pick.', 'Día de draft: elige o simula hasta tu elección.'],
  ['Finestra unica aperta: firma chi ti serve fino a 60.', 'Single window open: sign who you need up to 60.', 'Ventana única abierta: firma a quien necesites hasta 60.'],
  ['Tagli 60 → 53 e practice squad prima della stagione.', 'Cuts 60 → 53 and practice squad before the season.', 'Cortes 60 → 53 y practice squad antes de la temporada.'],
  ['Tagli preseason', 'Preseason cuts', 'Cortes de pretemporada'],
  // Giorni e mesi (date in testata e calendario)
  ['Domenica', 'Sunday', 'Domingo'], ['Lunedì', 'Monday', 'Lunes'],
  ['Martedì', 'Tuesday', 'Martes'], ['Mercoledì', 'Wednesday', 'Miércoles'],
  ['Giovedì', 'Thursday', 'Jueves'], ['Venerdì', 'Friday', 'Viernes'],
  ['Sabato', 'Saturday', 'Sábado'],
  ['gennaio', 'January', 'enero'], ['febbraio', 'February', 'febrero'],
  ['marzo', 'March', 'marzo'], ['aprile', 'April', 'abril'],
  ['maggio', 'May', 'mayo'], ['giugno', 'June', 'junio'],
  ['luglio', 'July', 'julio'], ['agosto', 'August', 'agosto'],
  ['settembre', 'September', 'septiembre'], ['ottobre', 'October', 'octubre'],
  ['novembre', 'November', 'noviembre'], ['dicembre', 'December', 'diciembre'],
];

const DICTIONARIES = { en: new Map(), es: new Map() };
for (const [it, en, es] of ENTRIES) {
  DICTIONARIES.en.set(it, en);
  DICTIONARIES.es.set(it, es);
}

const normalizeText = (text) => String(text).replace(/\s+/g, ' ').trim();

// Pattern con numeri: [regex, en, es] con $1.. come in replace.
const PATTERNS = [
  [/^Settimana (\d+)$/, 'Week $1', 'Semana $1'],
  [/^Stagione (\d+)$/, 'Season $1', 'Temporada $1'],
  [/^(\d+) nuovi$/, '$1 new', '$1 nuevos'],
  [/^(\d+) nuovi messaggi da leggere$/, '$1 new messages to read', '$1 mensajes nuevos por leer'],
  [/^Oggi, (\d+) nuovi messaggi da leggere$/, 'Today, $1 new messages to read', 'Hoy, $1 mensajes nuevos por leer'],
  [/^(\d+) nuovi · Leggili tutti scorrendo$/, '$1 new · Read them all by scrolling', '$1 nuevos · Léelos todos deslizando'],
  [/^Messaggi · (\d+) nuovi$/, 'Messages · $1 new', 'Mensajes · $1 nuevos'],
  [/^(\d+) loghi$/, '$1 logos', '$1 logos'],
  [/^1 logo$/, '1 logo', '1 logo'],
  [/^Valore (.+)$/, 'Value $1', 'Valor $1'],
  [/^Durata contratto (.+)$/, 'Contract length $1', 'Duración del contrato $1'],
  [/^Stagione (\d+) · Settimana (\d+) di (\d+) · record (.+)$/, 'Season $1 · Week $2 of $3 · record $4', 'Temporada $1 · Semana $2 de $3 · récord $4'],
  [/^Prossima partita: (.+)$/, 'Next match: $1', 'Próximo partido: $1'],
  [/^Bye in settimana (\d+)\.$/, 'Bye in week $1.', 'Bye en la semana $1.'],
  [/^Agenda: (.+)$/, 'Agenda: $1', 'Agenda: $1'],
  [/^seed provvisorio n\. (\d+): (.+)$/, 'provisional seed no. $1: $2', 'seed provisional n.º $1: $2'],
  [/^Continua: (.+)$/, 'Continue: $1', 'Continuar: $1'],
  [/^Bye Wild Card: (.+)$/, 'Wild Card bye: $1', 'Bye Wild Card: $1'],
];

export function translateText(text, language) {
  const lang = normalizeLanguage(language);
  if (lang === 'it' || text == null) return text;
  const raw = String(text);
  const key = normalizeText(raw);
  if (!key) return raw;
  const dict = DICTIONARIES[lang];
  if (dict.has(key)) {
    // Conserva spazi iniziali/finali del nodo originale.
    const lead = raw.match(/^\s*/)[0];
    const trail = raw.match(/\s*$/)[0];
    return `${lead}${dict.get(key)}${trail}`;
  }
  for (const [regex, en, es] of PATTERNS) {
    if (regex.test(key)) return key.replace(regex, lang === 'en' ? en : es);
  }
  // Date e frasi con giorni/mesi: sostituzione parola per parola,
  // solo per giorni e mesi (mai nomi di squadre o giocatori).
  let out = key;
  for (const [it, en, es] of ENTRIES) {
    if (!/^(Settimana|Stagione|Domenica|Lunedì|Martedì|Mercoledì|Giovedì|Venerdì|Sabato|gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre)$/.test(it)) continue;
    out = out.replace(new RegExp(`\\b${it}\\b`, 'g'), lang === 'en' ? en : es);
  }
  return out === key ? raw : out;
}

export function dictionarySize(language) {
  return DICTIONARIES[normalizeLanguage(language)]?.size ?? 0;
}

// Originali dei nodi tradotti, per tornare all'italiano senza
// ricaricare la pagina.
const originalText = new WeakMap();
const originalAttrs = new WeakMap();
const TRANSLATABLE_ATTRS = ['placeholder', 'title', 'aria-label', 'alt'];

export function translateDocument(root, language) {
  const lang = normalizeLanguage(language);
  const doc = root?.ownerDocument ?? globalThis.document;
  if (!doc) return 0;
  const scope = root && root.nodeType ? root : doc;
  let changed = 0;
  const walker = doc.createTreeWalker(scope, 4 /* NodeFilter.SHOW_TEXT */);
  const textNodes = [];
  while (walker.nextNode()) textNodes.push(walker.currentNode);
  for (const node of textNodes) {
    const parentTag = node.parentElement?.tagName;
    if (parentTag === 'SCRIPT' || parentTag === 'STYLE') continue;
    if (!originalText.has(node)) originalText.set(node, node.nodeValue);
    const original = originalText.get(node);
    const next = lang === 'it' ? original : translateText(original, lang);
    if (node.nodeValue !== next) { node.nodeValue = next; changed += 1; }
  }
  const elements = scope.querySelectorAll ? scope.querySelectorAll('*') : [];
  for (const element of elements) {
    for (const attr of TRANSLATABLE_ATTRS) {
      if (!element.hasAttribute?.(attr)) continue;
      let saved = originalAttrs.get(element);
      if (!saved) { saved = {}; originalAttrs.set(element, saved); }
      if (!(attr in saved)) saved[attr] = element.getAttribute(attr);
      const next = lang === 'it' ? saved[attr] : translateText(saved[attr], lang);
      if (element.getAttribute(attr) !== next) { element.setAttribute(attr, next); changed += 1; }
    }
  }
  if (doc.documentElement) doc.documentElement.lang = lang;
  return changed;
}

let observer = null;
// Traduce anche ciò che appare dopo (modali, cronaca, toast):
// l'observer si stacca durante la traduzione per non innescarsi da solo.
export function startLanguageObserver(language, root = globalThis.document?.body) {
  stopLanguageObserver();
  const lang = normalizeLanguage(language);
  if (!root || typeof MutationObserver === 'undefined') return null;
  translateDocument(root.ownerDocument ?? root, lang);
  if (lang === 'it') return null;
  observer = new MutationObserver((mutations) => {
    observer.disconnect();
    try {
      for (const mutation of mutations) {
        for (const node of mutation.addedNodes) {
          if (node.nodeType === 1 || node.nodeType === 3) {
            translateDocument(node.nodeType === 3 ? node.parentElement ?? root : node, lang);
          }
        }
        if (mutation.type === 'characterData' && mutation.target.parentElement) {
          // Testo cambiato dal gioco: il nuovo valore è il nuovo originale.
          originalText.set(mutation.target, mutation.target.nodeValue);
          translateDocument(mutation.target.parentElement, lang);
        }
      }
    } finally {
      observer.observe(root, { childList: true, subtree: true, characterData: true });
    }
  });
  observer.observe(root, { childList: true, subtree: true, characterData: true });
  return observer;
}
export function stopLanguageObserver() {
  observer?.disconnect();
  observer = null;
}
