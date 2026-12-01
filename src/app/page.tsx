import { getChristmasEve } from "./christmas";
import Jollycount from "./jollycount";

// Evaluated at build time (static export)
const year = getChristmasEve().getFullYear();

export default function Home() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "WebSite",
            name: `Jollycount - Nedtelling til jul ${year}`,
            url: "https://jollycount.no",
            inLanguage: "no",
            description: `Norsk nedtelling til julaften ${year}`,
            event: {
              "@type": "Event",
              name: `Christmas ${year}`,
              startDate: `${year}-12-24T17:00`,
              location: {
                "@type": "Country",
                name: "Norway",
              },
            },
          }),
        }}
      />
      <Jollycount />
    </>
  );
}
