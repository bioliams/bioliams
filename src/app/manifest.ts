import type { MetadataRoute } from "next";
import { deploymentFor } from "@/lib/deployment";

// Read at request time, so a deployment's name (set on the server, not at
// build) reaches the installed app.
export const dynamic = "force-dynamic";

export default function manifest(): MetadataRoute.Manifest {
  const deployment = deploymentFor("en");
  return {
    id: "/",
    name: deployment ? `BioLIMS · ${deployment.name}` : "BioLIMS",
    short_name: deployment ? deployment.name : "BioLIMS",
    description: "Sample, reagent and freezer tracking for research labs",
    start_url: "/",
    scope: "/",
    // No orientation lock: installed on a desktop it's a resizable window.
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#0c66e4",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
    // Installed apps get a scanner on the home screen's long-press menu, which
    // is how this actually gets used at a freezer.
    shortcuts: [
      { name: "Scan a label", url: "/scan" },
      { name: "Use stock", url: "/inventory/use" },
    ],
  };
}
