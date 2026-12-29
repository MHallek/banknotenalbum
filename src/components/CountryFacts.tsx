import { useEffect, useId, useRef } from 'react';
import { issueArea } from '../lib/atlas';
import { countryStory } from '../lib/country-history';
import { CountryFlag } from './CountryFlag';
import './CountryFacts.css';

export function CountryHistory({ areaId, compact = false }: { areaId: string; compact?: boolean }) {
  const story = countryStory(areaId);
  return <div className="country-history">
    <p>{story ? (compact ? story.lead : `${story.lead} ${story.body}`) : 'Für dieses Ausgabegebiet gibt es noch keine recherchierte Banknotengeschichte.'}</p>
    {!compact && story && <div className="country-history-sources" aria-label="Quellen">
      <span>Quellen:</span>{story.sources.map(({ name, url }) => <a key={url} href={url} target="_blank" rel="noopener noreferrer">{name} ↗</a>)}
    </div>}
  </div>;
}

export function CountryFactsDialog({ country, close }: { country: string; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const area = issueArea(country);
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
    <header><h2 id={title} className="country-inline"><CountryFlag country={area.label} />{area.label}</h2>
      <button className="btn quiet compact" type="button" onClick={close} aria-label="Länderinfo schließen"><span aria-hidden="true">×</span></button>
    </header>
    <CountryHistory areaId={area.id} />
  </dialog>;
}
