import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { filterItems, findItem, useItemCatalog } from './item-catalog';
import { inputClass } from './operation';

/**
 * Campo do código do insumo com a lista dos códigos cadastrados (combobox). Ao focar ou digitar, abre a lista
 * filtrada pelo código ou pelo nome; setas, Enter e Esc navegam pelo teclado, e um clique escolhe. A lista tem 90 px
 * de altura: mostra dois códigos por vez (40 px cada) e rola para os outros. Um código que não está cadastrado é avisado logo abaixo,
 * quando nenhum código começa a combinar ou quando o campo perde o foco.
 */
export function ItemCodeField({
  clinicId,
  value,
  onChange,
  required = false,
  className,
}: {
  clinicId: string;
  value: string;
  onChange: (code: string) => void;
  required?: boolean;
  className?: string;
}) {
  const id = useId();
  const listId = `${id}-codigos`;
  const optionId = (index: number) => `${id}-codigo-${index}`;
  const catalog = useItemCatalog(clinicId);
  const [focused, setFocused] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const listRef = useRef<HTMLUListElement>(null);

  const matches = useMemo(() => filterItems(catalog.data ?? [], value), [catalog.data, value]);
  const exact = catalog.data ? findItem(catalog.data, value) : null;
  const showList = open && matches.length > 0;
  const unknown = catalog.isSuccess && value.trim() !== '' && !exact && (!focused || matches.length === 0);

  // A cada letra a lista volta ao primeiro código. Sem isso o encaixe da rolagem (scroll-snap) seguia o código que
  // estava visível antes, que muda de posição ao filtrar, e a lista mostrava um código do meio.
  useLayoutEffect(() => {
    if (listRef.current) listRef.current.scrollTop = 0;
  }, [value]);

  // A opção ativa (setas) fica sempre visível na lista de 90 px.
  useEffect(() => {
    if (showList && active >= 0) listRef.current?.children[active]?.scrollIntoView({ block: 'nearest' });
  }, [showList, active]);

  function choose(code: string) {
    onChange(code);
    setOpen(false);
    setActive(-1);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (matches.length === 0) return;
      event.preventDefault();
      setOpen(true);
      setActive((current) =>
        event.key === 'ArrowDown' ? Math.min(current + 1, matches.length - 1) : Math.max(current - 1, 0),
      );
    } else if (event.key === 'Enter' && showList && active >= 0) {
      event.preventDefault(); // escolhe o código em vez de enviar o formulário
      choose(matches[active].code);
    } else if (event.key === 'Escape' && showList) {
      event.preventDefault();
      setOpen(false);
      setActive(-1);
    }
  }

  return (
    <div className={className}>
      <label htmlFor={id} className="block text-sm font-medium">
        Código do insumo
      </label>
      <div className="relative">
        <input
          id={id}
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showList && active >= 0 ? optionId(active) : undefined}
          autoComplete="off"
          className={inputClass}
          value={value}
          required={required}
          placeholder="INS-0001"
          onFocus={() => {
            setFocused(true);
            setOpen(true);
          }}
          onBlur={() => {
            setFocused(false);
            setOpen(false);
            setActive(-1);
          }}
          onChange={(event) => {
            onChange(event.target.value);
            setOpen(true);
            setActive(-1);
          }}
          onKeyDown={onKeyDown}
        />
        {showList && (
          <ul
            id={listId}
            ref={listRef}
            role="listbox"
            aria-label="Códigos cadastrados"
            className="absolute inset-x-0 top-full z-10 mt-1 max-h-[90px] snap-y snap-mandatory overflow-y-auto rounded-lg bg-surface shadow-lg ring-1 ring-line"
          >
            {matches.map((item, index) => (
              <li
                key={item.id}
                id={optionId(index)}
                role="option"
                aria-selected={index === active}
                // mousedown, e não click: o campo não perde o foco antes da escolha.
                onMouseDown={(event) => {
                  event.preventDefault();
                  choose(item.code);
                }}
                className={`flex h-10 cursor-pointer snap-start items-center gap-2 px-3 text-sm ${
                  index === active ? 'bg-brand-subtle text-brand-text' : 'text-body hover:bg-surface-muted'
                }`}
              >
                <span className="shrink-0 font-semibold">{item.code}</span>
                <span className="truncate text-muted">
                  {item.name}
                  {!item.active && ' · inativo'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
      {catalog.isPending && (
        <p role="status" className="mt-1 text-sm text-muted">
          Carregando códigos cadastrados...
        </p>
      )}
      {catalog.isError && (
        <p role="alert" className="mt-1 text-sm text-danger-text">
          Não foi possível carregar os códigos cadastrados.{' '}
          <button type="button" className="underline" onClick={() => void catalog.refetch()}>
            Tentar novamente
          </button>
        </p>
      )}
      {unknown && (
        <p role="status" className="mt-1 text-sm text-danger-text">
          Nenhum insumo cadastrado com o código {value.trim()}.
        </p>
      )}
    </div>
  );
}
