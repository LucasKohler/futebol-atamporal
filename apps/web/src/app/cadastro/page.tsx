import { redirect } from "next/navigation";

/** O cadastro aberto acabou: só entra quem o admin colocou no grupo. Links antigos caem no login. */
export default function RegisterPage() {
  redirect("/login");
}
