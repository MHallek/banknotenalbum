import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import {
  Link,
  NavLink,
  Route,
  Routes,
  useLocation,
  useParams,
} from "react-router-dom";
import { AccountError, accountCall } from "../lib/account";
import { readOnlyAlbum } from "../lib/db";
import type { AlbumData } from "../lib/db";
import { AlbumViewer } from "../lib/usePhotos";
import { groupCollection } from "../lib/model";
import { collectionSeries } from "../lib/series-assignment";
import { supabase } from "../lib/supabase";
import { Album } from "./Album";
import { Atlas } from "./Atlas";
import { TimeMachine } from "./TimeMachine";
import { Statistics, StatisticsStatus } from "./Statistics";
import { ErrorMessage, Field } from "./ui";
import "./AdminTable.css";

const root = "/verwaltung";
const date = new Intl.DateTimeFormat("de-DE", {
  dateStyle: "medium",
  timeStyle: "short",
});
const states = {
  online: "Aktiv",
  offline: "Offline",
  blocked: "Gesperrt",
  pending: "Unbestätigt",
  deleting: "Löschung offen",
};
type Person = {
  id: string;
  name: string;
  email: string;
  role: "user" | "admin";
  created_at: string;
  seen: string | null;
  status: keyof typeof states;
  notes: number;
  series: number;
};
type ListResult = { total: number; rows: Person[] };
type Audit = {
  id: number;
  logged_at: string;
  actor_id: string;
  target_id: string | null;
  action: string;
};
function NotFound() {
  return (
    <section className="panel content-panel">
      <h1>Seite nicht gefunden</h1>
      <Link to="/">Zum Album</Link>
    </section>
  );
}
function friendly(err: unknown) {
  return err instanceof AccountError
    ? err.message
    : "Aktion nicht abgeschlossen. Bitte erneut versuchen.";
}
function AdminMfa({ refresh }: { refresh: () => void }) {
  const [factorId, setFactor] = useState("");
  const [secret, setSecret] = useState("");
  const [qr, setQr] = useState("");
  const [needsSetup, setNeedsSetup] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function prepare() {
    if (!supabase || busy) return;
    setBusy(true);
    setError("");
    try {
      const list = await supabase.auth.mfa.listFactors();
      if (list.error) throw list.error;
      if (list.data.totp[0]) {
        setFactor(list.data.totp[0].id);
        return;
      }
      const setup = await supabase.auth.mfa.enroll({
        factorType: "totp",
        issuer: "Banknotenalbum",
      });
      if (setup.error) throw setup.error;
      setFactor(setup.data.id);
      setSecret(setup.data.totp.secret);
      setNeedsSetup(true);
      if (setup.data.totp.qr_code.startsWith("data:image/svg+xml"))
        setQr(setup.data.totp.qr_code);
    } catch {
      setError(
        "Der zweite Faktor konnte nicht vorbereitet werden. Prüfe die TOTP-Einstellungen in Supabase.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function confirm(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!supabase || busy || !factorId) return;
    const code = String(new FormData(e.currentTarget).get("code") ?? "").trim();
    setBusy(true);
    setError("");
    try {
      const result = await supabase.auth.mfa.challengeAndVerify({
        factorId,
        code,
      });
      if (result.error) throw result.error;
      setSecret("");
      setQr("");
      refresh();
    } catch {
      setError(
        "Der Code ist falsch oder abgelaufen. Öffne deine Authenticator-App und versuche es erneut.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel content-panel account-form">
      <p className="account-eyebrow">ADMINISTRATION</p>
      <h1>Zweiten Faktor bestätigen</h1>
      <p className="muted">
        Für die Nutzerverwaltung benötigst du einen zeitbasierten Code (TOTP)
        aus deiner Authenticator-App.
      </p>
      {!factorId ? (
        <button
          className="btn primary"
          disabled={busy}
          onClick={() => void prepare()}
        >
          Authenticator verwenden oder einrichten
        </button>
      ) : (
        <form onSubmit={confirm}>
          <fieldset disabled={busy}>
            {needsSetup && secret && (
              <div className="account-notice">
                {qr && (
                  <img
                    className="admin-mfa-qr"
                    width={144}
                    height={144}
                    src={qr}
                    alt="QR-Code für deine Authenticator-App"
                  />
                )}
                <details open={!qr}>
                  <summary>Einrichtungsschlüssel anzeigen</summary>
                  <p>
                    Wähle in deiner Authenticator-App „Einrichtungsschlüssel
                    eingeben“ (zeitbasiert). Teile diesen Schlüssel nicht.
                  </p>
                  <code className="admin-mfa-code">{secret}</code>
                </details>
              </div>
            )}
            <Field label="Sechsstelliger Code">
              <input
                name="code"
                pattern="[0-9]{6}"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                required
              />
            </Field>
            <button className="btn primary">Verifizieren</button>
          </fieldset>
        </form>
      )}
      <ErrorMessage text={error} />
    </section>
  );
}

const icons = {
  check: "m5 12 4 4L19 6",
  lock: "M7 11V7a5 5 0 0 1 10 0v4M5 11h14v10H5z",
  unlock: "M7 11V7a5 5 0 0 1 9.7-1.6M5 11h14v10H5z",
  eye: "M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12Z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
  trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 10v7m4-7v7",
};
function Mark({ kind }: { kind: keyof typeof icons }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="17"
      height="17"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={icons[kind]} />
    </svg>
  );
}
type EditKind = "name" | "email";
function InlineEdit({
  kind,
  person,
  reload,
  done,
}: {
  kind: EditKind;
  person: Person;
  reload: () => void;
  done: (text: string) => void;
}) {
  const original = person[kind] ?? "";
  const label = kind === "email" ? "E-Mail" : "Anzeigename";
  const [editing, show] = useState(false);
  const [draft, setDraft] = useState(original);
  const [saved, setSaved] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const inFlight = useRef(false);
  const errorId = useId();
  const shown = kind === "name" ? (saved ?? original) : original;
  const editable =
    person.role === "user" &&
    person.status !== "deleting" &&
    (kind === "name" ||
      (person.status !== "pending" &&
        person.status !== "blocked" &&
        Boolean(original)));
  useEffect(() => {
    setSaved(undefined);
  }, [original]);
  useEffect(() => {
    if (editing) {
      input.current?.focus();
      input.current?.select();
    }
  }, [editing]);
  function finish(restoreFocus: boolean) {
    show(false);
    if (restoreFocus) requestAnimationFrame(() => trigger.current?.focus());
  }
  async function save(restoreFocus = false) {
    if (inFlight.current) return;
    const value = kind === "email" ? draft.trim().toLowerCase() : draft.trim();
    if (value === (kind === "email" ? original.toLowerCase() : shown)) {
      finish(restoreFocus);
      return;
    }
    if (
      !value ||
      !input.current?.checkValidity() ||
      (kind === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))
    ) {
      setError(
        kind === "email" ? "Ungültige E-Mail-Adresse." : "Gib einen Namen ein.",
      );
      return;
    }
    inFlight.current = true;
    setBusy(true);
    setError("");
    done("");
    try {
      await accountCall({
        action: kind === "name" ? "rename" : "email-send",
        target: person.id,
        value,
      });
      if (kind === "name") {
        setSaved(value);
        reload();
      }
      done(
        kind === "name"
          ? "Anzeigename gespeichert."
          : "Bestätigung an die neue Adresse gesendet. Bis dahin gilt die bisherige Adresse.",
      );
      finish(restoreFocus);
    } catch (err) {
      setError(friendly(err));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }
  if (!editable)
    return <span className="admin-identity">{original || "–"}</span>;
  if (!editing)
    return (
      <button
        ref={trigger}
        type="button"
        className="admin-inline-trigger"
        title={`${label} bearbeiten`}
        aria-label={`${label} bearbeiten: ${shown || "Nicht gesetzt"}`}
        onClick={() => {
          setDraft(shown);
          setError("");
          show(true);
        }}
      >
        {shown || "–"}
      </button>
    );
  return (
    <div
      className="admin-inline-edit"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) void save();
      }}
    >
      <div className="admin-inline-controls">
        <input
          ref={input}
          type={kind === "email" ? "email" : "text"}
          aria-label={label}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          maxLength={kind === "email" ? 254 : 80}
          autoComplete="off"
          required
          value={draft}
          readOnly={busy}
          onChange={(e) => {
            setDraft(e.target.value);
            setError("");
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void save(true);
            } else if (e.key === "Escape" && !inFlight.current) {
              e.preventDefault();
              finish(true);
            }
          }}
        />
        <button
          className="admin-icon admin-icon-save"
          type="button"
          disabled={busy}
          aria-label={`${label} bestätigen`}
          title={`${label} bestätigen`}
          onPointerDown={(e) => e.preventDefault()}
          onClick={() => void save(true)}
        >
          <Mark kind="check" />
        </button>
      </div>
      {error && (
        <small className="admin-inline-error" id={errorId} role="alert">
          {error}
        </small>
      )}
    </div>
  );
}

