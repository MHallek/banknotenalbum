import { Link } from 'react-router-dom';
import { BackLink, Icon } from './ui';
import './AddEntry.css';

export function AddEntry() {
  return <section className="add-entry" aria-labelledby="add-entry-title">
    <BackLink />
    <h1 id="add-entry-title">Was möchtest du hinzufügen?</h1>
    <div className="add-entry-grid">
      <Link className="add-entry-card" to="/serie/neu">
        <span className="add-entry-icon"><Icon name="album" size={25} /></span>
        <span><strong>Neue Serie</strong><small>Sammelziel festlegen oder vorhandene Scheine einsortieren.</small></span>
        <Icon name="arrow" size={18} />
      </Link>
      <Link className="add-entry-card" to="/neu">
        <span className="add-entry-icon"><Icon name="banknote" size={25} /></span>
        <span><strong>Neuer Schein</strong><small>Ein Exemplar erfassen – mit oder ohne Serie.</small></span>
        <Icon name="arrow" size={18} />
      </Link>
    </div>
  </section>;
}
