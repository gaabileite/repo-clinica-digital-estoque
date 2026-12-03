import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type PropsWithChildren,
} from 'react';
import { X } from 'lucide-react';
import { centerPeekClass, useCenterPeekClose } from '@/components/ui';

/** Fecha a janela aberta com a animação de saída; os botões de cancelar dentro dela usam isto. */
const CloseDialogContext = createContext<() => void>(() => {});

/** Botão de cancelar dentro de uma CatalogDialog: fecha a janela com a mesma animação do X e do Esc. */
export function CatalogDialogClose({ onClick, ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  const close = useContext(CloseDialogContext);
  return (
    <button
      type="button"
      {...props}
      onClick={(event) => {
        onClick?.(event);
        close();
      }}
    />
  );
}

export const catalogInputClass =
  'min-h-11 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-body disabled:opacity-60';
export const catalogButtonClass =
  'min-h-11 rounded-lg border border-line bg-surface px-4 py-2 text-sm font-medium text-heading hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50';
/** Ação que tira algo de uso (inativar): contorno vermelho, longe do botão de salvar. */
export const catalogDangerClass =
  'min-h-11 rounded-lg border border-danger-line bg-surface px-4 py-2 text-sm font-medium text-danger-text hover:bg-danger-subtle disabled:cursor-not-allowed disabled:opacity-50';
export const catalogPrimaryClass =
  'min-h-11 rounded-lg border border-brand-primary bg-brand-primary px-4 py-2 text-sm font-semibold text-on-brand hover:bg-brand-primary-hover disabled:cursor-not-allowed disabled:opacity-50';

export function CatalogDialog({
  title,
  busy = false,
  onClose,
  children,
}: PropsWithChildren<{
  title: string;
  busy?: boolean;
  onClose: () => void;
}>) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [opener] = useState(() => (document.activeElement instanceof HTMLElement ? document.activeElement : null));
  const close = useCenterPeekClose(ref, onClose);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => {
      dialog?.close();
      if (opener?.isConnected) opener.focus();
    };
  }, [opener]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-busy={busy}
      className={`m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto rounded-2xl border border-line bg-surface p-0 text-body shadow-xl ${centerPeekClass}`}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) close();
      }}
      onClick={(event) => {
        if (event.target !== event.currentTarget || busy) return;
        const rect = event.currentTarget.getBoundingClientRect();
        if (
          event.clientX < rect.left ||
          event.clientX > rect.right ||
          event.clientY < rect.top ||
          event.clientY > rect.bottom
        )
          close();
      }}
    >
      <div className="flex items-center justify-between gap-4 border-b border-line px-5 py-4 sm:px-6">
        <h2 id={titleId} className="text-xl font-bold text-heading">
          {title}
        </h2>
        <button type="button" aria-label="Fechar" disabled={busy} className={catalogButtonClass} onClick={close}>
          <X size={18} aria-hidden="true" />
        </button>
      </div>
      <CloseDialogContext.Provider value={close}>{children}</CloseDialogContext.Provider>
    </dialog>
  );
}
