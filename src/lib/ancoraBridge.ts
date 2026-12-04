/**
 * ancoraBridge.ts — ponte mínima para abrir a Âncora de qualquer lugar do app
 * (ícones na Linha Sagrada e na Bíblia, toque no push das 7h30).
 */

export type AncoraOpenSource = 'icon' | 'push';
type Listener = (source: AncoraOpenSource) => void;

const listeners = new Set<Listener>();

export function subscribeToAncoraOpen(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function openAncora(source: AncoraOpenSource = 'icon'): void {
  listeners.forEach((l) => {
    try {
      l(source);
    } catch {}
  });
}
