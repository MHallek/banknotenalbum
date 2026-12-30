import { issueArea } from '../lib/atlas';
import { countryLetter } from '../lib/model';
import type { CountryGroup } from '../lib/model';
import { CountryFlag } from './CountryFlag';
import { Icon } from './ui';

export function CountryIndex({ countries, letter, country, territory, selectLetter, selectCountry }: {
  countries: readonly CountryGroup[]; letter: string; country: string; territory?: string;
  selectLetter: (letter: string) => void; selectCountry: (country: string) => void;
}) {
  const initials = new Set(countries.map(row => countryLetter(row.label)));
  const letters = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ', ...(initials.has('#') ? ['#'] : [])];
  const shown = letter ? countries.filter(row => countryLetter(row.label) === letter) : countries;
  return <aside className="country-index panel" aria-label="Länderfilter">
    <h2>Länder A–Z</h2>
    <button className="country-button" type="button" aria-pressed={!country && !letter && !territory} onClick={() => selectLetter('')}>Alle Länder <span>{countries.length}</span></button>
    <div className="alphabet" role="group" aria-label="Anfangsbuchstaben">
      {letters.map(key => <button type="button" key={key} disabled={!initials.has(key)} aria-pressed={key === letter}
        aria-label={key === '#' ? 'Andere Anfangszeichen' : `Buchstabe ${key}`}
        onClick={() => selectLetter(key === letter ? '' : key)}>{key}</button>)}
    </div>
    {shown.length > 0 && <ul className="country-list">
      {shown.map(row => {
        const selected = row.key === country || Boolean(territory && issueArea(row.label).id === territory);
        return <li key={row.key}><button className="country-button" type="button" onClick={() => selectCountry(selected ? '' : row.key)}
          aria-pressed={selected}><span className="country-index-name"><CountryFlag country={row.label} />{row.label}</span><Icon name="arrow" size={15} /></button></li>;
      })}
    </ul>}
  </aside>;
}
