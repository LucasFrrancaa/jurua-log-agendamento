import "server-only";
import { createClient } from "@supabase/supabase-js";
import { supabaseUrl } from "./config";

/**
 * Cliente Supabase com a CHAVE SECRETA — ignora RLS e acessa a API
 * administrativa (ex.: criar logins).
 *
 * Regras:
 * - Só pode ser importado em código de servidor. O `import "server-only"`
 *   faz o build falhar se alguém importar este arquivo numa tela.
 * - Toda ação que o usa DEVE chamar `exigirAdmin()` antes.
 * - Use apenas para o que a chave publicável não consegue fazer (hoje:
 *   criar/apagar logins). Todo o resto passa pelas funções do banco.
 * - A variável NÃO tem prefixo NEXT_PUBLIC_, então nunca vai ao navegador.
 */
export function createAdminClient() {
  const chave = process.env.SUPABASE_SECRET_KEY;
  if (!chave) {
    throw new Error(
      "SUPABASE_SECRET_KEY não configurada. Adicione no .env.local (e na Vercel) a Secret key de Project Settings > API Keys.",
    );
  }
  return createClient(supabaseUrl(), chave, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
