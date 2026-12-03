import { useCallback, useEffect, useRef, type RefObject } from 'react';

/**
 * Janela que abre no centro da tela (center-peek: `<dialog>` com showModal). O fundo por trás escurece e desfoca; a
 * janela cresce de leve ao abrir e encolhe ao fechar, com o fundo esmaecendo junto. Toda janela central usa esta
 * classe, para abrir e fechar do mesmo jeito em todas as telas. As animações estão em styles/module.css.
 */
export const centerPeekClass =
  'backdrop:bg-black/50 backdrop:backdrop-blur-sm anim-peek-in backdrop:anim-fade-in data-closing:anim-peek-out data-closing:backdrop:anim-fade-out';

/** Duração da saída (anim-peek-out em styles/module.css). */
export const CENTER_PEEK_EXIT_MS = 160;

/**
 * Fecha a janela central com a animação de saída: marca a janela (`data-closing`), espera a saída e só então chama
 * `onClose`, que tira a janela da tela. Sem isso a janela sumiria de uma vez. Com "reduzir movimento" ligado no
 * sistema, fecha na hora. Chamadas repetidas durante a saída (duplo clique, Esc) são ignoradas.
 */
export function useCenterPeekClose(ref: RefObject<HTMLDialogElement | null>, onClose: () => void): () => void {
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return useCallback(() => {
    const dialog = ref.current;
    if (!dialog || dialog.dataset.closing !== undefined) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      onClose();
      return;
    }
    dialog.dataset.closing = '';
    timer.current = window.setTimeout(onClose, CENTER_PEEK_EXIT_MS);
  }, [ref, onClose]);
}
