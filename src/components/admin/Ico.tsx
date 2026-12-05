/** Pictogramme du trait de la DA (16 px, `currentColor`, décoratif). */
export function Ico({ d, size }: { d: string[]; size?: 20 }) {
  return (
    <svg
      className={size === 20 ? "tl-ico--20" : "tl-ico"}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {d.map((x) => (
        <path key={x} d={x} />
      ))}
    </svg>
  );
}
