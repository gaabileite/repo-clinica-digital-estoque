import { queryOptions, useQuery } from '@tanstack/react-query';
import { itemsControllerList } from '@/lib/api-client';
import type { CatalogItemDto } from '@/lib/api-client/models';

/** Páginas no máximo: 200 insumos por página cobrem 10 mil insumos; o limite só impede um laço sem fim. */
const MAX_PAGES = 50;

/**
 * Todos os insumos cadastrados da clínica (ativos e inativos), em ordem de código. Uma consulta só, compartilhada pela
 * lista de códigos do campo e pela identificação do insumo nas telas de saída, devolução e entrada. Antes, cada letra
 * digitada no código consultava a API.
 */
export const itemCatalogQuery = (clinicId: string) =>
  queryOptions({
    queryKey: ['stock', 'item-catalog', clinicId],
    retry: false,
    staleTime: 30_000,
    queryFn: async ({ signal }) => {
      const items: CatalogItemDto[] = [];
      let cursor: string | undefined;
      for (let page = 0; page < MAX_PAGES; page += 1) {
        const response = await itemsControllerList(clinicId, { active: 'all', limit: 200, cursor }, { signal });
        items.push(...response.data.data);
        cursor = response.data.page.nextCursor ?? undefined;
        if (!cursor) break;
      }
      return items.sort((a, b) => a.code.localeCompare(b.code, 'pt-BR', { numeric: true }));
    },
  });

export function useItemCatalog(clinicId: string) {
  return useQuery(itemCatalogQuery(clinicId));
}

/** Código como a API guarda: sem espaços nas pontas e em maiúsculas. */
export const normalizeCode = (code: string) => code.trim().toUpperCase();

/** O insumo com exatamente este código (sem diferença de maiúsculas), ou nulo. */
export function findItem(items: CatalogItemDto[], rawCode: string): CatalogItemDto | null {
  const code = normalizeCode(rawCode);
  return items.find((item) => item.code === code) ?? null;
}

/** Texto para comparar sem diferença de maiúsculas nem de acentos. */
const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/**
 * Insumos da lista de códigos para o que foi digitado: o código ou o nome contém o texto. Os que começam pelo texto
 * vêm primeiro. Sem texto, todos.
 */
export function filterItems(items: CatalogItemDto[], typed: string): CatalogItemDto[] {
  const text = plain(typed.trim());
  if (!text) return items;
  const matches = items.filter((item) => plain(item.code).includes(text) || plain(item.name).includes(text));
  const starts = (item: CatalogItemDto) => plain(item.code).startsWith(text);
  return [...matches.filter(starts), ...matches.filter((item) => !starts(item))];
}
