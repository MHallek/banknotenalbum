import { useEffect, useId, useRef, useState } from 'react';
import { catalogKinds } from '../lib/catalog';
import type { CatalogEntry } from '../lib/catalog';
import { banknoteProfile } from '../lib/catalogProfiles';
import { issueArea } from '../lib/atlas';
import { catalogCoverage, countryFacts } from '../lib/country-facts';
import type { CountryFacts as Facts } from '../lib/country-facts';
import { formatDenomination } from '../lib/model';
import { CountryFlag } from './CountryFlag';
import './CountryFacts.css';

function CatalogEdition({ entry }: { entry: CatalogEntry }) {
  const [open, setOpen] = useState(false);
  const unit = entry.code || entry.currency;
  return <details className="edition-facts" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary><strong>{entry.name}</strong><small>{entry.kind === 'historical' ? 'Historische Ausgabe' : catalogKinds[entry.kind]}</small></summary>
    {open && <div className="edition-facts-body">
      <p><a href={entry.source} target="_blank" rel="noopener noreferrer">Quelle der Ausgabe ↗</a></p>
      <ul className="edition-values" aria-label={`Katalogisierte Nennwerte: ${entry.name}`}>
        {entry.expected.map(value => {
          const profile = banknoteProfile(entry.id, value);
          return <li key={value}>
            <strong>{formatDenomination(value)} {unit}</strong>
            {profile && <>
              {Boolean(profile.issued || profile.color || profile.material) && <small>{[profile.issued, profile.color, profile.material].filter(Boolean).join(' · ')}</small>}
              {profile.front && <p><b>Vorderseite:</b> {profile.front}</p>}
              {profile.back && <p><b>Rückseite:</b> {profile.back}</p>}
              {profile.detail && <p>{profile.detail}</p>}
              <div className="edition-sources">{profile.references.map(source => <a key={source.url} href={source.url} target="_blank" rel="noopener noreferrer">{source.name} ↗</a>)}</div>
            </>}
          </li>;
        })}
      </ul>
    </div>}
  </details>;
}

export function CountryCatalogList({ facts }: { facts: Facts }) {
  return <div className="country-editions">
    {facts.currencies.map(currency => <section key={currency.label}>
      <h3>{currency.label}</h3>
      {currency.series.map(entry => <CatalogEdition key={entry.id} entry={entry} />)}
    </section>)}
    <p className="country-facts-scope">Auswahl aus dem Weltkatalog, keine vollständige Ausgabe- oder Umlaufhistorie. Nennwerte zählen je Ausgabe.</p>
  </div>;
}

export function InlineCountryCatalog({ facts }: { facts: Facts }) {
  const [open, setOpen] = useState(false);
  return <details className="country-facts-inline" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>Ausgaben &amp; Nennwerte im Weltkatalog</summary>
    {open && <CountryCatalogList facts={facts} />}
  </details>;
}

export function CountryFactsDialog({ country, close }: { country: string; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const area = issueArea(country);
  const facts = countryFacts(area.id);
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    const previous = document.activeElement;
    node.showModal();
    node.querySelector('button')?.focus();
    return () => { node.close(); if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true }); };
  }, []);
  return <dialog className="country-facts-dialog" ref={dialog} aria-labelledby={title}
    onCancel={event => { event.preventDefault(); close(); }}>
    <header><div><h2 id={title} className="country-inline"><CountryFlag country={area.label} />{area.label}</h2>
      {facts && <p>{catalogCoverage(facts)} im Weltkatalog</p>}</div>
      <button className="btn quiet compact" type="button" onClick={close} aria-label="Länderinfo schließen"><span aria-hidden="true">×</span></button>
    </header>
    {facts ? <CountryCatalogList facts={facts} /> : <p>Noch keine belegten Ausgaben für dieses Gebiet im Weltkatalog.</p>}
  </dialog>;
}
