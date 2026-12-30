import { useId, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode, Ref } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation } from 'react-router-dom';
import type { Series } from '../lib/model';
import { Icon } from './ui';
import './AddEntry.css';

function PickerDialog({ dialog, title, children, onClose }: {
  dialog: Ref<HTMLDialogElement>; title: string; children: ReactNode; onClose?: () => void;
}) {
  const titleId = useId();
  return <dialog ref={dialog} className="entry-popover" aria-labelledby={titleId} onClose={onClose}
    onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
    <div className="entry-popover-body">
      <header className="entry-popover-head">
        <h2 id={titleId}>{title}</h2>
        <button type="button" className="entry-popover-close" aria-label="Schließen"
          onClick={event => event.currentTarget.closest('dialog')?.close()}>×</button>
      </header>
      {children}
    </div>
  </dialog>;
}

export function AddEntry() {
  const dialog = useRef<HTMLDialogElement>(null);
  const { key: locationKey } = useLocation();
  useLayoutEffect(() => {
    const element = dialog.current;
    if (element?.open) element.close();
  }, [locationKey]);
  const close = () => dialog.current?.close();
  return <>
    <button type="button" className="btn primary site-add site-add-compact" aria-label="Hinzufügen" title="Hinzufügen" aria-haspopup="dialog"
      onClick={() => { if (dialog.current && !dialog.current.open) dialog.current.showModal(); }}><span className="site-add-disc"><Icon name="plus" size={19} /></span></button>
    {createPortal(<PickerDialog dialog={dialog} title="Hinzufügen">
      <div className="entry-options">
        <Link className="entry-option" to="/neu" onClick={close}>
          <span className="entry-option-mark"><Icon name="banknote" size={21} /></span>
          <span><strong>Neuer Schein</strong><small>Ein Exemplar im Album erfassen</small></span>
          <span aria-hidden="true">›</span>
        </Link>
        <Link className="entry-option" to="/serie/neu" onClick={close}>
          <span className="entry-option-mark"><Icon name="album" size={21} /></span>
          <span><strong>Neue Serie</strong><small>Ein Sammelziel anlegen oder Scheine zuordnen</small></span>
          <span aria-hidden="true">›</span>
        </Link>
      </div>
    </PickerDialog>, document.body)}
  </>;
}

export function EditAlbumSeries({ series, isUnassigned }: { series: Series; isUnassigned: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => {
    const element = dialog.current;
    if (open && element && !element.open) element.showModal();
  }, [open]);
  const close = () => dialog.current?.close();
  const query = new URLSearchParams({ serie: series.id });
  return <>
    <button className="btn quiet compact album-edit-button" type="button" aria-haspopup="dialog"
      aria-label={`${series.name} bearbeiten`} title="Bearbeiten" onClick={() => setOpen(true)}>
      <Icon name="edit" size={18} />
    </button>
    {open && createPortal(<PickerDialog dialog={dialog} title="Bearbeiten" onClose={() => setOpen(false)}>
      <div className="entry-options">
        <Link className="entry-option" to={`/neu?${query}`} onClick={close}>
          <span className="entry-option-mark"><Icon name="banknote" size={21} /></span>
          <span><strong>Neuer Schein</strong><small>Ein Exemplar in dieser Serie erfassen</small></span>
          <span aria-hidden="true">›</span>
        </Link>
        {!isUnassigned && <Link className="entry-option" to={`/serie/${series.id}`} onClick={close}>
          <span className="entry-option-mark"><Icon name="album" size={21} /></span>
          <span><strong>Serie bearbeiten</strong><small>Sammelziel ändern oder Scheine zuordnen</small></span>
          <span aria-hidden="true">›</span>
        </Link>}
      </div>
    </PickerDialog>, document.body)}
  </>;
}

function searchKey(value: string) {
  return value.toLocaleLowerCase('de').replace(/ß/g, 'ss').normalize('NFD').replace(/\p{M}/gu, '');
}

export function SeriesPicker({ options, value, select }: {
  options: readonly Series[]; value: string; select: (value: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const summary = useId();
  const search = useId();
  const [query, setQuery] = useState('');
  const current = options.find(row => row.id === value);
  const words = searchKey(query).trim().split(/\s+/u).filter(Boolean);
  const results = words.length ? options.filter(row => {
    const key = searchKey(`${row.name} ${row.currency} ${row.country}`);
    return words.every(word => key.includes(word));
  }) : options;
  const label = current?.name ?? (value === ':new' ? 'Neue Serie erstellen' : value === ':unassigned' ? 'Ohne Serie speichern'
    : value ? 'Serie nicht mehr verfügbar' : 'Serie auswählen …');
  function choose(next: string) {
    if (next !== value) select(next);
    dialog.current?.close();
  }
  return <div className="note-series-choice">
    <span className="entry-series-label" id={heading}>Serie *</span>
    <button type="button" className="entry-series-trigger" aria-labelledby={`${heading} ${summary}`} aria-haspopup="dialog"
      onClick={() => { setQuery(''); dialog.current?.showModal(); }}>
      <span id={summary}><strong>{label}</strong>{current && <small>{current.country} · {current.currency}</small>}</span>
      <span aria-hidden="true">⌄</span>
    </button>
    <PickerDialog dialog={dialog} title="Serie auswählen">
      <div className="entry-series-choices">
        <button type="button" className="entry-option" aria-pressed={value === ':new'} onClick={() => choose(':new')}>
          <span className="entry-option-mark"><Icon name="plus" size={19} /></span>
          <span><strong>Neue Serie erstellen</strong></span><span aria-hidden="true">{value === ':new' ? '✓' : '›'}</span>
        </button>
        <button type="button" className="entry-option" aria-pressed={value === ':unassigned'} onClick={() => choose(':unassigned')}>
          <span className="entry-option-mark"><Icon name="banknote" size={19} /></span>
          <span><strong>Ohne Serie speichern</strong></span><span aria-hidden="true">{value === ':unassigned' ? '✓' : '›'}</span>
        </button>
      </div>
      <section className="entry-series-results" aria-label="Meine Serien">
        <h3>Meine Serien</h3>
        {options.length > 0 && <>
          <label className="sr-only" htmlFor={search}>Meine Serien durchsuchen</label>
          <input id={search} type="search" placeholder="Serie, Land oder Währung suchen …" value={query}
            onChange={event => setQuery(event.currentTarget.value)}
            onKeyDown={event => { if (event.key === 'Enter') event.preventDefault(); }} />
        </>}
        {results.length ? <ul className="entry-options entry-series-list">{results.map(row => <li key={row.id}>
          <button type="button" className="entry-option entry-series-row" aria-pressed={value === row.id} onClick={() => choose(row.id)}>
            <span><strong>{row.name}</strong><small>{row.country} · {row.currency}</small></span>
            <span aria-hidden="true">{value === row.id ? '✓' : '›'}</span>
          </button>
        </li>)}</ul> : <p role="status">{options.length ? 'Keine passende Serie gefunden.' : 'Du hast noch keine Serien angelegt.'}</p>}
      </section>
    </PickerDialog>
  </div>;
}
