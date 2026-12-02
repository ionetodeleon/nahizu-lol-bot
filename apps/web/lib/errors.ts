/**
 * Errores para personas: nunca texto técnico crudo ("Body cannot be empty…", "Failed to fetch", códigos HTTP).
 * Si el mensaje parece técnico o está en inglés, se usa el texto en español con qué hacer.
 */
export function friendlyError(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  if (!raw) return fallback;
  if (/failed to fetch|network|timeout|timed out|ENOTFOUND|ECONN|offline/i.test(raw))
    return 'No hay conexión con internet. Revisala y probá de nuevo.';
  if (/signature|verify/i.test(raw))
    return 'La actualización no pasó la verificación de seguridad. Probá de nuevo más tarde.';
  // Texto técnico: JSON, rutas, códigos o mensajes en inglés.
  if (
    /[{}<>]|\b(error|exception|undefined|null|status|body|invalid|cannot|unexpected)\b|^\d{3}\b/i.test(
      raw,
    )
  )
    return fallback;
  return raw;
}
