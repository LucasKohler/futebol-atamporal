import Link from "next/link";
import { focusRing } from "@/components/admin/ui";

/** Atalho para /pagamentos (Home, Partida e Perfil). */
export function PaymentsLink({ text = "Mensalidade e diárias da pelada. Pague com Pix pelo app." }: { text?: string }) {
  return (
    <Link
      href="/pagamentos"
      className={`flex min-h-11 items-center justify-between gap-3 rounded-xl border border-line-subtle bg-card p-md shadow-elevation-1 transition-shadow duration-instant ease-standard hover:border-action active:shadow-elevation-0 ${focusRing}`}
    >
      <span>
        <span className="block text-body-lg font-semibold">Pagamentos & Pix</span>
        <span className="block text-body text-fg-secondary">{text}</span>
      </span>
      <span aria-hidden="true" className="text-title text-fg-brand">
        →
      </span>
    </Link>
  );
}
