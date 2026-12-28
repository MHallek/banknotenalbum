import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { errorText, readPhotos } from './db';
import type { Photos } from './model';

export const PhotoRevision = createContext(0);
export const AlbumViewer = createContext<{ owner: string; path: string } | null>(null);
export function useAlbumViewer() { return useContext(AlbumViewer); }
export function usePhotos(noteId?: string) {
  const revision = useContext(PhotoRevision);
  const viewerTarget = useAlbumViewer()?.owner;
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ id: string; revision: number; viewerTarget?: string; attempt: number; photos?: Photos | null; error?: string }>();
  useEffect(() => {
    if (!noteId) return;
    const controller = new AbortController();
    const identity = { id: noteId, revision, viewerTarget, attempt };
    void readPhotos(noteId, controller.signal, viewerTarget).then(
      photos => { if (!controller.signal.aborted) setResult({ ...identity, photos }); },
      error => { if (!controller.signal.aborted) setResult({ ...identity, error: errorText(error) }); },
    );
    return () => controller.abort();
  }, [noteId, revision, viewerTarget, attempt]);
  const matching = result?.id === noteId && result?.revision === revision && result?.viewerTarget === viewerTarget && result?.attempt === attempt ? result : undefined;
  return { photos: matching?.photos, error: matching?.error ?? '', retry: () => setAttempt(value => value + 1) };
}

export function useThumbnail() {
  const ref = useRef<HTMLButtonElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    if (!window.IntersectionObserver) { setVisible(true); return; }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { setVisible(true); observer.disconnect(); }
    }, { rootMargin: '180px' });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return { ref, visible };
}
