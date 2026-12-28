import { useId, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { catalogTotals } from '../lib/catalog';
import { BACKUP_LIMIT_MIB } from '../lib/backup';

type Help = { title: string; items: readonly (readonly [string, string])[] };
const number = new Intl.NumberFormat('de-DE');
const album: Help = { title: 'Album', items: [
  ['Sammlung', 'Deine Scheine sind nach Ausgabegebiet, Währung und Serie sortiert. Tippe auf einen Schein, um ihn in der Vitrine anzusehen. Mit beiden Fotos startet die 3D-Ansicht: Ziehe den Schein zum Drehen oder nutze „Wenden“. Die einzelnen Fotos kannst du weiterhin direkt auswählen und vergrößern.'],
  ['Sammelziele', 'Graue Plätze stehen für fehlende Nennwerte. Tippe auf einen Platz, um den Schein mit vorausgefüllten Feldern einzutragen. Mit „Nur vorhandene Scheine“ blendest du die Plätze aus.'],
  ['Ausgabe nachschlagen', 'Der Weltkatalog hilft beim Zuordnen. Seine Einträge zählen erst dann als Besitz, wenn du einen Schein speicherst.'],
] };
const atlas: Help = { title: 'Karte', items: [
  ['Was die Karte zeigt', 'Nur gespeicherte Scheine zählen. Je heller ein Gebiet eingefärbt ist, desto mehr Exemplare hast du dort. Maßgeblich ist das Ausgabegebiet, nicht der Kaufort oder die Herkunftsnotiz.'],
  ['Länder-Vorschau', 'Fahre am Laptop über ein Land, um ein Banknotenbeispiel und deinen Bestand zu sehen. Am Handy und mit der Tastatur wählst du das Gebiet aus.'],
  ['Gebiet öffnen', 'Tippe auf die Karte oder wähle ein Gebiet in der Liste. Unter der Karte findest du die Fotos und Serien der Auswahl. Über + und − zoomst du; im Zoom kannst du die Karte verschieben.'],
  ['Historische und gemeinsame Ausgaben', 'Für Gebiete wie DDR oder Euroraum zeigt die Liste deine Scheine, ohne sie einem heutigen Land zuzuordnen. Die Karte verwendet vereinfachte moderne Grenzen.'],
] };
const catalog: Help = { title: 'Weltkatalog', items: [
  ['Schein bestimmen', 'Suche nach Land, Währung, Serie oder Motiv. Gib als Nennwert nur die Zahl auf dem Schein ein. Tippe auf einen Nennwert, um die Details und, sofern vorhanden, den Steckbrief und seine Quellen zu öffnen. Das Datum im Steckbrief bezeichnet die Ausgabe der beschriebenen Fassung, nicht das Druckjahr deines Exemplars.'],
  ['Ins Album übernehmen', 'Ein Katalogeintrag zählt nicht als Besitz. „Als Sammelziel übernehmen“ legt nur Soll-Nennwerte an. Ein Exemplar zählt erst, wenn du das Banknotenformular speicherst.'],
  ['Umfang und Grenzen', `${number.format(catalogTotals.areas)} Länder und Ausgabegebiete, ${number.format(catalogTotals.entries)} Serien und Ausgaben. „Teilauswahl“ bedeutet, dass nicht alle Werte erfasst sind. „Mehrere Ausgaben“ bündelt Werte, die keiner einzelnen Serie zugeordnet sind. Historische Varianten und Notgeld sind nicht vollständig erfasst. Der Katalog ist kein Nachweis der heutigen Gültigkeit.`],
] };
const time: Help = { title: 'Zeitmaschine', items: [
  ['Vergleichen', 'Wähle zwei gesammelte Scheine. Ein dritter ersetzt den Schein rechts. Der Seitenwechsel gilt für beide Fotos. Tippe auf ein Foto, um es zu vergrößern.'],
  ['Chronik', 'Die Chronik nutzt das eingetragene Druckjahr, nicht das Kauf- oder Ausgabejahr. Auch Scheine ohne Druckjahr lassen sich vergleichen.'],
] };
const statistics: Help = { title: 'Statistik', items: [
  ['Interaktiv filtern', 'Tippe auf einen Balken für Druckjahrzehnt, Zustand oder Wert. Ranking und Detailtabelle führen vom Ausgabegebiet über Währung und Serie bis zum Nennwert. Klicke auf eine Spaltenüberschrift zum Sortieren.'],
  ['Wie gezählt wird', 'Jedes Exemplar zählt zum Bestand. Beim Sammelziel zählt jeder vorgesehene Nennwert nur einmal pro Serie. Die Anzeige zum Zustand reicht von 0 (perfekt) bis 10 (sehr schlecht).'],
  ['EUR-Wert', 'Summiert werden deine manuell eingetragenen Werte, keine Wechselkurse. 0 € zählt als eingetragen; ein leeres Feld zählt als unbekannt.'],
] };
const backup: Help = { title: 'Backup', items: [
  ['Export', 'Eine JSON-Datei enthält Serien, Scheine und Fotos. Sie ist nicht verschlüsselt. Bewahre sie an einem sicheren Ort auf.'],
  ['Import', `Du kannst Banknotenalbum-Backups bis ${BACKUP_LIMIT_MIB} MiB einlesen. Eine Vorschau wird angezeigt. Erst nach ausdrücklicher Bestätigung ersetzt die Datei die gesamte Sammlung; es gibt keine Zusammenführung.`],
] };
const note = (edit: boolean): Help => ({ title: edit ? 'Schein bearbeiten' : 'Schein hinzufügen', items: [
  ['Pflichtfelder', 'Wähle beim Schein eine vorhandene Serie, erstelle eine neue oder speichere ohne Serie. Ohne Serie gibst du Land und Währung an. Den Nennwert ohne Währungssymbol oder Tausendertrennzeichen eingeben.'],
  ['Fotos', 'Nach der Aufnahme kannst du den Rahmen an den vier Ecken anpassen und das Bild drehen. Gespeichert wird erst, wenn du das Formular abschickst.'],
  ['Herkunft und Wert', 'Unter „Woher kommt der Schein?“ kannst du z. B. Fundort, Geschenk oder Tausch festhalten. Der EUR-Wert ist deine eigene Schätzung.'],
] });
const series = (edit: boolean): Help => ({ title: edit ? 'Serie bearbeiten' : 'Neue Serie', items: [
  ...(!edit ? [['Scheine zuordnen', 'Klappe die Auswahl auf, um vorhandene Scheine derselben Währung und desselben Ausgabegebiets zu übernehmen. „Nur ohne Serie“ zeigt nicht einsortierte Exemplare.'] as [string, string]] : []),
  ['Mein Sammelziel', 'Nur dieses Feld bestimmt Fortschritt und fehlende Plätze. Trenne Nennwerte mit Semikolon. Dezimalwerte wie 0,5 sind möglich.'],
  ['Nennwerte der Ausgabe', 'Die Katalogliste bzw. eine selbst hinterlegte Ausgabeliste wird getrennt vom Ziel archiviert. Fehlt eine sichere Quelle, steht die früheste gesicherte Zielliste separat da – sie ist kein historischer Beleg.'],
  ['Vorhandene Scheine', 'Änderst du die Soll-Nennwerte, werden bereits erfasste Scheine nicht gelöscht.'],
] });

export function helpFor(pathname: string): Help | undefined {
  const route = pathname.replace(/\/+$/u, '').toLowerCase() || '/';
  switch (route) {
    case '/sammlung/ansichten': return { title: 'Suchen & verwalten', items: [
      ['Ansichten', 'Speichere kombinierte Filter für dein Konto. Eine Ansicht ändert keine Scheine.'],
      ['Papierkorb', 'Scheine bleiben mitsamt Fotos wiederherstellbar, bis du sie endgültig löschst.'],
      ['Rückgängig', 'Die letzte protokollierte Schein-Änderung lässt sich zurücknehmen. Fotos, neue Einträge, Serienanlage und endgültiges Löschen sind davon ausgenommen.'],
    ] };
    case '/ausgaben': return { title: 'Ausgabe-Zeitleiste', items: [
      ['Erstausgabe', 'Diese Zeitleiste nutzt belegte Erstausgaben des Katalogs. Ein Druckjahr auf deinem Exemplar ist etwas anderes.'],
    ] };
    case '/motive': return { title: 'Motivwelten', items: [
      ['Themen', 'Ein Schein kann zu mehreren Themen passen. Pro Thema zählt jedes deiner Exemplare einmal. Bei zwei passenden Seiten wird eine davon gezeigt.'],
      ['Woher die Motive kommen', 'Der eigene Motiveintrag hat Vorrang. Ist er leer, nutzt die Galerie einen belegten Katalog-Steckbrief zur eindeutig zugeordneten Ausgabe und der jeweiligen Seite. Die Themen beruhen auf Stichwörtern im Text, nicht auf Bilderkennung.'],
      ['Fotos', 'Die Galerie zeigt deine eigenen Fotos. Fehlt das Foto der passenden Seite, wird es nicht durch ein Bild der anderen Seite ersetzt.'],
    ] };
    case '/': return album;
    case '/karte': return atlas;
    case '/katalog': return catalog;
    case '/zeitmaschine': return time;
    case '/statistik': return statistics;
    case '/backup': return backup;
    case '/feedback': return { title: 'Feedback', items: [['Was gespeichert wird', 'Gespeichert werden die gewählte Kategorie, dein Nachrichtentext und die Zeit. Die App fügt keine Sammlungsdaten oder Fotos hinzu.']] };
    case '/neu': return note(false);
    case '/serie/neu': return series(false);
    default:
      if (/^\/schein\/[^/]+$/u.test(route)) return note(true);
      if (/^\/serie\/[^/]+$/u.test(route)) return series(true);
      return undefined;
  }
}

export function PageHelp({ pathname, info }: { pathname: string; info: Help }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  useLayoutEffect(() => {
    const element = dialog.current;
    if (element?.open) element.close();
  }, [pathname]);
  return <>
    <button type="button" className="page-help-button" aria-label={`Info: ${info.title}`} aria-haspopup="dialog"
      onClick={() => dialog.current?.showModal()}><span aria-hidden="true">i</span></button>
    {createPortal(<dialog className="page-help-dialog" ref={dialog} aria-labelledby={title}
      onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
      <div className="page-help-content">
        <header><h2 id={title}>Info: {info.title}</h2><button type="button" className="btn secondary compact" autoFocus
          onClick={() => dialog.current?.close()}>Schließen</button></header>
        <dl>{info.items.map(([label, text]) => <div key={label}><dt>{label}</dt><dd>{text}</dd></div>)}</dl>
      </div>
    </dialog>, document.body)}
  </>;
}
