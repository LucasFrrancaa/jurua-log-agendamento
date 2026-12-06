"use client";

import { createBrowserClient } from "@supabase/ssr";
import { supabaseKey, supabaseUrl } from "./config";

/**
 * Cliente Supabase para o NAVEGADOR (Client Components). Usa a mesma sessão
 * (cookies) do servidor e a chave publicável — a segurança vem das regras de
 * acesso (RLS) do banco e do Storage.
 *
 * Usado para enviar arquivos direto ao Storage: eles não passam pelo servidor
 * do app (Server Actions aceitam no máximo 1 MB por envio).
 */
export function clienteNavegador() {
  return createBrowserClient(supabaseUrl(), supabaseKey());
}
