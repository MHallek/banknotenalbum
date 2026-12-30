import { useEffect, useId, useRef } from 'react';
import type { PointerEvent } from 'react';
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

export function CountryFactsDialog({ country, areaId, close }: { country: string; areaId?: string; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const outside = useRef<number | null>(null);
  const backdropClick = useRef(false);
  function isBackdrop(event: PointerEvent<HTMLDialogElement>) {
    if (event.target !== event.currentTarget) return false;
    const box = event.currentTarget.getBoundingClientRect();
    return event.clientX < box.left || event.clientX >= box.right || event.clientY < box.top || event.clientY >= box.bottom;
  }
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
    onPointerDown={event => { if (event.isPrimary) { backdropClick.current = false; outside.current = event.button === 0 && isBackdrop(event) ? event.pointerId : null; } }}
    onPointerCancel={event => { if (event.pointerId === outside.current) outside.current = null; }}
    onPointerUp={event => {
      if (event.pointerId !== outside.current) return;
      outside.current = null;
      backdropClick.current = isBackdrop(event);
    }}
    onClick={event => {
      const dismiss = backdropClick.current && event.target === event.currentTarget;
      backdropClick.current = false;
      if (dismiss) { event.stopPropagation(); close(); }
    }}
    onCancel={event => { event.preventDefault(); close(); }}>
    <header><h2 id={title} className="country-inline"><CountryFlag country={area.label} />{area.label}</h2>
      <button className="btn quiet compact" type="button" onClick={close} aria-label="Länderinfo schließen"><span aria-hidden="true">×</span></button>
    </header>
    <CountryHistory areaId={areaId ?? area.id} />
  </dialog>;
}
