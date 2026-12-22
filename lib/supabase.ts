import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

const storageKey = (() => {
  if (!url) return "delrio-auth-token";

  try {
    const projectRef = new URL(url).hostname.split(".")[0];
    return `sb-${projectRef}-auth-token`;
  } catch {
    return "delrio-auth-token";
  }
})();

function getSessionStorage(): Storage | undefined {
  if (typeof window === "undefined") return undefined;

  try {
    const sessionStorage = window.sessionStorage;

    // Migra a sessão antiga do localStorage para a sessão da aba.
    // Isso evita desconectar os usuários imediatamente após a atualização.
    const currentSession = sessionStorage.getItem(storageKey);
    const previousSession = window.localStorage.getItem(storageKey);

    if (!currentSession && previousSession) {
      sessionStorage.setItem(storageKey, previousSession);
      window.localStorage.removeItem(storageKey);
    }

    return sessionStorage;
  } catch {
    return undefined;
  }
}

// O cliente consome o fragmento do link ao inicializar.
export const inviteState = { pending: typeof window !== "undefined" &&
  new URLSearchParams(window.location.hash.slice(1)).get("type") === "invite" };
const browserStorage = getSessionStorage();

export const supabase =
  url && key
    ? createClient(url, key, {
        auth: {
          storage: browserStorage,
          storageKey,
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
      })
    : null;

// Encerra a sessão quando o usuário acessa outro site
// por um link aberto na mesma aba.
if (
  typeof window !== "undefined" &&
  typeof document !== "undefined" &&
  supabase &&
  browserStorage
) {
  const logoutWindow = window as Window & {
    __delrioExternalLogoutInstalled?: boolean;
  };

  if (!logoutWindow.__delrioExternalLogoutInstalled) {
    logoutWindow.__delrioExternalLogoutInstalled = true;

    document.addEventListener(
      "click",
      (event: MouseEvent) => {
        // Considera somente cliques principais sem modificadores.
        if (
          event.defaultPrevented ||
          event.button !== 0 ||
          event.ctrlKey ||
          event.metaKey ||
          event.shiftKey ||
          event.altKey
        ) {
          return;
        }

        const target = event.target;

        if (!(target instanceof Element)) return;

        const link = target.closest("a");

        if (!link || link.hasAttribute("download")) return;

        const targetWindow = link.getAttribute("target");

        // Links que abrem outra aba não encerram a sessão atual.
        if (
          targetWindow &&
          targetWindow.toLowerCase() !== "_self"
        ) {
          return;
        }

        try {
          const destination = new URL(
            link.href,
            window.location.href
          );

          const isWebAddress =
            destination.protocol === "http:" ||
            destination.protocol === "https:";

          const isExternal =
            destination.origin !== window.location.origin;

          if (isWebAddress && isExternal) {
            // Remoção síncrona: não depende de uma requisição de rede.
            browserStorage.removeItem(storageKey);

            // Limpa também o estado interno do cliente Supabase.
            void supabase.auth.signOut({ scope: "local" });
          }
        } catch {
          // Links inválidos não interferem na navegação.
        }
      },
      true
    );
  }
}