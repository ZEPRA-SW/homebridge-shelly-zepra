'use strict';
(() => {
  const labels = {
    title: ['Verbindungen', 'Connections', 'Connexions', 'Conexiones'],
    transport: ['Verbindungsweg', 'Connection method', 'Mode de connexion', 'Método de conexión'],
    configuredTransport: ['Eingestellter Verbindungsweg', 'Configured connection method', 'Mode de connexion configuré', 'Método de conexión configurado'],
    probe: ['Gerät prüfen', 'Check device', 'Vérifier l’appareil', 'Comprobar dispositivo'],
    verified: ['Gerät geprüft', 'Device checked', 'Appareil vérifié', 'Dispositivo comprobado'],
    unavailable: ['Nicht verfügbar', 'Unavailable', 'Indisponible', 'No disponible'],
    needProof: ['Gerät prüfen, um verfügbare Verbindungswege zu erkennen.', 'Check the device to find available connection methods.', 'Vérifiez l’appareil pour connaître les connexions disponibles.', 'Comprueba el dispositivo para conocer las conexiones disponibles.'],
    matterSetupHint: [
      'Für Matter zuerst IP und Shelly-ID eintragen, speichern und die ZEPRA-Bridge neu starten. Dann „Gerät prüfen“, oben unter „Verbindungen“ koppeln und anschließend hier Matter auswählen.',
      'For Matter, first enter the IP address and Shelly ID, save, and restart the ZEPRA bridge. Then choose Check device, pair under Connections, and select Matter here.',
      'Pour Matter, saisissez d’abord l’adresse IP et l’identifiant Shelly, enregistrez puis redémarrez le pont ZEPRA. Vérifiez l’appareil, appairez-le dans Connexions, puis sélectionnez Matter ici.',
      'Para Matter, introduce primero la IP y el ID de Shelly, guarda y reinicia el puente ZEPRA. Luego comprueba el dispositivo, empareja en Conexiones y selecciona Matter aquí.',
    ],
    save: ['Einstellungen speichern und die ZEPRA-Bridge neu starten.', 'Save the settings and restart the ZEPRA bridge.', 'Enregistrez les réglages puis redémarrez le pont ZEPRA.', 'Guarda los ajustes y reinicia el puente ZEPRA.'],
    pending: ['Auswahl noch nicht aktiv', 'Selection is not active yet', 'Sélection pas encore active', 'La selección aún no está activa'],
    pairFirst: ['Matter unter „Verbindungen“ koppeln und anschließend hier auswählen.', 'Pair Matter in Connections, then select it here.', 'Appairez Matter dans Connexions, puis sélectionnez-le ici.', 'Empareja Matter en Conexiones y selecciónalo aquí.'],
    incompatible: ['Die Geräteeinstellungen benötigen Funktionen, die Matter hier nicht bereitstellt.', 'These device settings use features unavailable over Matter here.', 'Ces réglages utilisent des fonctions indisponibles via Matter ici.', 'Estos ajustes usan funciones que aquí no están disponibles con Matter.'],
    endpoint: ['Matter-Kanal', 'Matter endpoint', 'Point de terminaison Matter', 'Canal Matter'],
    endpointDefault: ['Automatisch bei genau einem passenden Kanal', 'Automatic when one endpoint matches', 'Automatique si un seul point de terminaison convient', 'Automático si coincide un único canal'],
    liftOnly: ['Nur Behangsteuerung über Matter verwenden', 'Use Matter for lift control only', 'Utiliser Matter uniquement pour la hauteur', 'Usar Matter solo para la altura'],
    liftOnlyHint: ['Matter meldet hier keine Lamellenposition.', 'Matter reports no slat position here.', 'Matter ne signale pas la position des lamelles ici.', 'Matter no informa de la posición de las lamas.'],
    tiltProtection: ['Sonnenautomatik oder Windschutz benötigen einen Matter-Kanal mit Lamellenwerten. Behalte den aktuellen Verbindungsweg.', 'Solar automation or wind protection needs a Matter endpoint that reports slat positions. Keep the current connection method.', 'L’automatisation solaire ou la protection contre le vent nécessite un point Matter avec les positions des lamelles. Conservez la connexion actuelle.', 'La automatización solar o la protección contra el viento requiere un canal Matter con la posición de las lamas. Mantén la conexión actual.'],
    verifyStatus: ['Noch keine passenden Matter-Werte verfügbar. Prüfe das Gerät.', 'Compatible Matter readings are not available yet. Check the device.', 'Les valeurs Matter compatibles ne sont pas encore disponibles. Vérifiez l’appareil.', 'Aún no hay valores Matter compatibles. Comprueba el dispositivo.'],
    controller: ['Matter einrichten', 'Set up Matter', 'Configurer Matter', 'Configurar Matter'],
    controllerInfo: ['Gerät prüfen, dann hier koppeln. Bei einem bereits gekoppelten Gerät einen neuen Code im vorhandenen Matter-Controller erzeugen.', 'Check the device, then pair it here. For an already paired device, generate a new code in its current Matter controller.', 'Vérifiez l’appareil, puis appairez-le ici. Pour un appareil déjà appairé, générez un nouveau code dans son contrôleur Matter actuel.', 'Comprueba el dispositivo y empareja aquí. Si ya está emparejado, genera un código nuevo en su controlador Matter actual.'],
    noCandidates: ['Kein geprüftes Matter-Gerät zum Koppeln. Prüfe zuerst das Gerät in seinen Einstellungen.', 'No checked Matter device is ready to pair. Check the device from its settings.', 'Aucun appareil Matter vérifié à appairer. Vérifiez d’abord l’appareil dans ses réglages.', 'No hay dispositivos Matter comprobados para emparejar. Comprueba el dispositivo en sus ajustes.'],
    pair: ['Shelly koppeln', 'Pair Shelly', 'Appairer le Shelly', 'Emparejar Shelly'],
    code: ['Matter-Kopplungscode', 'Matter pairing code', 'Code d’appairage Matter', 'Código de emparejamiento Matter'],
    confirm: ['Der Code gehört zum ausgewählten Shelly und das Kopplungsfenster ist geöffnet.', 'The code belongs to the selected Shelly and its pairing window is open.', 'Le code appartient au Shelly sélectionné et sa fenêtre d’appairage est ouverte.', 'El código pertenece al Shelly seleccionado y la ventana de emparejamiento está abierta.'],
    selectDevice: ['Gerät auswählen', 'Select device', 'Sélectionner un appareil', 'Seleccionar dispositivo'],
    pairing: ['Kopplung läuft …', 'Pairing…', 'Appairage en cours…', 'Emparejando…'],
    paired: ['Gekoppelt. Matter kann jetzt in den Geräteeinstellungen ausgewählt werden, sofern die benötigten Funktionen verfügbar sind.', 'Paired. You can now select Matter in the device settings if the required features are available.', 'Appairé. Vous pouvez désormais choisir Matter dans les réglages si les fonctions requises sont disponibles.', 'Emparejado. Ya puedes elegir Matter en los ajustes si las funciones necesarias están disponibles.'],
    childBridge: ['Matter benötigt eine eigene ZEPRA-Child-Bridge.', 'Matter requires a dedicated ZEPRA child bridge.', 'Matter nécessite un pont enfant ZEPRA dédié.', 'Matter necesita un puente secundario ZEPRA propio.'],
    closed: ['Öffne das Kopplungsfenster am Shelly oder im vorhandenen Matter-Controller.', 'Open the pairing window on the Shelly or in its current Matter controller.', 'Ouvrez la fenêtre d’appairage sur le Shelly ou dans son contrôleur Matter actuel.', 'Abre la ventana de emparejamiento en el Shelly o en su controlador Matter actual.'],
    invalidCode: ['Der Matter-Kopplungscode ist ungültig. Prüfe den Zahlencode.', 'The Matter pairing code is invalid. Check the digits.', 'Le code d’appairage Matter est invalide. Vérifiez les chiffres.', 'El código de emparejamiento Matter no es válido. Comprueba los dígitos.'],
    noResponse: ['Keine Antwort über Matter. Prüfe Kopplungsfenster und Netzwerk.', 'No response over Matter. Check the pairing window and network.', 'Aucune réponse via Matter. Vérifiez la fenêtre d’appairage et le réseau.', 'No hay respuesta por Matter. Comprueba la ventana de emparejamiento y la red.'],
    pairError: ['Matter-Kopplung fehlgeschlagen. Prüfe den Matter-Status am Shelly vor einem weiteren Versuch.', 'Matter pairing failed. Check the Shelly’s Matter status before trying again.', 'L’appairage Matter a échoué. Vérifiez l’état Matter du Shelly avant de réessayer.', 'El emparejamiento Matter falló. Comprueba el estado de Matter del Shelly antes de reintentar.'],
    pairedNoStatus: ['Gekoppelt. Der Shelly liefert über Matter noch keinen Status.', 'Paired. The Shelly has not reported its Matter state yet.', 'Appairé. Le Shelly n’a pas encore signalé son état Matter.', 'Emparejado. El Shelly aún no informa de su estado Matter.'],
    controllerError: ['Der Matter-Controller konnte nicht starten. Prüfe das Homebridge-Protokoll.', 'The Matter controller failed to start. Check the Homebridge log.', 'Le contrôleur Matter n’a pas démarré. Consultez le journal Homebridge.', 'El controlador Matter no se pudo iniciar. Consulta el registro de Homebridge.'],
    identity: ['Gerät nicht erreichbar oder Geräte-ID stimmt nicht. Prüfe IP-Adresse, Geräte-ID und Zugangsdaten.', 'Device unavailable or its ID does not match. Check its IP address, device ID and credentials.', 'Appareil inaccessible ou identifiant incorrect. Vérifiez son adresse IP, son identifiant et ses identifiants de connexion.', 'El dispositivo no responde o no coincide su ID. Comprueba la IP, el ID y las credenciales.'],
    alreadyPaired: ['Der Shelly ist bereits mit ZEPRA gekoppelt.', 'This Shelly is already paired with ZEPRA.', 'Ce Shelly est déjà appairé avec ZEPRA.', 'Este Shelly ya está emparejado con ZEPRA.'],
    error: ['Vorgang fehlgeschlagen. Prüfe das Homebridge-Protokoll.', 'Operation failed. Check the Homebridge log.', 'L’opération a échoué. Consultez le journal Homebridge.', 'La operación falló. Consulta el registro de Homebridge.'],
    monitor: ['Verbindungsmonitor', 'Connection monitor', 'Moniteur des connexions', 'Monitor de conexiones'],
    monitorHint: ['Messwerte seit Bridge-Start. Vergleiche Timeouts bei ähnlicher Laufzeit und Anzahl an Anfragen. Antwortzeiten betreffen die Verbindung von ZEPRA zum Shelly.', 'Measurements since the bridge started. Compare timeouts over similar runtimes and request counts. Response times cover the connection from ZEPRA to the Shelly.', 'Mesures depuis le démarrage du pont. Comparez les délais dépassés sur des durées et des volumes de requêtes similaires. Les temps de réponse concernent la connexion de ZEPRA au Shelly.', 'Mediciones desde el inicio del puente. Compara los tiempos de espera con duraciones y volúmenes de solicitudes similares. Los tiempos de respuesta corresponden a la conexión entre ZEPRA y el Shelly.'],
    refresh: ['Aktualisieren', 'Refresh', 'Actualiser', 'Actualizar'],
    exportCsv: ['CSV exportieren', 'Export CSV', 'Exporter en CSV', 'Exportar en CSV'],
    csvDownload: ['CSV herunterladen', 'Download CSV', 'Télécharger le CSV', 'Descargar CSV'],
    csvReady: ['CSV bereit. Falls der Download nicht startet, nutze den Downloadlink oder kopiere den CSV-Text.', 'CSV ready. If the download does not start, use the download link or copy the CSV text.', 'CSV prêt. Si le téléchargement ne démarre pas, utilisez le lien ou copiez le texte CSV.', 'CSV listo. Si la descarga no comienza, usa el enlace o copia el texto CSV.'],
    csvUnavailable: ['Der Browser konnte den Download nicht starten. Du kannst den CSV-Text anzeigen und kopieren.', 'The browser could not start the download. You can view and copy the CSV text.', 'Le navigateur n’a pas pu démarrer le téléchargement. Vous pouvez afficher et copier le texte CSV.', 'El navegador no pudo iniciar la descarga. Puedes ver y copiar el texto CSV.'],
    csvError: ['CSV konnte nicht erstellt werden. Aktualisiere den Monitor und versuche es erneut.', 'Could not create the CSV. Refresh the monitor and try again.', 'Impossible de créer le CSV. Actualisez le moniteur et réessayez.', 'No se pudo crear el CSV. Actualiza el monitor e inténtalo de nuevo.'],
    csvShow: ['CSV-Text anzeigen', 'Show CSV text', 'Afficher le texte CSV', 'Mostrar texto CSV'],
    csvText: ['CSV-Text', 'CSV text', 'Texte CSV', 'Texto CSV'],
    csvCopy: ['CSV-Text kopieren', 'Copy CSV text', 'Copier le texte CSV', 'Copiar texto CSV'],
    csvCopied: ['CSV-Text kopiert.', 'CSV text copied.', 'Texte CSV copié.', 'Texto CSV copiado.'],
    csvCopyManual: ['Automatisches Kopieren ist nicht verfügbar. Der CSV-Text ist markiert; kopiere ihn über dein Browsermenü oder die Tastatur.', 'Automatic copying is unavailable. The CSV text is selected; copy it using your browser menu or keyboard.', 'La copie automatique n’est pas disponible. Le texte CSV est sélectionné ; copiez-le avec le menu du navigateur ou le clavier.', 'La copia automática no está disponible. El texto CSV está seleccionado; cópialo con el menú del navegador o el teclado.'],
    auto: ['Alle 10 Sekunden aktualisieren', 'Refresh every 10 seconds', 'Actualiser toutes les 10 secondes', 'Actualizar cada 10 segundos'],
    empty: ['Keine Geräte eingerichtet.', 'No devices configured.', 'Aucun appareil configuré.', 'No hay dispositivos configurados.'],
    device: ['Gerät', 'Device', 'Appareil', 'Dispositivo'],
    state: ['Zustand', 'Status', 'État', 'Estado'],
    online: ['Erreichbar', 'Reachable', 'Accessible', 'Disponible'],
    offline: ['Offline oder veraltet', 'Offline or stale', 'Hors ligne ou périmé', 'Sin conexión o desactualizado'],
    offlineShort: ['Offline', 'Offline', 'Hors ligne', 'Sin conexión'],
    unknown: ['Unbekannt', 'Unknown', 'Inconnu', 'Desconocido'],
    inactive: ['Inaktiv', 'Inactive', 'Inactif', 'Inactivo'],
    updated: ['Letzte Meldung', 'Last update', 'Dernière mise à jour', 'Última actualización'],
    measurementStart: ['Messbeginn', 'Measurement start', 'Début des mesures', 'Inicio de las mediciones'],
    measurementEnd: ['Letzter Messabschluss', 'Last completed measurement', 'Dernière mesure terminée', 'Última medición completada'],
    monitorTimezone: ['Datumsangaben verwenden die Browserzeitzone {timeZone}.', 'Dates use the browser time zone {timeZone}.', 'Les dates utilisent le fuseau horaire du navigateur {timeZone}.', 'Las fechas usan la zona horaria del navegador {timeZone}.'],
    resetCounters: ['Zähler zurücksetzen', 'Reset counters', 'Réinitialiser les compteurs', 'Restablecer contadores'],
    resetPrompt: ['Nur die aktuellen Messzähler zurücksetzen? Das Archiv und die Gerätezustände bleiben erhalten. Es wird kein Gerät neu gestartet.', 'Reset only the current measurement counters? The archive and device states are retained. No device is restarted.', 'Réinitialiser uniquement les compteurs actuels ? L’archive et les états des appareils sont conservés. Aucun appareil ne redémarre.', '¿Restablecer solo los contadores actuales? Se conservan el archivo y los estados de los dispositivos. No se reinicia ningún dispositivo.'],
    resetConfirm: ['Jetzt Zähler zurücksetzen', 'Reset counters now', 'Réinitialiser maintenant', 'Restablecer contadores ahora'],
    cancel: ['Abbrechen', 'Cancel', 'Annuler', 'Cancelar'],
    resetDone: ['Messzähler zurückgesetzt. Das Archiv bleibt erhalten.', 'Measurement counters reset. The archive is retained.', 'Compteurs réinitialisés. L’archive est conservée.', 'Contadores restablecidos. Se conserva el archivo.'],
    resetError: ['Die Messzähler konnten nicht zurückgesetzt werden. Versuche es erneut.', 'Could not reset the measurement counters. Try again.', 'Impossible de réinitialiser les compteurs. Réessayez.', 'No se pudieron restablecer los contadores. Inténtalo de nuevo.'],
    archiveTitle: ['Messarchiv und Zeitraum-Export', 'Measurement archive and period export', 'Archive des mesures et export par période', 'Archivo de mediciones y exportación por período'],
    archiveHint: ['Das Archiv hält bis zu {days} Tage mit einer Minute Auflösung vor. Der Zeitraum enthält vollständige Minuten ab „Von“ bis ausschließlich „Bis“. Historische Gerätezustände und Sensorwerte werden nicht aufgezeichnet.', 'The archive retains up to {days} days at one-minute resolution. The period includes complete minutes from From up to, but excluding, To. Historical device states and sensor readings are not recorded.', 'L’archive conserve jusqu’à {days} jours avec une résolution d’une minute. La période comprend les minutes complètes du début inclus à la fin exclue. Les états et valeurs historiques des appareils ne sont pas enregistrés.', 'El archivo conserva hasta {days} días con resolución de un minuto. El período incluye minutos completos desde el inicio incluido hasta el final excluido. No se registran estados ni lecturas históricas de los dispositivos.'],
    retentionDays: ['Aufbewahrung (Tage)', 'Retention (days)', 'Conservation (jours)', 'Conservación (días)'],
    retentionApply: ['Übernehmen', 'Apply', 'Appliquer', 'Aplicar'],
    retentionHint: ['Kürzere Aufbewahrung entfernt ältere Messdaten. Eine Verlängerung stellt gelöschte Daten nicht wieder her.', 'Shorter retention removes older measurements. Extending retention does not restore deleted data.', 'Une conservation plus courte supprime les anciennes mesures. Une prolongation ne restaure pas les données supprimées.', 'Una conservación más corta elimina mediciones antiguas. Ampliarla no restaura los datos eliminados.'],
    retentionInvalid: ['Bitte eine ganze Zahl zwischen 1 und 90 Tagen eingeben.', 'Enter a whole number between 1 and 90 days.', 'Saisissez un nombre entier entre 1 et 90 jours.', 'Introduce un número entero entre 1 y 90 días.'],
    retentionSaved: ['Gespeicherte Aufbewahrung: {days} Tage.', 'Saved retention: {days} days.', 'Conservation enregistrée : {days} jours.', 'Conservación guardada: {days} días.'],
    retentionUnknown: ['Die gespeicherte Aufbewahrung ist nicht bestätigt. Bitte den Archivstatus aktualisieren.', 'Saved retention has not been confirmed. Refresh the archive status.', 'La conservation enregistrée n’est pas confirmée. Actualisez l’état de l’archive.', 'La conservación guardada no está confirmada. Actualiza el estado del archivo.'],
    retentionError: ['Die neue Aufbewahrung konnte nicht bestätigt werden. Aktualisiere den Archivstatus, bevor du es erneut versuchst.', 'The new retention could not be confirmed. Refresh the archive status before retrying.', 'La nouvelle conservation n’a pas pu être confirmée. Actualisez l’état de l’archive avant de réessayer.', 'No se pudo confirmar la nueva conservación. Actualiza el estado del archivo antes de reintentar.'],
    archiveFrom: ['Zeitraum von', 'Period from', 'Début de la période', 'Inicio del período'],
    archiveTo: ['Zeitraum bis', 'Period to', 'Fin de la période', 'Fin del período'],
    archiveExport: ['Zeitraum-CSV exportieren', 'Export period CSV', 'Exporter la période en CSV', 'Exportar CSV del período'],
    archiveAvailable: ['Archiv verfügbar von {from} bis {to}.', 'Archive available from {from} to {to}.', 'Archive disponible du {from} au {to}.', 'Archivo disponible desde {from} hasta {to}.'],
    archiveEmpty: ['Noch keine abgeschlossenen Messminuten im Archiv verfügbar.', 'No completed measurement minutes are available in the archive yet.', 'Aucune minute de mesure terminée n’est encore disponible dans l’archive.', 'Todavía no hay minutos de medición completos disponibles en el archivo.'],
    archiveLoading: ['Messarchiv wird gelesen …', 'Reading measurement archive…', 'Lecture de l’archive des mesures…', 'Leyendo el archivo de mediciones…'],
    archiveBasis: ['Gezählt wird nach der Abschlussminute einer Anfrage. Ihr Beginn kann vor „Von“ liegen. Die Archivgrenzen garantieren keine lückenlose Messung.', 'Requests are counted by their completion minute. A request may have started before From. Archive boundaries do not guarantee continuous measurements.', 'Les requêtes sont comptées selon leur minute de fin. Leur début peut précéder la période. Les limites de l’archive ne garantissent pas des mesures continues.', 'Las solicitudes se cuentan según su minuto de finalización. Pueden haber comenzado antes del inicio. Los límites del archivo no garantizan mediciones continuas.'],
    archiveNoData: ['Für diesen Zeitraum sind keine zugeordneten Messungen verfügbar. Es wurde keine CSV erstellt.', 'No matched measurements are available for this period. No CSV was created.', 'Aucune mesure associée n’est disponible pour cette période. Aucun CSV n’a été créé.', 'No hay mediciones asociadas disponibles para este período. No se ha creado un CSV.'],
    archivePartial: ['Der Zeitraum ist nur teilweise durch archivierte Messungen abgedeckt.', 'Archived measurements cover only part of the selected period.', 'Les mesures archivées ne couvrent qu’une partie de la période choisie.', 'Las mediciones archivadas solo cubren parte del período seleccionado.'],
    archiveReady: ['Zeitraumbericht bereit. Er enthält nur archivierte Verbindungszählwerte und Antwortzeiten.', 'Period report ready. It contains only archived connection counts and response times.', 'Rapport de période prêt. Il contient uniquement les compteurs de connexion et temps de réponse archivés.', 'Informe del período listo. Solo contiene contadores de conexión y tiempos de respuesta archivados.'],
    archiveUnmatched: ['Nicht mehr eindeutig zugeordnete Messungen wurden ausgelassen: {count}.', 'Measurements that can no longer be matched uniquely were omitted: {count}.', 'Mesures omises faute d’association unique : {count}.', 'Se han omitido mediciones que ya no pueden asociarse de forma única: {count}.'],
    archiveError: ['Das Messarchiv konnte nicht gelesen werden. Versuche es erneut.', 'Could not read the measurement archive. Try again.', 'Impossible de lire l’archive des mesures. Réessayez.', 'No se pudo leer el archivo de mediciones. Inténtalo de nuevo.'],
    archiveTooLarge: ['Der Bericht ist zu groß. Wähle einen kürzeren Zeitraum.', 'The report is too large. Select a shorter period.', 'Le rapport est trop volumineux. Choisissez une période plus courte.', 'El informe es demasiado grande. Selecciona un período más corto.'],
    archiveIncomplete: ['Das Archiv ist unvollständig. Fehlende Messungen dürfen nicht als fehlerfreie Zeit gewertet werden.', 'The archive is incomplete. Missing measurements must not be interpreted as an error-free period.', 'L’archive est incomplète. Les mesures manquantes ne doivent pas être interprétées comme une période sans erreur.', 'El archivo está incompleto. Las mediciones ausentes no deben interpretarse como un período sin errores.'],
    rangeInvalid: ['Bitte Von und Bis vollständig mit Datum und Uhrzeit auf die Minute eingeben. Nicht existierende oder mehrdeutige Zeiten bei der Zeitumstellung sind nicht zulässig.', 'Enter complete From and To dates and times to the minute. Nonexistent or ambiguous daylight-saving transition times are not allowed.', 'Saisissez les dates et heures complètes à la minute. Les heures inexistantes ou ambiguës lors d’un changement d’heure ne sont pas admises.', 'Introduce fechas y horas completas hasta el minuto. No se permiten horas inexistentes o ambiguas por el cambio horario.'],
    rangeOrder: ['„Von“ muss vor „Bis“ liegen.', 'From must be earlier than To.', 'Le début doit précéder la fin.', 'El inicio debe ser anterior al final.'],
    rangeFuture: ['„Bis“ darf höchstens am Beginn der aktuellen Minute liegen. Laufende und zukünftige Minuten sind noch nicht abgeschlossen.', 'To must not be later than the start of the current minute. Current and future minutes are not complete yet.', 'La fin ne doit pas dépasser le début de la minute actuelle. Les minutes en cours et futures ne sont pas encore terminées.', 'El final no puede superar el inicio del minuto actual. Los minutos actuales y futuros aún no están completos.'],
    rangeOld: ['Der Zeitraum muss innerhalb der letzten {days} Tage liegen.', 'The period must be within the last {days} days.', 'La période doit être comprise dans les {days} derniers jours.', 'El período debe estar dentro de los últimos {days} días.'],
    notRecorded: ['Nicht aufgezeichnet', 'Not recorded', 'Non enregistré', 'No registrado'],
    reportFrom: ['Bericht von', 'Report from', 'Début du rapport', 'Inicio del informe'],
    reportTo: ['Bericht bis (ausschließlich)', 'Report to (exclusive)', 'Fin du rapport (exclue)', 'Final del informe (excluido)'],
    reportCoverage: ['Archivabdeckung', 'Archive coverage', 'Couverture de l’archive', 'Cobertura del archivo'],
    coverageAvailable: ['Archivierte Messungen vorhanden', 'Archived measurements available', 'Mesures archivées disponibles', 'Mediciones archivadas disponibles'],
    requests: ['Anfragen', 'Requests', 'Requêtes', 'Solicitudes'],
    timeouts: ['Timeouts', 'Timeouts', 'Délais dépassés', 'Tiempos de espera agotados'],
    errors: ['Fehler', 'Errors', 'Erreurs', 'Errores'],
    latency: ['Ø Antwortzeit', 'Avg. response time', 'Temps de réponse moyen', 'Tiempo medio de respuesta'],
    acknowledgement: ['Befehlsbestätigung', 'Command acknowledgement', 'Confirmation de commande', 'Confirmación de comandos'],
    interruptions: ['Unterbrechungen', 'Interruptions', 'Coupures', 'Interrupciones'],
    readings: ['Werte', 'Readings', 'Valeurs', 'Valores'],
    comparison: ['Vergleich', 'Comparison', 'Comparaison', 'Comparación'],
    history: ['Vorherige Messungen', 'Previous measurements', 'Mesures précédentes', 'Mediciones anteriores'],
    system: ['System prüfen', 'Check system', 'Vérifier le système', 'Comprobar el sistema'],
    host: ['System', 'System', 'Système', 'Sistema'],
    cpu: ['Prozessor', 'Processor', 'Processeur', 'Procesador'],
    ws: ['WebSocket verfügbar', 'WebSocket available', 'WebSocket disponible', 'WebSocket disponible'],
    ipv6: ['IPv6-Schnittstelle vorhanden', 'IPv6 interface present', 'Interface IPv6 présente', 'Interfaz IPv6 presente'],
    memory: ['Speicherbedarf der Einstellungsoberfläche', 'Settings interface memory usage', 'Mémoire de l’interface des réglages', 'Memoria de la interfaz de ajustes'],
    bridgeMemory: ['Speicherbedarf der ZEPRA-Bridge','ZEPRA bridge memory usage','Mémoire du pont ZEPRA','Memoria del puente ZEPRA'],
    yes: ['Ja', 'Yes', 'Oui', 'Sí'],
    no: ['Nein', 'No', 'Non', 'No'],
    on: ['Ein', 'On', 'Marche', 'Encendido'],
    off: ['Aus', 'Off', 'Arrêt', 'Apagado'],
    cloud: ['Cloud', 'Cloud', 'Cloud', 'Nube'],
  };
  const errors = new Map([
    ['own_child_bridge_required', 'childBridge'],
    ['matter_child_bridge_required', 'childBridge'],
    ['beta_child_bridge_not_running', 'save'],
    ['connection_owner_not_running', 'save'],
    ['connection_service_not_running', 'save'],
    ['save_and_restart_beta_first', 'save'],
    ['save_and_restart_first', 'save'],
    ['matter_enable_or_multi_admin_window_required', 'closed'],
    ['invalid_pairing_code', 'invalidCode'],
    ['matter_passcode_mismatch', 'invalidCode'],
    ['matter_pairing_no_response', 'noResponse'],
    ['matter_pairing_failed_check_fabrics', 'pairError'],
    ['matter_paired_connection_pending', 'pairedNoStatus'],
    ['matter_start_failed', 'controllerError'],
    ['matter_device_check_failed', 'identity'],
    ['matter_already_mapped', 'alreadyPaired'],
    ['matter_incompatible_device', 'incompatible'],
    ['matter_features_incompatible', 'incompatible'],
    ['matter_setup_required', 'pairFirst'],
    ['matter_endpoint_selection_required', 'endpointDefault'],
    ['matter_status_unavailable', 'verifyStatus'],
    ['matter_tilt_required_for_protection', 'tiltProtection'],
    ['matter_tilt_confirmation_required', 'liftOnly'],
    ['connection_websocket_unavailable', 'needProof'],
    ['pairing_in_progress', 'pairing'],
  ]);
  const transports = {http: 'HTTP', websocket: 'WebSocket', matter: 'Matter'};
  const monitorColumns = ['device','transport','state','updated','measurementStart','measurementEnd','requests','timeouts','errors','latency','acknowledgement','interruptions','readings','comparison'];
  const sortableColumns = ['device','transport','state'];
  const stateOrder = ['offline','inactive','unknown','online'];
  const expandedDevices = new Set();
  let monitorSort;
  const transportSymbols = {
    http: 'M5 21V3h9l4 4v5m-4-9v5h5M8 11h4m-4 4h3m2 2h8m-3-3 3 3-3 3M5 21h7',
    // WebSocket ring and mark adapted from the CC0 1.0 file:
    // https://commons.wikimedia.org/wiki/File:WebSocket_colored_logo.svg
    websocket: 'M256 512C114.8 512 0 397.2 0 256S114.8 0 256 0s256 114.8 256 256s-114.8 256-256 256m0-460.8C143.1 51.2 51.2 143.1 51.2 256S143.1 460.8 256 460.8S460.8 368.9 460.8 256S368.9 51.2 256 51.2m83.1 267.5h41v-98.4l-46.2-46.2l-29 29l34.2 34.2zm41.1 20.5h-143L203.1 305l14.5-14.5l28.2 28.2h58.1l-57.2-57.3l14.6-14.6l57.2 57.2v-58l-28.1-28.1l14.4-14.4l-71-71.4H90.9l40.9 40.9v.1h84.8l29.9 29.9l-43.8 43.8l-29.9-30v-23.2h-41v40.2l70.9 70.9l-28.9 28.9l46.2 46.2h201z',
    matter: 'M12 6v3m-2 5-4 3m8-3 4 3m-3.5-5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0ZM14 4a2 2 0 1 1-4 0 2 2 0 1 1 4 0Zm-8 15a2 2 0 1 1-4 0 2 2 0 1 1 4 0Zm16 0a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z',
    cloud: 'M6 19a4 4 0 1 1 .7-7.94 5.5 5.5 0 0 1 10.4-1.48A4.75 4.75 0 0 1 18 19Z',
  };
  const languages = ['de', 'en', 'fr', 'es'];
  const languageIndex = language => Math.max(0, languages.indexOf(language));
  const localize = (key, language) => labels[key]?.[languageIndex(language)] ?? key;
  const keyFor = value => String(value ?? '').toLowerCase().replace(/:/g, '').match(/[a-f0-9]{12}$/)?.[0];
  const sameConnection = (left, right) => left.id === right.id && left.area === right.area && left.host === right.host &&
    keyFor(left.shellyDeviceId) === keyFor(right.shellyDeviceId);
  let config, monitor, pairing, proofByDevice = {}, dedicated, autoRefresh, refreshing = false, pairingBusy = false;

  function activeDevices() {
    return [['shading', config?.shading?.devices], ['devices', config?.devices]]
      .flatMap(([area, devices]) => (devices ?? []).map(device => ({...device, area})));
  }

  function evidenceFor(device) {
    const id = keyFor(device.shellyDeviceId);
    const proof = proofByDevice[id];
    if (id && proof?.host === device.host && keyFor(proof.identity ?? proof.hardwareId) === id) return proof;
  }

  function hasSlatPosition(device) {
    const endpoints = evidenceFor(device)?.matterEndpoints?.filter(endpoint => endpoint.cover) ?? [];
    const selected = device.matterEndpoint ?? (endpoints.length === 1 ? endpoints[0].endpoint : undefined);
    return endpoints.some(endpoint => endpoint.endpoint === selected && endpoint.tiltVerified === true);
  }

  function compatibleMatterSettings(device, area, model) {
    if (device.connection === 'cloud' || device.generation === 'gen1' || device.bthome?.length ||
        device.virtualComponents?.some(item => item.enabled !== false) || device.addons?.length ||
        device.inputs?.some(input => input.enabled === true)) return false;
    if (area === 'shading') return true;
    const outputs = device.channels?.filter(channel => channel.enabled !== false) ?? [];
    return outputs.length === 1 && /^switch:\d+$/.test(outputs[0].component) &&
      ['switch','outlet','light'].includes(outputs[0].type ?? 'switch') &&
      !device.energy && !device.thermostat && !device.nativeSensors && !model?.energy && !model?.meter;
  }

  function availability(device, area, model) {
    const proof = evidenceFor(device);
    const fresh = Number.isFinite(proof?.verifiedAt) && Date.now() - proof.verifiedAt < 86400000;
    const websocket = device.generation !== 'gen1' && (model?.generation === 'rpc' || fresh && proof.rpcWebsocket === true);
    const compatible = compatibleMatterSettings(device, area, model);
    const candidate = compatible && proof?.matterComponent && proof.matterEnabled && dedicated !== false;
    const endpoints = candidate && proof.matterPaired ? (proof.matterEndpoints ?? [])
      .filter(endpoint => area === 'shading' ? endpoint.cover : endpoint.onOff) : [];
    const selected = device.matterEndpoint ?? (endpoints.length === 1 ? endpoints[0].endpoint : undefined);
    const capability = endpoints.find(endpoint => endpoint.endpoint === selected);
    const needsTilt = area === 'shading' && device.deviceType !== 'roller' && capability?.liftVerified && !capability.tiltVerified;
    const protects = Boolean(device.windProtection || device.sunAutomation?.enabled);
    const liftOnly = needsTilt && !protects;
    const controls = area === 'shading' ? capability?.liftVerified && (device.deviceType === 'roller' || capability.tiltVerified ||
      liftOnly && device.matterLiftOnly === true) : capability?.onOffVerified;
    return {proof, websocket, compatible, candidate: candidate && fresh, endpoints, liftOnly, blocksProtection: needsTilt && protects,
      matter: candidate && proof?.matterPaired === true && Boolean(controls)};
  }

  function element(parent, tag, value) {
    const node = parent.ownerDocument.createElement(tag);
    if (value !== undefined) node.textContent = String(value);
    return node;
  }

  function transportBadge(container, device, language) {
    const badge = element(container, 'span');
    badge.className = 'configured-transport';
    badge.setAttribute('role', 'img');
    const svgNamespace = 'http://www.w3.org/2000/svg';
    const icon = badge.ownerDocument.createElementNS(svgNamespace, 'svg');
    const path = badge.ownerDocument.createElementNS(svgNamespace, 'path');
    icon.classList.add('configured-transport-icon');
    icon.setAttribute('aria-hidden', 'true');
    icon.append(path);
    function update() {
      const transport = device.connection === 'cloud' ? 'cloud' :
        Object.hasOwn(transports, device.transport) ? device.transport : 'http';
      badge.dataset.transport = transport;
      icon.setAttribute('viewBox', transport === 'websocket' ? '0 0 512 512' : '0 0 24 24');
      path.setAttribute('d', transportSymbols[transport]);
      settingsStatus(badge, badge.dataset.state, language);
    }
    badge.append(icon);
    container.append(badge);
    update();
    return update;
  }

  function settingsStatus(indicator, value, language) {
    const state = value === 'online' || value === 'offline' ? value : 'unknown';
    const transport = indicator.dataset.transport;
    const name = transport === 'cloud' ? localize('cloud', language) : transports[transport];
    const title = localize('configuredTransport', language) + ': ' + name + ' · ' + localize(state, language);
    indicator.dataset.state = state;
    indicator.title = title;
    indicator.setAttribute('aria-label', title);
  }

  function readRows(devices) {
    const targets = devices.filter(device => device.id).map(({id,name,area,host,shellyDeviceId,cloudDeviceId,connection,transport}) =>
      ({id,name,area,host,shellyDeviceId,cloudDeviceId,connection,transport:connection === 'cloud' ? 'cloud' : transport ?? 'http'}));
    return window.homebridge.request('/connection-monitor', {targets}).then(rows =>
      Array.isArray(rows) ? rows.map((row, index) => ({...row, area:targets[index]?.area})) : rows);
  }

  function select(parent, labelText, options, value, change) {
    const label = element(parent, 'label', labelText);
    const control = element(parent, 'select');
    control.setAttribute('aria-label',labelText);
    for (const [key, text, unavailable] of options) {
      const option = element(parent, 'option', text);
      option.value = key;
      option.disabled = Boolean(unavailable);
      control.append(option);
    }
    control.value = value ?? '';
    control.addEventListener('change', () => change(control.value));
    label.append(control);
    parent.append(label);
    return control;
  }

  function checkbox(parent, text, selected, change) {
    const label = element(parent, 'label', text);
    label.className = 'connection-checkbox';
    const input = element(parent, 'input');
    input.type = 'checkbox';
    input.checked = Boolean(selected);
    input.addEventListener('change', () => change(input.checked));
    label.prepend(input);
    parent.append(label);
    return input;
  }

  function tell(error, t) {
    const message = String(error?.message ?? error ?? '');
    return t(errors.get(message) ?? 'error');
  }

  function fieldset(container, device, area, model, language, changed, renderDeviceAgain) {
    if (device.connection === 'cloud') return;
    const group = element(container, 'fieldset');
    group.className = 'device-connection';
    container.append(group);
    const t = key => localize(key, language);
    function draw() {
      const {proof, websocket, compatible, candidate, endpoints, liftOnly, blocksProtection, matter} = availability(device, area, model);
      const transport = transports[device.transport] ? device.transport : 'http';
      group.replaceChildren(element(group, 'legend', t('title')));
      select(group, t('transport'), Object.entries(transports).map(([id, text]) => {
        const disabled = id === 'websocket' && !websocket || id === 'matter' && !matter;
        return [id, disabled ? text + ' · ' + t('unavailable') : text, disabled];
      }), transport, value => {
        device.transport = value;
        changed();
        if (renderDeviceAgain) renderDeviceAgain(); else draw();
      });
      const showMatterSetup = !proof && compatible && device.generation !== 'gen1';
      if (!proof) group.append(element(group, 'small', t(showMatterSetup ? 'matterSetupHint' : 'needProof')));
      if (candidate && !proof.matterPaired) group.append(element(group, 'small', t('pairFirst')));
      if (proof?.matterEnabled && !compatible) group.append(element(group, 'small', t('incompatible')));
      if (blocksProtection) group.append(element(group, 'small', t('tiltProtection')));
      if (transport === 'matter' && !matter || transport === 'websocket' && !websocket) group.append(element(group, 'small', t('pending')));
      if (endpoints.length > 1 || endpoints.length && device.matterEndpoint !== undefined) {
        select(group, t('endpoint'), [['', t('endpointDefault')], ...endpoints.map(endpoint => [String(endpoint.endpoint), endpoint.endpoint])],
          device.matterEndpoint === undefined ? '' : String(device.matterEndpoint), value => {
            if (value === '') delete device.matterEndpoint;
            else device.matterEndpoint = Number(value);
            changed();
            if (renderDeviceAgain && device.transport === 'matter') renderDeviceAgain(); else draw();
          });
      }
      if (proof?.matterPaired && candidate && liftOnly) {
        checkbox(group, t('liftOnly'), device.matterLiftOnly, on => {
          device.matterLiftOnly = on;
          changed();
          draw();
        });
        group.append(element(group, 'small', t('liftOnlyHint')));
      }
      const check = element(group, 'button', t('probe'));
      const result = element(group, 'span', proof ? t('verified') : '');
      result.setAttribute('role', 'status');
      check.type = 'button';
      check.disabled = !device.id || !device.host || !keyFor(device.shellyDeviceId);
      check.addEventListener('click', async () => {
        check.disabled = true;
        const target = {id:device.id, area, host:device.host, shellyDeviceId:device.shellyDeviceId};
        try {
          const verified = await window.homebridge.request('/connection-control', {
            action:'probe', payload:{id:target.id, area}
          });
          if (keyFor(verified?.hardwareId) === keyFor(target.shellyDeviceId) && sameConnection(target, {...device,area})) {
            proofByDevice[keyFor(verified.hardwareId)] = verified;
            updateCandidates();
            draw();
          }
        } catch (error) { result.textContent = tell(error,t); }
        finally { check.disabled = false; }
      });
      const probeActions = element(group, 'div');
      probeActions.className = 'connection-probe';
      probeActions.append(check, result);
      group.append(probeActions);
      if (!showMatterSetup) group.append(element(group, 'small', t('save')));
    }
    draw();
    // Re-evaluate after the address and identity are edited without replacing
    // the other settings or interrupting typing in their fields.
    for (const type of ['input','change']) container.addEventListener(type, event => {
      if (!group.contains(event.target)) draw();
    });
  }

  function capabilitiesFor(device) {
    return availability(device, device.area, window.ShellyModels?.get?.(device.modelId));
  }

  function updateCandidates() {
    if (!pairing || pairingBusy) return;
    const {choices,code,confirmed,button,hint} = pairing;
    const t = key => localize(key, config?.language);
    const previous = choices.value;
    const candidates = activeDevices().filter(device => {
      const {proof,candidate} = capabilitiesFor(device);
      return device.id && candidate && !proof?.matterPaired;
    });
    choices.replaceChildren();
    const empty = element(choices, 'option', t('selectDevice'));
    empty.value = '';
    choices.append(empty);
    for (const device of candidates) {
      const option = element(choices, 'option', device.name || device.id);
      option.value = JSON.stringify([device.area,device.id]);
      choices.append(option);
    }
    if (candidates.some(device => JSON.stringify([device.area, device.id]) === previous)) choices.value = previous;
    else {
      if (candidates.length === 1) choices.selectedIndex = 1;
      code.value = '';
      confirmed.checked = false;
    }
    const canPair = candidates.length > 0 && dedicated !== false;
    choices.disabled = code.disabled = confirmed.disabled = !canPair;
    button.disabled = !canPair || !confirmed.checked || !code.value.trim() || !choices.value;
    hint.textContent = dedicated === false ? t('childBridge') : candidates.length ? '' : t('noCandidates');
  }

  function delay(ms) { return new Promise(resolve => setTimeout(resolve,ms)); }

  function appendPairing(panel, t) {
    const form = element(panel, 'section');
    form.className = 'connection-panel-section';
    form.append(element(panel, 'h3', t('controller')), element(panel, 'p', t('controllerInfo')));
    const choices = select(form, t('device'), [], '', () => {
      code.value = '';
      confirmed.checked = false;
      updateCandidates();
    });
    const codeLabel = element(form, 'label', t('code'));
    const code = element(form, 'input');
    code.type = 'text';
    code.autocomplete = 'off';
    code.inputMode = 'numeric';
    code.spellcheck = false;
    code.addEventListener('input', updateCandidates);
    codeLabel.append(code);
    form.append(codeLabel);
    const confirmed = checkbox(form,t('confirm'),false,updateCandidates);
    const button = element(form, 'button', t('pair'));
    button.type = 'button';
    const hint = element(form, 'small');
    const result = element(form, 'p');
    result.setAttribute('role','status');
    pairing = {choices,code,confirmed,button,hint,result};
    button.addEventListener('click', async () => {
      if (pairingBusy || button.disabled || !confirmed.checked) return;
      const [area,id] = JSON.parse(choices.value);
      const selectedCode = code.value;
      code.value = '';
      confirmed.checked = false;
      pairingBusy = true;
      button.disabled = choices.disabled = code.disabled = confirmed.disabled = true;
      result.textContent = t('pairing');
      try {
        const {jobId} = await window.homebridge.request('/connection-control', {
          action:'commission-start', payload:{id,area,code:selectedCode,confirmed:true},
        });
        for (let attempt = 0; attempt < 90; attempt++) {
          await delay(2000);
          const job = await window.homebridge.request('/connection-control', {action:'job-status', payload:{jobId}});
          if (job.state === 'failed') throw Error(job.error);
          if (job.state !== 'complete') continue;
          await loadEvidence();
          window.ShellyZepra?.connectionEvidenceChanged();
          result.textContent = t('paired');
          await refresh();
          return;
        }
        result.textContent = t('error');
      } catch (error) { result.textContent = tell(error,t); }
      finally {
        pairingBusy = false;
        updateCandidates();
      }
    });
    form.append(button,hint,result);
    panel.append(form);
  }

  function appendSystem(panel,t) {
    const section = element(panel, 'section');
    section.className = 'connection-panel-section';
    const button = element(section, 'button', t('system'));
    button.type = 'button';
    const result = element(section, 'dl');
    result.setAttribute('aria-live','polite');
    button.addEventListener('click', async () => {
      button.disabled = true;
      result.replaceChildren();
      try {
        const system = await window.homebridge.request('/connection-system');
        const facts = [[t('host'), system.platform], [t('cpu'),system.architecture],
          ['Node.js',system.node], [t('ws'),system.websocketAvailable], [t('ipv6'),system.ipv6InterfacePresent],
          [t('memory'),Number.isFinite(system.memoryMiB) ? system.memoryMiB + ' MiB' : undefined],
          [t('bridgeMemory'),Number.isFinite(system.bridgeRuntime?.memoryMiB) ? system.bridgeRuntime.memoryMiB + ' MiB' : undefined]];
        for (const [title,value] of facts) {
          if (value === undefined) continue;
          result.append(element(result,'dt',title),element(result,'dd',typeof value === 'boolean' ? t(value ? 'yes' : 'no') : value));
        }
      } catch (error) { result.append(element(result,'dt',tell(error,t))); }
      finally { button.disabled = false; }
    });
    section.append(button,result);
    panel.append(section);
  }

  function rowTransport(row, t) {
    const transport = row.transport ?? row.requestedTransport;
    return transports[transport] ?? (transport === 'cloud' ? t('cloud') : '—');
  }

  function rowState(row) {
    return stateOrder.includes(row.status) ? row.status : 'unknown';
  }

  function updateSortHeaders(table) {
    for (const header of table.querySelectorAll('th[data-sort]')) {
      const direction = header.dataset.sort === monitorSort?.key ? monitorSort.direction : undefined;
      if (direction) header.setAttribute('aria-sort',direction);
      else header.removeAttribute('aria-sort');
      header.querySelector('.connection-sort-arrow').textContent = direction === 'ascending' ? '↑' : direction === 'descending' ? '↓' : '↕';
    }
  }

  function appendMonitorHeader(target, t) {
    const {table} = target;
    const head = element(table,'thead');
    head.setAttribute('role','rowgroup');
    const tr = element(head,'tr');
    tr.setAttribute('role','row');
    const widths = element(table,'colgroup');
    for (const key of sortableColumns) {
      const col = element(widths,'col');
      col.className = 'connection-column-' + key;
      widths.append(col);
      const heading = element(tr,'th');
      heading.scope = 'col';
      heading.setAttribute('role','columnheader');
      heading.dataset.sort = key;
      const button = element(heading,'button');
      button.className = 'connection-sort';
      button.type = 'button';
      const arrow = element(button,'span');
      arrow.className = 'connection-sort-arrow';
      arrow.setAttribute('aria-hidden','true');
      button.append(element(button,'span',t(key)),arrow);
      button.addEventListener('click',() => {
        const direction = monitorSort?.key === key && monitorSort.direction === 'ascending' ? 'descending' : 'ascending';
        monitorSort = {key,direction};
        updateSortHeaders(table);
        renderRows(target);
      });
      heading.append(button);
      tr.append(heading);
    }
    head.append(tr);
    table.append(widths,head);
    updateSortHeaders(table);
  }

  function appendMonitorDevice(body, row, values, previous, t) {
    const key = JSON.stringify([row.area,row.id]);
    const line = element(body,'tr');
    line.className = 'connection-device-row';
    const heading = element(line,'th');
    heading.scope = 'row';
    const button = element(heading,'button');
    button.type = 'button';
    button.className = 'connection-device-toggle';
    button.dataset.entry = key;
    const chevron = element(button,'span','›');
    chevron.className = 'connection-device-chevron';
    chevron.setAttribute('aria-hidden','true');
    const name = element(button,'span',row.name);
    name.className = 'connection-device-name';
    name.title = row.name;
    button.append(chevron,name);
    heading.append(button);

    const status = rowState(row);
    const transport = element(line,'td',values.transport);
    transport.className = 'connection-device-transport';
    const state = element(line,'td');
    state.className = 'connection-device-state';
    state.dataset.status = status;
    state.title = values.state;
    const stateText = element(state,'span',t(status));
    stateText.className = 'connection-device-state-full';
    state.append(stateText);
    if (status === 'offline') {
      const short = element(state,'span',t('offlineShort'));
      short.className = 'connection-device-state-short';
      short.setAttribute('aria-hidden','true');
      state.append(short);
    }
    line.append(heading,transport,state);

    const details = element(body,'tr');
    details.className = 'connection-device-details';
    details.id = 'zepra-connection-details-' + body.rows.length;
    button.setAttribute('aria-controls',details.id);
    const cell = element(details,'td');
    cell.colSpan = sortableColumns.length;
    const grid = element(cell,'dl');
    grid.className = 'connection-detail-grid';
    for (const metric of monitorColumns.slice(2)) {
      const entry = element(grid,'div');
      entry.dataset.metric = metric;
      const data = element(entry,'dd');
      if (metric === 'comparison' && previous.length) {
        const history = element(data,'ul');
        for (const sample of previous) history.append(element(history,'li',sample));
        data.append(history);
      } else data.textContent = values[metric];
      entry.append(element(entry,'dt',t(metric === 'comparison' ? 'history' : metric)),data);
      grid.append(entry);
    }
    cell.append(grid);
    details.append(cell);
    body.append(line,details);

    function setExpanded(expanded) {
      button.setAttribute('aria-expanded',String(expanded));
      details.hidden = !expanded;
    }
    setExpanded(expandedDevices.has(key));
    button.addEventListener('click',() => {
      if (expandedDevices.delete(key)) setExpanded(false);
      else {
        expandedDevices.add(key);
        setExpanded(true);
      }
    });
    return button;
  }

  function monitorFormat(language) {
    const locale = languages[languageIndex(language)];
    const formatter = new Intl.NumberFormat(locale,{maximumFractionDigits:1});
    const dateFormatter = new Intl.DateTimeFormat(locale,{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',timeZoneName:'short'});
    return {
      count:value=>Number.isFinite(value)?formatter.format(value):'—',
      date:value=>Number.isFinite(value)&&value>0&&Number.isFinite(new Date(value).getTime())?dateFormatter.format(new Date(value)):'',
    };
  }

  function monitorRecord(row, language) {
    const t = key => localize(key, language);
    const {count,date} = monitorFormat(language);
    const latency = metrics => Number.isFinite(metrics.averageMs) ? count(metrics.averageMs) + '\u00a0ms' : '—';
      const metrics = row.metrics ?? {};
      const time = date(row.updatedAt) || '—';
      const readings = Object.entries(row.values ?? {}).map(([key,value]) => key + ' ' +
        (typeof value === 'boolean' ? t(value ? 'on' : 'off') : count(value))).join(' · ');
      const state = t(rowState(row));
      const diagnosis = errors.get(row.diagnostic);
      const ack = metrics.byKind?.control;
      const hasSamples = Number.isFinite(metrics.requests ?? metrics.attempts) && (metrics.requests ?? metrics.attempts) > 0;
      const values = {
        device:row.name, transport:rowTransport(row,t), state:diagnosis ? state + ' · ' + t(diagnosis) : state,
        updated:time, measurementStart:hasSamples ? date(metrics.sinceAt) || '—' : '—', measurementEnd:hasSamples ? date(metrics.updatedAt) || '—' : '—', requests:count(metrics.requests ?? metrics.attempts), timeouts:count(metrics.timeouts), errors:count(metrics.errors),
        latency:latency(metrics), acknowledgement:ack?.requests ? latency(ack) + ' (' + count(ack.requests) + ')' : '—',
        interruptions:count(row.interruptions), readings:readings || '—',
      };
      const previous = (row.previousMetrics ?? []).map(sample => {
        const data = sample.metrics ?? {};
        const period = [date(data.sinceAt ?? data.startedAt),date(data.updatedAt ?? data.endedAt)].filter(Boolean).join(' – ');
        const counts = [t('requests') + ' ' + count(data.requests ?? data.attempts),
          t('timeouts') + ' ' + count(data.timeouts),t('errors') + ' ' + count(data.errors),
          t('latency') + ' ' + latency(data)].join(' · ');
        return [transports[sample.transport] ?? sample.transport,period,counts].filter(Boolean).join(' · ');
      });
      values.comparison = previous.join('\n') || '—';
      if(row.historical){values.state=t('notRecorded');values.updated='—';values.readings='—';values.interruptions='—';}
      return {values,previous};
  }

  function orderedMonitorRows(rows, language) {
    if(!monitorSort)return rows;
    const t=key=>localize(key,language),collator=new Intl.Collator(languages[languageIndex(language)],{numeric:true,sensitivity:'base'});
    const {key,direction}=monitorSort;
    const compare={device:(a,b)=>collator.compare(a.name,b.name),transport:(a,b)=>collator.compare(rowTransport(a,t),rowTransport(b,t)),state:(a,b)=>stateOrder.indexOf(rowState(a))-stateOrder.indexOf(rowState(b))}[key];
    return [...rows].sort((a,b)=>(direction==='ascending'?1:-1)*compare(a,b));
  }

  function renderRows(target) {
    const {table, language, rows, exportButton} = target;
    const t = key => localize(key, language);
    const body = element(table,'tbody');
    const active = table.ownerDocument.activeElement;
    const activeEntry = table.contains(active) ? active.dataset.entry : undefined;
    let focusTarget;
    const records = [];
    for (const row of orderedMonitorRows(rows,language)) {
      const {values,previous}=monitorRecord(row,language);
      const button = appendMonitorDevice(body,row,values,previous,t);
      if (button.dataset.entry === activeEntry) focusTarget = button;
      records.push(monitorColumns.map(key=>values[key]));
    }
    if (!rows.length) {
      const single = element(body,'td',t('empty'));
      single.colSpan = sortableColumns.length;
      single.className = 'connection-monitor-empty';
      single.setAttribute('role','cell');
      const line = element(body,'tr');
      line.setAttribute('role','row');
      line.append(single);
      body.append(line);
    }
    if (table.tBodies.length) table.tBodies[0].replaceWith(body);
    else table.append(body);
    focusTarget?.focus({preventScroll:true});
    target.records = records;
    exportButton.disabled = !records.length;
  }

  async function refresh() {
    if (refreshing || !monitor) return;
    const target = monitor;
    refreshing = true;
    try {
      const [rows, controller] = await Promise.all([
        readRows(activeDevices()),
        window.homebridge.request('/connection-control',{action:'controller-status'}).catch(() => null),
      ]);
      if (typeof controller?.dedicated === 'boolean') dedicated = controller.dedicated;
      target.result.textContent = '';
      if (Array.isArray(rows)) {
        target.rows = rows;
        renderRows(target);
      }
      updateCandidates();
    } catch (error) { target.result.textContent = tell(error,key => localize(key,target.language)); }
    finally { refreshing = false; }
  }

  async function loadEvidence() {
    try {
      const result = await window.homebridge.request('/connection-evidence');
      if (result && typeof result === 'object' && !Array.isArray(result)) proofByDevice = result;
    } catch { /* Existing transports and settings remain accessible. */ }
  }

  function exportMonitor(target, t, report) {
    const panel = target.exportPanel;
    target.export?.dispose();
    target.export = undefined;
    panel.replaceChildren();
    panel.hidden = false;
    const status = element(panel,'p');
    status.setAttribute('role','status');
    panel.append(status);
    let exported;
    try {
      exported = window.ZepraMonitorExport.prepare(report?.headers??monitorColumns.map(t),report?.records??target.records);
      target.export = exported;
    } catch {
      status.textContent = t('csvError');
      return;
    }
    status.textContent = t(exported.url ? 'csvReady' : 'csvUnavailable');
    let downloadLink;
    if (exported.url) {
      downloadLink = element(panel,'a',t('csvDownload'));
      downloadLink.href = exported.url;
      if (!exported.navigation) downloadLink.download = exported.filename;
      downloadLink.target = '_blank';
      downloadLink.rel = 'noopener';
      downloadLink.style.color = 'var(--z-purple)';
      panel.append(downloadLink);
    }
    const preview = element(panel,'details');
    const summary = element(panel,'summary',t('csvShow'));
    const text = element(panel,'textarea');
    text.value = exported.text;
    text.readOnly = true;
    text.setAttribute('aria-label',t('csvText'));
    text.rows = 8;
    Object.assign(text.style,{width:'100%',boxSizing:'border-box',color:'var(--z-text)',background:'var(--z-field)',border:'1px solid var(--z-border)'});
    const copyButton = element(panel,'button',t('csvCopy'));
    copyButton.type = 'button';
    copyButton.addEventListener('click',async () => {
      try {
        if (typeof navigator.clipboard?.writeText !== 'function') throw Error('clipboard unavailable');
        await navigator.clipboard.writeText(exported.text);
        status.textContent = t('csvCopied');
      } catch {
        preview.open = true;
        text.focus();
        text.select();
        status.textContent = t('csvCopyManual');
      }
    });
    preview.append(summary,text,copyButton);
    if (!exported.url) preview.open = true;
    panel.append(preview);
    if (downloadLink) {
      // Keep the same trusted click and a persistent link; storage is browser-owned.
      try { downloadLink.click(); }
      catch { status.textContent = t('csvUnavailable');preview.open = true; }
    }
  }

  function localMinute(value) {
    const date=new Date(value),pad=value=>String(value).padStart(2,'0');
    return date.getFullYear()+'-'+pad(date.getMonth()+1)+'-'+pad(date.getDate())+'T'+pad(date.getHours())+':'+pad(date.getMinutes());
  }

  function parseLocalMinute(value) {
    if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value))return NaN;
    const result=new Date(value).getTime();
    if(!Number.isFinite(result)||localMinute(result)!==value)return NaN;
    // datetime-local carries no offset: reject both missing and ambiguous DST boundaries.
    for(let offset=1;offset<=180;offset++)if(localMinute(result+offset*60000)===value||localMinute(result-offset*60000)===value)return NaN;
    return result;
  }

  function archiveCoverage(metadata,t) {
    const notes=[];
    if(metadata.partialCoverage)notes.push(t('archivePartial'));
    if(metadata.incomplete||metadata.readFailures||metadata.corruptLines||metadata.droppedSamples||metadata.invalidMeasurements)notes.push(t('archiveIncomplete'));
    if(metadata.unmatchedMeasurements)notes.push(t('archiveUnmatched').replace('{count}',String(metadata.unmatchedMeasurements)));
    return notes.length?notes.join(' '):t('coverageAvailable');
  }

  function appendArchiveControls(panel,actions,target,t) {
    const language=target.language,{date}=monitorFormat(language);
    let retentionDays,retentionEdited=false;
    const fieldset=element(panel,'fieldset');
    fieldset.className='connection-monitor-archive';
    Object.assign(fieldset.style,{border:'1px solid var(--z-border)',borderRadius:'10px',padding:'16px',margin:'16px 0',minWidth:'0'});
    const archiveHint=element(fieldset,'p',t('archiveLoading'));
    fieldset.append(element(fieldset,'legend',t('archiveTitle')),archiveHint);
    const retentionRow=element(fieldset,'div'),retentionLabel=element(retentionRow,'label',t('retentionDays')),retentionInput=element(retentionLabel,'input'),retentionApply=element(retentionRow,'button',t('retentionApply')),retentionState=element(fieldset,'p',t('retentionUnknown'));
    retentionRow.className='connection-retention-row';retentionLabel.className='connection-retention-label';retentionInput.className=retentionApply.className='connection-retention-control';
    retentionInput.type='number';retentionInput.min='1';retentionInput.max='90';retentionInput.step='1';retentionInput.value='30';retentionInput.setAttribute('aria-label',t('retentionDays'));
    retentionInput.addEventListener('input',()=>{retentionEdited=true;});
    retentionApply.type='button';retentionLabel.append(retentionInput);retentionRow.append(retentionLabel,retentionApply);retentionState.className='connection-retention-state';retentionState.setAttribute('role','status');
    fieldset.append(retentionRow,element(fieldset,'p',t('retentionHint')),retentionState,element(fieldset,'p',t('archiveBasis')));
    const fields=element(fieldset,'div');
    Object.assign(fields.style,{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,220px),1fr))',gap:'12px'});
    function dateInput(label,value) {
      const wrapper=element(fields,'label',label),input=element(wrapper,'input');
      input.type='datetime-local';input.step='60';input.required=true;input.value=localMinute(value);
      input.setAttribute('aria-label',label);
      Object.assign(wrapper.style,{display:'flex',flexDirection:'column',gap:'8px',minWidth:'0'});
      Object.assign(input.style,{font:'inherit',width:'100%',minWidth:'0',boxSizing:'border-box',padding:'10px',color:'var(--z-text)',background:'var(--z-field)',border:'1px solid var(--z-border)',borderRadius:'8px'});
      wrapper.append(input);fields.append(wrapper);return input;
    }
    const closedMinute=Math.floor(Date.now()/60000)*60000,today=new Date(closedMinute);today.setHours(0,0,0,0);
    const fromInput=dateInput(t('archiveFrom'),today.getTime()),toInput=dateInput(t('archiveTo'),closedMinute);
    fieldset.append(fields);
    const timeZone=new Intl.DateTimeFormat().resolvedOptions().timeZone||t('unknown');
    fieldset.append(element(fieldset,'p',t('monitorTimezone').replace('{timeZone}',timeZone)));
    const availability=element(fieldset,'p',t('archiveLoading')),status=element(fieldset,'p');
    availability.className='connection-archive-availability';status.className='connection-archive-feedback';status.setAttribute('role','status');
    const exportButton=element(fieldset,'button',t('archiveExport'));exportButton.type='button';
    exportButton.disabled=true;
    fieldset.append(availability,exportButton,status);
    panel.append(fieldset);
    const request=(from,to)=>homebridge.request('/connection-control',{action:'monitor-report',payload:{from,to}});
    const errorText=error=>{
      const message=String(error?.message||'');
      return t(message.includes('monitor_report_too_large')?'archiveTooLarge':message.includes('monitor_range_invalid')?'rangeInvalid':'archiveError');
    };
    function showAvailability(metadata) {
      availability.textContent=Number.isFinite(metadata?.availableFrom)&&metadata.availableFrom>0&&Number.isFinite(metadata?.availableTo)&&metadata.availableTo>0?t('archiveAvailable').replace('{from}',date(metadata.availableFrom)).replace('{to}',date(metadata.availableTo)):t('archiveEmpty');
    }
    function acceptInfo(info,applied=false) {
      if(!Number.isInteger(info?.retentionDays)||info.retentionDays<1||info.retentionDays>90||info.resolutionMs!==60000)throw Error('monitor_info_invalid');
      retentionDays=info.retentionDays;if(applied||!retentionEdited)retentionInput.value=String(retentionDays);if(applied)retentionEdited=false;
      retentionState.textContent=t('retentionSaved').replace('{days}',String(retentionDays));
      archiveHint.textContent=t('archiveHint').replace('{days}',String(retentionDays));
      exportButton.disabled=false;showAvailability(info);
    }
    async function readAvailability() {
      try {
        const info=await homebridge.request('/connection-control',{action:'monitor-info'});
        if(monitor===target)acceptInfo(info);
      } catch(error) {if(monitor===target){retentionDays=undefined;exportButton.disabled=true;availability.textContent=errorText(error);retentionState.textContent=t('retentionUnknown');archiveHint.textContent=t('retentionUnknown');}}
    }
    target.refreshArchive=readAvailability;
    retentionApply.addEventListener('click',async()=>{
      const days=Number(retentionInput.value);
      if(!retentionInput.value||!Number.isInteger(days)||days<1||days>90){retentionState.textContent=t('retentionInvalid');return;}
      retentionApply.disabled=true;
      try {
        const info=await homebridge.request('/connection-control',{action:'monitor-retention',payload:{days}});
        if(monitor===target)acceptInfo(info,true);
      } catch {if(monitor===target){retentionDays=undefined;exportButton.disabled=true;retentionState.textContent=t('retentionError');archiveHint.textContent=t('retentionUnknown');}}
      finally {retentionApply.disabled=false;}
    });
    exportButton.addEventListener('click',async()=>{
      const from=parseLocalMinute(fromInput.value),to=parseLocalMinute(toInput.value),latest=Math.floor(Date.now()/60000)*60000;
      toInput.max=localMinute(latest);
      if(!Number.isFinite(from)||!Number.isFinite(to)){status.textContent=t('rangeInvalid');return;}
      if(!Number.isInteger(retentionDays)){status.textContent=t('retentionUnknown');return;}
      if(from>=to){status.textContent=t('rangeOrder');return;}
      if(to>latest){status.textContent=t('rangeFuture');return;}
      if(from<latest-retentionDays*86400000){status.textContent=t('rangeOld').replace('{days}',String(retentionDays));return;}
      exportButton.disabled=true;status.textContent=t('archiveLoading');
      target.export?.dispose();target.export=undefined;target.exportPanel.replaceChildren();target.exportPanel.hidden=true;
      try {
        const report=await request(from,to);
        if(monitor!==target)return;
        if(!Array.isArray(report?.rows)||!report.metadata||report.metadata.from!==from||report.metadata.to!==to)throw Error('monitor_report_invalid');
        const metadata=report.metadata;
        showAvailability(metadata);
        const coverage=archiveCoverage(metadata,t);
        if(!metadata.hasData||!report.rows.length){status.textContent=t('archiveNoData')+(metadata.incomplete?' '+t('archiveIncomplete'):'');return;}
        const headers=[...monitorColumns.map(t),t('reportFrom'),t('reportTo'),t('reportCoverage')];
        const records=orderedMonitorRows(report.rows,language).map(row=>{
          const {values}=monitorRecord({...row,historical:true},language);
          return [...monitorColumns.map(key=>values[key]),date(from),date(to),coverage];
        });
        exportMonitor(target,t,{headers,records});
        status.textContent=t('archiveReady')+' '+coverage;
      } catch(error) {if(monitor===target)status.textContent=errorText(error);}
      finally {exportButton.disabled=!Number.isInteger(retentionDays);}
    });
    const resetButton=element(actions,'button',t('resetCounters'));resetButton.type='button';actions.append(resetButton);
    const confirmation=element(fieldset,'div');confirmation.className='connection-monitor-reset-confirm';confirmation.hidden=true;
    confirmation.setAttribute('role','group');confirmation.setAttribute('aria-label',t('resetCounters'));
    const confirmButton=element(confirmation,'button',t('resetConfirm')),cancelButton=element(confirmation,'button',t('cancel'));
    confirmButton.type=cancelButton.type='button';confirmation.append(element(confirmation,'p',t('resetPrompt')),confirmButton,cancelButton);fieldset.append(confirmation);
    resetButton.addEventListener('click',()=>{confirmation.hidden=false;confirmButton.focus();});
    cancelButton.addEventListener('click',()=>{confirmation.hidden=true;resetButton.focus();});
    confirmButton.addEventListener('click',async()=>{
      resetButton.disabled=confirmButton.disabled=cancelButton.disabled=true;
      try {
        await homebridge.request('/connection-control',{action:'monitor-reset'});
        if(monitor!==target)return;
        confirmation.hidden=true;status.textContent=t('resetDone');
        await refresh();await readAvailability();
      } catch {if(monitor===target)status.textContent=t('resetError');}
      finally {resetButton.disabled=confirmButton.disabled=cancelButton.disabled=false;}
    });
    void readAvailability();
  }

  function render(next) {
    monitor?.export?.dispose();
    config = next;
    const panel = document.getElementById('connections-panel');
    const tab = document.querySelector('[data-area="connections"]');
    const language = config.language;
    const t = key => localize(key,language);
    tab.textContent = t('title');
    panel.replaceChildren(element(panel,'h2',t('title')));
    appendPairing(panel,t);
    appendSystem(panel,t);
    const refreshButton = element(panel,'button',t('refresh'));
    refreshButton.type = 'button';
    refreshButton.addEventListener('click',refresh);
    const exportButton = element(panel,'button',t('exportCsv'));
    exportButton.type = 'button';
    const actions = element(panel,'div');
    actions.className = 'connection-monitor-actions';
    actions.append(refreshButton,exportButton);
    const result = element(panel,'p');
    result.setAttribute('role','status');
    const timeZone = new Intl.DateTimeFormat().resolvedOptions().timeZone || t('unknown');
    panel.append(element(panel,'h3',t('monitor')),element(panel,'p',t('monitorHint')),element(panel,'p',t('monitorTimezone').replace('{timeZone}',timeZone)),actions);
    checkbox(panel,t('auto'),Boolean(autoRefresh),on => {
      clearInterval(autoRefresh);
      autoRefresh = on ? setInterval(() => { if (!panel.hidden && !document.hidden) void refresh(); },10000) : undefined;
      if (on) void refresh();
    });
    const container = element(panel,'div'), table = element(container,'table');
    container.className = 'connection-monitor-layout';
    table.setAttribute('role','table');
    table.setAttribute('aria-label',t('monitor'));
    container.append(table);
    const exportPanel = element(panel,'section');
    exportPanel.className = 'connection-csv-export';
    exportPanel.hidden = true;
    const target = {table,result,language,exportButton,exportPanel,rows:[]};
    monitor = target;
    panel.append(result);appendArchiveControls(panel,actions,target,t);panel.append(exportPanel,container);
    refreshButton.addEventListener('click',()=>{void target.refreshArchive?.();});
    exportButton.addEventListener('click',() => exportMonitor(target,t));
    updateCandidates();
    appendMonitorHeader(monitor,t);
    renderRows(monitor);
    if (!panel.hidden) void refresh();
  }

  window.addEventListener('pagehide', () => {clearInterval(autoRefresh);monitor?.export?.dispose();});
  window.ZepraConnections = {fieldset, transportBadge, settingsStatus, readRows, hasSlatPosition, loadEvidence, render, refresh, updateCandidates,parseLocalMinute,monitorRecord};
})();
