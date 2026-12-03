const MSG: Record<string, string> = {
  usuario: 'Esa cuenta de GitHub no tiene acceso.',
  estado: 'La sesión de login venció. Probá de nuevo.',
  github: 'GitHub no confirmó el login.',
};

export default async function Login({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-4 px-4">
      <h1 className="text-xl font-semibold">Nahizu Admin</h1>
      <p className="text-sm text-dim">Panel privado. Entrá con tu cuenta de GitHub.</p>
      {error && (
        <p role="alert" className="rounded-lg border border-bad/40 bg-bad/10 p-3 text-sm text-bad">
          {MSG[error] ?? 'No pude iniciar sesión.'}
        </p>
      )}
      <a
        href="/api/auth/login"
        className="rounded-lg bg-accent px-4 py-2 text-center font-semibold text-bg"
      >
        Entrar con GitHub
      </a>
    </main>
  );
}