type Action = "block" | "unblock" | "delete";
const actionLabel: Record<Action, string> = {
  block: "Konto sperren",
  unblock: "Konto entsperren",
  delete: "Konto löschen",
};
function PersonActions({
  person,
  ownId,
  reload,
  done,
}: {
  person: Person;
  ownId: string;
  reload: () => void;
  done: (text: string) => void;
}) {
  const [action, setAction] = useState<Action>("block");
  const [busy, setBusy] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const [error, setError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const inFlight = useRef(false);
  const titleId = useId();
  const album = person.id !== ownId && (
    <Link
      to={`${root}/sammlung/${encodeURIComponent(person.id)}`}
      className="admin-icon admin-icon-view"
      title="Sammlung ansehen"
      aria-label={`Sammlung ansehen: ${person.name}`}
    >
      <Mark kind="eye" />
    </Link>
  );
  if (person.role === "admin")
    return (
      <div className="admin-row-tools">
        {album}
        <span className="muted admin-protected">Geschützt</span>
      </div>
    );
  const toggle = person.status === "blocked" ? "unblock" : "block";
  function open(chosen: Action) {
    setAction(chosen);
    setError("");
    setConfirmText("");
    dialog.current?.showModal();
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    const confirm = new FormData(event.currentTarget).get("confirm");
    if (action === "delete" && confirm !== "LÖSCHEN") return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    done("");
    try {
      const result = await accountCall<{ auditPending?: boolean }>({
        action,
        target: person.id,
        confirm,
      });
      done(
        result.auditPending
          ? "Aktion abgeschlossen; Protokolleintrag konnte nicht bestätigt werden."
          : action === "delete"
            ? "Konto dauerhaft gelöscht."
            : action === "block"
              ? "Konto gesperrt."
              : "Konto entsperrt.",
      );
      dialog.current?.close();
      reload();
    } catch (err) {
      setError(friendly(err));
      if (
        action === "delete" &&
        err instanceof AccountError &&
        err.status === 503
      )
        reload();
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }
  return (
    <div className="admin-row-tools">
      {album}
      {person.status !== "deleting" && (
        <button
          type="button"
          className="admin-icon admin-icon-block"
          title={actionLabel[toggle]}
          aria-label={`${actionLabel[toggle]}: ${person.name}`}
          onClick={() => open(toggle)}
        >
          <Mark kind={toggle === "unblock" ? "unlock" : "lock"} />
        </button>
      )}
      <button
        type="button"
        className="admin-icon admin-icon-delete"
        title={actionLabel.delete}
        aria-label={`${actionLabel.delete}: ${person.name}`}
        onClick={() => open("delete")}
      >
        <Mark kind="trash" />
      </button>
      <dialog
        ref={dialog}
        className="admin-confirm-dialog panel"
        aria-labelledby={titleId}
        onCancel={(e) => {
          if (inFlight.current) e.preventDefault();
        }}
      >
        <form className="account-form" onSubmit={submit}>
          <h2 id={titleId}>{actionLabel[action]}?</h2>
          <p className="admin-confirm-person">
            <strong>{person.name}</strong>
            <span className="muted">{person.email}</span>
          </p>
          <p className="muted">
            {action === "delete"
              ? "Konto, Sammlung und Fotos werden dauerhaft gelöscht."
              : action === "block"
                ? "Der Zugriff wird gesperrt. Sammlung und Fotos bleiben erhalten."
                : "Das Konto kann sich wieder anmelden."}
          </p>
          {action === "delete" && (
            <Field label="Zur Bestätigung LÖSCHEN eingeben">
              <input
                name="confirm"
                autoComplete="off"
                pattern="LÖSCHEN"
                required
                disabled={busy}
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
              />
            </Field>
          )}
          <ErrorMessage text={error} />
          <div className="admin-confirm-actions">
            <button
              type="button"
              autoFocus
              className="btn secondary compact"
              disabled={busy}
              onClick={() => dialog.current?.close()}
            >
              Abbrechen
            </button>
            <button
              className={`btn compact ${action === "delete" ? "danger" : "primary"}`}
              disabled={
                busy || (action === "delete" && confirmText !== "LÖSCHEN")
              }
            >
              {busy ? "Bitte warten …" : actionLabel[action]}
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}

function AdminList({ ownId }: { ownId: string }) {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState({
    search: "",
    role: "",
    status: "",
    sort: "new",
  });
  const [page, setPage] = useState(0);
  const [rev, setRev] = useState(0);
  const [list, setList] = useState<ListResult>();
  const [error, setError] = useState("");
  const [missing, setMissing] = useState(false);
  const [notice, setNotice] = useState("");
  const [inviteNotice, setInviteNotice] = useState("");
  const [inviting, setInviting] = useState(false);
  const [audit, setAudit] = useState<Audit[] | null>(null);
  const reload = () => setRev((n) => n + 1);
  useEffect(() => {
    const controller = new AbortController();
    setError("");
    void accountCall<ListResult>(
      { action: "list", ...query, page },
      controller.signal,
    ).then(
      (value) => {
        if (!controller.signal.aborted) {
          if (page > 0 && page * 25 >= value.total)
            setPage(Math.max(0, Math.ceil(value.total / 25) - 1));
          else setList(value);
        }
      },
      (err) => {
        if (controller.signal.aborted) return;
        if (err instanceof AccountError && err.status === 404) {
          setMissing(true);
          setAudit(null);
        } else {
          setList(undefined);
          setError(friendly(err));
        }
      },
    );
    return () => controller.abort();
  }, [query, page, rev]);
  async function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inviting) return;
    const form = event.currentTarget;
    setInviting(true);
    setInviteNotice("");
    try {
      const result = await accountCall<{ auditPending?: boolean }>({
        action: "invite",
        value: new FormData(form).get("email"),
      });
      form.reset();
      setInviteNotice(
        result.auditPending
          ? "Einladung ausgelöst; Protokolleintrag konnte nicht bestätigt werden."
          : "Einladung angefordert.",
      );
      reload();
    } catch (err) {
      setInviteNotice(friendly(err));
    } finally {
      setInviting(false);
    }
  }
  if (missing) return <NotFound />;
  return (
    <section className="admin-layout" aria-labelledby="admin-title">
      <header className="admin-header">
        <div>
          <p className="account-eyebrow">ADMINISTRATION</p>
          <h1 id="admin-title">Nutzerverwaltung</h1>
        </div>
        <button
          className="btn secondary compact"
          type="button"
          onClick={reload}
        >
          Aktualisieren
        </button>
      </header>
      {notice && (
        <p role="status" className="account-notice">
          {notice}
        </p>
      )}
      <form
        className="panel content-panel"
        aria-label="Nutzer filtern"
        onSubmit={(e) => {
          e.preventDefault();
          setQuery((q) => ({ ...q, search: search.trim() }));
          setPage(0);
        }}
      >
        <div className="admin-filter-grid">
          <Field label="Name oder E-Mail">
            <input
              type="search"
              maxLength={150}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </Field>
          <Field label="Rolle">
            <select
              value={query.role}
              onChange={(e) => {
                setPage(0);
                setQuery({ ...query, role: e.target.value });
              }}
            >
              <option value="">Alle</option>
              <option value="user">Nutzer</option>
              <option value="admin">Admin</option>
            </select>
          </Field>
          <Field label="Status">
            <select
              value={query.status}
              onChange={(e) => {
                setPage(0);
                setQuery({ ...query, status: e.target.value });
              }}
            >
              <option value="">Alle</option>
              {Object.entries(states).map(([id, label]) => (
                <option value={id} key={id}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Sortierung">
            <select
              value={query.sort}
              onChange={(e) => {
                setPage(0);
                setQuery({ ...query, sort: e.target.value });
              }}
            >
              <option value="new">Neueste zuerst</option>
              <option value="name">Name A–Z</option>
              <option value="seen">Letzte Aktivität</option>
            </select>
          </Field>
        </div>
        <button className="btn secondary compact">Suchen</button>
      </form>
      <ErrorMessage text={error} />
      {!list && !error && <p role="status">Nutzer werden geladen …</p>}
      {list && (
        <>
          <p className="muted" role="status">
            {list.total} {list.total === 1 ? "Konto" : "Konten"}
          </p>
          <div className="panel admin-table-box">
            <table
              className="admin-table"
              role="table"
              aria-label="Nutzerkonten"
            >
              <thead role="rowgroup">
                <tr role="row">
                  <th scope="col" role="columnheader">
                    Username
                  </th>
                  <th scope="col" role="columnheader">
                    E-Mail
                  </th>
                  <th scope="col" role="columnheader">
                    Rolle
                  </th>
                  <th scope="col" role="columnheader">
                    Status
                  </th>
                  <th scope="col" role="columnheader">
                    Registriert
                  </th>
                  <th scope="col" role="columnheader">
                    Sammlung
                  </th>
                  <th scope="col" role="columnheader">
                    <span className="sr-only">Kontoverwaltung</span>
                  </th>
                </tr>
              </thead>
              <tbody role="rowgroup">
                {list.rows.map((row) => (
                  <tr role="row" key={row.id}>
                    <th scope="row" role="rowheader" className="admin-col-name">
                      <InlineEdit
                        kind="name"
                        person={row}
                        reload={reload}
                        done={setNotice}
                      />
                    </th>
                    <td role="cell" className="admin-col-mail">
                      <InlineEdit
                        kind="email"
                        person={row}
                        reload={reload}
                        done={setNotice}
                      />
                    </td>
                    <td role="cell" className="admin-col-role">
                      <span className="admin-role" data-role={row.role}>
                        {row.role === "admin" ? "Admin" : "Nutzer"}
                      </span>
                    </td>
                    <td role="cell" className="admin-col-state">
                      <span className="admin-badge" data-state={row.status}>
                        {states[row.status]}
                      </span>
                      {row.seen && (
                        <time dateTime={row.seen} title="Letzte Aktivität">
                          {date.format(new Date(row.seen))}
                        </time>
                      )}
                    </td>
                    <td role="cell" className="admin-col-created">
                      <time dateTime={row.created_at}>
                        {date.format(new Date(row.created_at))}
                      </time>
                    </td>
                    <td role="cell" className="admin-col-album">
                      <span>
                        {row.notes} Scheine · {row.series} Serien
                      </span>
                    </td>
                    <td role="cell" className="admin-col-tools">
                      <PersonActions
                        person={row}
                        ownId={ownId}
                        reload={reload}
                        done={setNotice}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!list.rows.length && (
              <p className="admin-empty muted">Keine passenden Konten.</p>
            )}
          </div>
          {list.total > 25 && (
            <nav
              className="admin-toolbar admin-pagination"
              aria-label="Seiten der Nutzerliste"
            >
              <button
                className="btn secondary compact"
                disabled={!page}
                onClick={() => setPage((n) => n - 1)}
              >
                Zurück
              </button>
              <span>
                Seite {page + 1} / {Math.ceil(list.total / 25)}
              </span>
              <button
                className="btn secondary compact"
                disabled={(page + 1) * 25 >= list.total}
                onClick={() => setPage((n) => n + 1)}
              >
                Weiter
              </button>
            </nav>
          )}
        </>
      )}
      <section
        className="panel content-panel admin-invite"
        aria-labelledby="admin-invite-title"
      >
        <h2 id="admin-invite-title">Nutzer einladen</h2>
        <form onSubmit={invite}>
          <fieldset disabled={inviting} className="admin-invite-line">
            <label className="sr-only" htmlFor="admin-invite-email">
              E-Mail-Adresse
            </label>
            <input
              id="admin-invite-email"
              name="email"
              placeholder="E-Mail-Adresse"
              type="email"
              maxLength={254}
              required
            />
            <button className="btn primary compact">
              {inviting ? "Wird gesendet …" : "Einladung senden"}
            </button>
          </fieldset>
        </form>
        {inviteNotice && (
          <p className="admin-invite-notice muted" role="status">
            {inviteNotice}
          </p>
        )}
      </section>
      <details
        className="panel content-panel"
        onToggle={(e) => {
          if (!e.currentTarget.open) {
            setAudit(null);
            return;
          }
          void accountCall<Audit[]>({ action: "audit" }).then(setAudit, (err) =>
            setNotice(friendly(err)),
          );
        }}
      >
        <summary>Admin-Protokoll · letzte 100 Einträge</summary>
        {audit &&
          (audit.length ? (
            <ul className="admin-audit">
              {audit.map((item) => (
                <li key={item.id}>
                  <strong>{item.action}</strong> ·{" "}
                  {date.format(new Date(item.logged_at))}
                  <br />
                  <small>
                    {item.actor_id === "00000000-0000-0000-0000-000000000000"
                      ? "SQL Editor"
                      : item.actor_id}{" "}
                    → {item.target_id ?? "–"}
                  </small>
                </li>
              ))}
            </ul>
          ) : (
            <p>Keine Aktionen protokolliert.</p>
          ))}
      </details>
    </section>
  );
}

function CollectionReader({ target }: { target: string }) {
  const [data, setData] = useState<{
    album: AlbumData;
    name: string;
    loadedAt: number;
  }>();
  const [error, setError] = useState("");
  const [missing, setMissing] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const { pathname } = useLocation();
  const path = `${root}/sammlung/${target}`;
  const stats =
    pathname === `${path}/statistik` || pathname === `${path}/statistik/`;
  const viewer = useMemo(() => ({ owner: target, path }), [target, path]);
  const countries = useMemo(
    () =>
      data
        ? groupCollection(
            collectionSeries(data.album.series, data.album.notes),
            data.album.notes,
          )
        : [],
    [data],
  );
  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const { name } = await accountCall<{ name: string }>(
          { action: "view", target },
          controller.signal,
        );
        const album = await readOnlyAlbum(target);
        if (!controller.signal.aborted)
          setData({ album, name, loadedAt: Date.now() });
      } catch (err) {
        if (!controller.signal.aborted) {
          if (err instanceof AccountError && err.status === 404)
            setMissing(true);
          else setError(friendly(err));
        }
      }
    })();
    return () => controller.abort();
  }, [target, attempt]);
  if (missing) return <NotFound />;
  if (error)
    return stats ? (
      <StatisticsStatus
        error
        retry={() => {
          setError("");
          setAttempt((n) => n + 1);
        }}
      />
    ) : (
      <ErrorMessage text={error} />
    );
  if (!data)
    return stats ? (
      <StatisticsStatus />
    ) : (
      <p role="status">Sammlung wird geladen …</p>
    );
  return (
    <section className="admin-layout">
      <Link to={root}>← Zur Nutzerverwaltung</Link>
      <div className="admin-readonly" role="status">
        <strong>Nur-Lese-Ansicht als Admin</strong>
        <span>{data.name}</span>
      </div>
      <nav className="admin-view-nav" aria-label="Sammlung in der Leseansicht">
        <NavLink className="btn secondary compact" to={path} end>
          Album
        </NavLink>
        <NavLink className="btn secondary compact" to={`${path}/karte`}>
          Karte
        </NavLink>
        <NavLink className="btn secondary compact" to={`${path}/statistik`}>
          Statistik
        </NavLink>
        <NavLink className="btn secondary compact" to={`${path}/zeitmaschine`}>
          Zeitmaschine
        </NavLink>
        <NavLink className="btn secondary compact" to={`${path}/backup`}>
          Backup-Übersicht
        </NavLink>
      </nav>
      <AlbumViewer.Provider value={viewer}>
        <Routes>
          <Route
            index
            element={
              <Album
                countries={countries}
                onboarded
                photoRefs={data.album.photoRefs}
              />
            }
          />
          <Route path="karte" element={<Atlas countries={countries} />} />
          <Route
            path="statistik"
            element={
              <Statistics
                countries={countries}
                loadedAt={data.loadedAt}
                photoRefs={data.album.photoRefs}
              />
            }
          />
          <Route
            path="zeitmaschine"
            element={
              <TimeMachine
                series={data.album.series}
                notes={data.album.notes}
              />
            }
          />
          <Route
            path="backup"
            element={
              <section className="panel content-panel">
                <h2>Backup-Übersicht</h2>
                <p>
                  {data.album.series.length} Serien · {data.album.notes.length}{" "}
                  aktive Scheine · {data.album.photoRefs.length} Fotoseiten
                  (einschließlich Papierkorb)
                </p>
                <p className="muted">
                  JSON-Backups sind private Downloads der jeweiligen Person.
                  Hier kannst du nichts importieren oder überschreiben.
                </p>
              </section>
            }
          />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </AlbumViewer.Provider>
    </section>
  );
}
function ReaderRoute() {
  const { id } = useParams();
  return id ? <CollectionReader key={id} target={id} /> : <NotFound />;
}
export default function Admin({
  access,
  refresh,
  ownId,
}: {
  access: "locked" | "open";
  refresh: () => void;
  ownId: string;
}) {
  if (access === "locked") return <AdminMfa refresh={refresh} />;
  return (
    <Routes>
      <Route index element={<AdminList ownId={ownId} />} />
      <Route path="sammlung/:id/*" element={<ReaderRoute />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
