/** Exibido instantaneamente ao navegar entre telas, enquanto os dados chegam do Supabase. */
export default function Carregando() {
  return (
    <div className="animate-pulse space-y-4" aria-busy="true" aria-label="Carregando">
      <div className="h-7 w-56 rounded-md bg-zinc-200" />
      <div className="cartao h-20" />
      <div className="cartao h-20" />
      <div className="cartao h-20" />
    </div>
  );
}
