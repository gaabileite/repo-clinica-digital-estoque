/** Token de injeção: o resto do código pede ao Nest este nome, nunca a classe simulada. */
export const FILES_ADAPTER = Symbol('FILES_ADAPTER');

/** O que o módulo de Estoque precisa do módulo de Arquivos (contrato, D-18 e D-19). */
export interface FilesAdapter {
  /** D-18: inicia um upload e devolve uma URL pré-assinada para onde enviar o arquivo. */
  createUpload(input: { fileName: string; contentType: string }): Promise<{ fileId: string; uploadUrl: string }>;

  /** D-19: link temporário de download (o contrato usa 300 segundos). */
  getSignedUrl(fileId: string, ttlSeconds?: number): Promise<{ url: string; expiresAt: string }>;
}
