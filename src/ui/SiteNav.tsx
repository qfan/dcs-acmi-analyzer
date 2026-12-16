/**
 * The strip across the top of every page that switches between the site's apps: ACMI Viewer,
 * Analytics, BVR Trainer and BVR Drills. Same place and order on every page, the current one marked.
 * Styled with neutral colours so it sits on each page's own theme, light or dark.
 */
import { useTranslation } from "react-i18next";
import "./siteNav.css";

export type SiteApp = "viewer" | "analytics" | "game" | "drills";

const APPS: { id: SiteApp; href: string }[] = [
  { id: "viewer", href: "./index.html" },
  { id: "analytics", href: "./analytics.html" },
  { id: "game", href: "./game.html" },
  { id: "drills", href: "./drills.html" },
];

export function SiteNav({ current }: { current: SiteApp }) {
  const { t } = useTranslation();
  return (
    <nav className="site-nav" aria-label={t("nav.label")}>
      <ul>
        {APPS.map((a) => (
          <li key={a.id}>
            <a
              href={a.href}
              title={t(`nav.${a.id}Title`)}
              aria-current={a.id === current ? "page" : undefined}
            >
              {t(`nav.${a.id}`)}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
