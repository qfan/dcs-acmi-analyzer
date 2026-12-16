/** A display with pushbuttons (OSBs) around its bezel, five per side, as on the Hornet's DDIs and AMPCD. */
import type { ReactNode } from "react";

export interface Osb {
  label: string;
  title?: string;
  onClick?: () => void;
  active?: boolean;
  disabled?: boolean;
}

type Side = (Osb | null)[];

function Row({ items, vertical }: { items?: Side; vertical?: boolean }) {
  const cells = Array.from({ length: 5 }, (_, i) => items?.[i] ?? null);
  return (
    <div className={vertical ? "dr-osb-col" : "dr-osb-row"}>
      {cells.map((o, i) =>
        o ? (
          <button
            // biome-ignore lint/suspicious/noArrayIndexKey: fixed five-button bezel positions
            key={i}
            type="button"
            className={o.active ? "dr-osb on" : "dr-osb"}
            title={o.title}
            disabled={o.disabled || !o.onClick}
            onClick={o.onClick}
          >
            {o.label}
          </button>
        ) : (
          // biome-ignore lint/suspicious/noArrayIndexKey: fixed five-button bezel positions
          <span key={i} className="dr-osb blank" />
        ),
      )}
    </div>
  );
}

export function Ddi({
  name,
  top,
  bottom,
  left,
  right,
  children,
  className,
}: {
  name: string;
  top?: Side;
  bottom?: Side;
  left?: Side;
  right?: Side;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={className ? `dr-ddi ${className}` : "dr-ddi"} aria-label={name}>
      <Row items={top} />
      <div className="dr-ddi-mid">
        <Row items={left} vertical />
        <div className="dr-screen">{children}</div>
        <Row items={right} vertical />
      </div>
      <Row items={bottom} />
    </section>
  );
}
