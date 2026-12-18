import Link from "next/link";
import { createElement } from "react";

export default async function GuidePage({ params }: { params: Promise<{ jobId: string }> }) {
  const { jobId } = await params;
  return createElement("main", null,
    createElement("p", null, createElement(Link, { href: "/" }, "← Nuova guida")),
    createElement("h1", null, `Guida ${jobId}`),
    createElement("p", null, "Stato: in attesa di avvio."),
    createElement("p", null, "Questa pagina mostra lo stato pubblico del job senza esporre dettagli dei provider."));
}
