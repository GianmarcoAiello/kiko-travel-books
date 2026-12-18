import Link from "next/link";
import { createElement } from "react";

export default function HomePage() {
  return createElement("main", null,
    createElement("h1", null, "Kiko Travel Books"),
    createElement("p", null, "Configura una guida di viaggio per bambini."),
    createElement("form", { action: "/api/guides", method: "post" },
      createElement("label", null, "Destinazione ", createElement("input", { name: "destination", defaultValue: "Giappone" })),
      createElement("button", { type: "submit" }, "Crea guida")),
    createElement("p", null, createElement(Link, { href: "/guides/demo" }, "Apri una guida demo")));
}
