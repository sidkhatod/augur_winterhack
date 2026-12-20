import type { Resource } from "../api";

const DEFAULT: Resource[] = [
  { name: "Tele-MANAS (free, 24x7, many languages)", phone: "14416", alt: "1-800-891-4416" },
  { name: "Emergency services", phone: "112" },
];

export default function CrisisCard({ resources, alerted = true }: { resources?: Resource[]; alerted?: boolean }) {
  const list = resources?.length ? resources : DEFAULT;
  return (
    <div className="crisis" role="alert">
      <div className="crisis-title">You don't have to go through this alone</div>
      <p>{alerted ? "A counsellor from your campus has been told and will reach out. If you need someone right now:" : "Free, confidential helplines, any time of day:"}</p>
      <ul>
        {list.map((r) => (
          <li key={r.name}>
            <span>{r.name}</span>
            {/^[\d-]+$/.test(r.phone) ? <a href={`tel:${r.phone}`}>{r.phone}</a> : <b>{r.phone}</b>}
          </li>
        ))}
      </ul>
    </div>
  );
}
