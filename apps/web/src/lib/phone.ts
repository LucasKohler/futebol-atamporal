/** Port of FutebolAtemporal.Domain.Services.PhoneNormalizer */

export type NormalizeResult =
  | { ok: true; phone: string }
  | { ok: false; error: string };

export function tryNormalize(raw: string | null | undefined): NormalizeResult {
  if (raw == null || raw.trim() === "") {
    return { ok: false, error: "Informe o celular." };
  }

  let value = "";
  for (const ch of raw) {
    if (ch >= "0" && ch <= "9") {
      value += ch;
    }
  }

  if (value.startsWith("55") && (value.length === 12 || value.length === 13)) {
    value = value.slice(2);
  }

  if (value.length < 10 || value.length > 11) {
    return { ok: false, error: "Celular inválido. Use DDD + número." };
  }

  return { ok: true, phone: value };
}

/**
 * Máscara de exibição para telefone. Aceita dígitos crus, valor já mascarado ou com +55:
 * celular com 11 dígitos vira "(11) 98888-0000", fixo com 10 vira "(11) 9999-9999".
 * Valor inválido (ou ausente) volta como veio, nunca como "undefined"/"null".
 */
export function formatPhone(raw: string | null | undefined, style: "full" | "compact" = "full"): string {
  if (raw == null) return "";

  let value = "";
  for (const ch of raw) {
    if (ch >= "0" && ch <= "9") {
      value += ch;
    }
  }

  if (value.startsWith("55") && (value.length === 12 || value.length === 13)) {
    value = value.slice(2);
  }

  if (value.length !== 10 && value.length !== 11) return raw;
  // "compact" é o formato das linhas do Elenco no Stitch: "11 99999-1012".
  return style === "compact" ? formatBr(value).replace(/^\((\d{2})\) /, "$1 ") : formatBr(value);
}

export function formatBr(digits: string): string {
  if (digits.length === 11) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  }
  if (digits.length === 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return digits;
}

/**
 * Máscara de digitação: até 11 dígitos, formatados como (11) 99999-9999. Número colado ou preenchido pelo
 * aparelho com o +55 perde o código do país antes do corte; sem isso viraria outro celular válido.
 * Com 12 dígitos sem "+", é um dígito a mais num celular de DDD 55.
 */
export function maskPhone(value: string): string {
  let digits = value.replace(/\D/g, "");
  if (digits.startsWith("55") && (digits.length === 13 || (digits.length === 12 && value.trim().startsWith("+")))) {
    digits = digits.slice(2);
  }
  return formatBr(digits.slice(0, 11));
}

/** Celular provisório de conta pré-criada: DDD iniciado por zero não existe (mesma regra da API). */
export function isPlaceholderPhone(phone: string): boolean {
  return phone.startsWith("0");
}
