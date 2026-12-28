import { tryNormalize } from "./phone";

/**
 * Link que abre o login com o celular preenchido. O número vai depois do `#`: o navegador não envia essa parte
 * ao servidor, então ele não aparece em logs. É só conveniência; quem decide o acesso é a API.
 */
export function accessLink(origin: string, phone: string): string {
  return `${origin}/login#cel=${phone}`;
}

/** Celular do link de acesso, ou null quando o fragmento não traz um número válido. */
export function phoneFromHash(hash: string): string | null {
  const raw = new URLSearchParams(hash.replace(/^#/, "")).get("cel");
  const normalized = tryNormalize(raw);
  return normalized.ok ? normalized.phone : null;
}

/** Abre a conversa do jogador no WhatsApp do admin, com a mensagem pronta. O app não envia nada. */
export function whatsAppAccessUrl(origin: string, phone: string, name: string): string {
  const text = `Fala, ${name}! Seu acesso ao Futebol Atemporal está pronto. Abra o link e crie sua senha: ${accessLink(origin, phone)}`;
  return `https://wa.me/55${phone}?text=${encodeURIComponent(text)}`;
}
