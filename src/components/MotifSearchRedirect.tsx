import { Navigate, useSearchParams } from 'react-router-dom';

/** Alte Links bleiben nutzbar, ohne eine eigene Galerie zu öffnen. */
export function MotifSearchRedirect({ to }: { to: string }) {
  const [params] = useSearchParams();
  const query = (params.get('suche') ?? '').trim().slice(0, 120);
  return <Navigate to={{ pathname: to, search: query ? `?${new URLSearchParams({ suche: query })}` : '' }} replace />;
}
