import { useEffect, useState } from "react";
import { db, httpsUrl } from "../lib/client";
export default function People() {
  const [people, set] = useState([]);
  useEffect(() => {
    let mounted = true;
    db.from("interview_profiles")
      .select("position,name,company,package_label,linkedin_url")
      .order("position")
      .then(({ data }) => {
        if (mounted && data) set(data);
      });
    return () => {
      mounted = false;
    };
  }, []);
  return (
    <ul className="people reveal">
      {Array.from({ length: 10 }, (_, i) => {
        const p = people.find((p) => p.position === i + 1);
        return (
          <li className="person" key={i}>
            <span className="person-name">
              {p?.name || "Interview " + String(i + 1).padStart(2, "0")}
            </span>
            <span className="person-co">
              {p?.company || "Profile forthcoming"}
            </span>
            <span className="person-pkg">{p?.package_label || "—"}</span>
            {httpsUrl(p?.linkedin_url) && (
              <a
                className="person-link"
                href={p.linkedin_url}
                target="_blank"
                rel="noreferrer"
              >
                LinkedIn
              </a>
            )}
          </li>
        );
      })}
    </ul>
  );
}
