import type { SupabaseClient } from "npm:@supabase/supabase-js@2";

export async function handle(req: Request, admin: SupabaseClient, site: string) {
  const headers = {
    "Access-Control-Allow-Origin": site,
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Cache-Control": "no-store",
  };
  const respond = (message: string, status = 200) =>
    Response.json({ message }, { status, headers });

  if (req.headers.has("origin") && req.headers.get("origin") !== site)
    return respond("Origem não autorizada.", 403);
  if (req.method === "OPTIONS") return new Response(null, { headers });
  if (req.method !== "POST") return respond("Método inválido.", 405);
  const token = req.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) return respond("Entre novamente.", 401);

  try {
    const auth = await admin.auth.getUser(token);
    if (auth.error || !auth.data.user) return respond("Sessão expirada.", 401);
    const actor = await admin.from("profiles").select("role,active")
      .eq("id", auth.data.user.id).single();
    if (actor.error || !actor.data?.active || actor.data.role !== "admin")
      return respond("Apenas administradores ativos podem gerenciar contas.", 403);

    const body = await req.json().catch(() => null);
    if (body?.action === "invite") {
      const name = typeof body.name === "string" ? body.name.trim() : "";
      const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
      if (name.length < 2 || name.length > 100 || /[<>\u0000-\u001f]/.test(name) ||
          email.length > 254 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))
        return respond("Confira o nome e o e-mail.", 400);

      // Não enviar permissões como metadados editáveis pelo usuário.
      const { error } = await admin.auth.admin.inviteUserByEmail(email, {
        data: { full_name: name }, redirectTo: site + "/",
      });
      if (error) {
        if (error.status === 429) return respond("Limite de envios atingido. Aguarde.", 429);
        if (["email_exists", "user_already_exists"].includes(error.code ?? ""))
          return respond("E-mail já cadastrado. Use a redefinição de senha.", 409);
        return respond("Convite não confirmado. Confira o cadastro e o serviço de e-mail.", 400);
      }
      return respond("Convite enviado. Use Editar acesso para vincular áreas e ajustar permissões.");
    }

    if (body?.action === "reset" && typeof body.id === "string" &&
        /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(body.id)) {
      const target = await admin.from("profiles").select("active,email").eq("id", body.id).single();
      if (target.error || !target.data?.active) return respond("Cadastro indisponível ou inativo.", 400);
      const account = await admin.auth.admin.getUserById(body.id);
      const email = account.data.user?.email;
      if (account.error || !email || email.toLowerCase() !== target.data.email?.toLowerCase())
        return respond("Confira a correspondência entre o perfil e o e-mail de acesso.", 409);
      const { error } = await admin.auth.resetPasswordForEmail(email, { redirectTo: site + "/" });
      if (error) return respond("Envio indisponível. Aguarde e tente novamente.", error.status === 429 ? 429 : 400);
      return respond("Link de redefinição solicitado para o e-mail cadastrado.");
    }
    return respond("Operação inválida.", 400);
  } catch {
    return respond("Falha de comunicação. Confira o cadastro antes de repetir.", 502);
  }
}
