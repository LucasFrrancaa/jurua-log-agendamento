import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseKey, supabaseUrl } from "@/lib/supabase/config";

/**
 * Renova a sessão do Supabase a cada requisição e redireciona quem não está
 * logado para /login. É só uma checagem otimista: a autorização real
 * acontece no banco (RLS + funções).
 */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(supabaseUrl(), supabaseKey(), {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        Object.entries(headers).forEach(([key, value]) => response.headers.set(key, value));
      },
    },
  });

  const { data } = await supabase.auth.getClaims();
  const logado = Boolean(data?.claims);
  const naLogin = request.nextUrl.pathname.startsWith("/login");

  if (!logado && !naLogin) {
    return redirecionar(request, response, "/login");
  }
  if (logado && naLogin) {
    return redirecionar(request, response, "/");
  }
  return response;
}

function redirecionar(request: NextRequest, response: NextResponse, caminho: string) {
  const destino = NextResponse.redirect(new URL(caminho, request.url));
  response.cookies.getAll().forEach((cookie) => destino.cookies.set(cookie));
  return destino;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
