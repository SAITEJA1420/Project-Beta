import { useState, useEffect } from "react";
import { db, result, readable, httpsUrl } from "../lib/client";
import { Heading, Action, Empty, useTask, Notice } from "./Member";
const day = (d) =>
    new Date(d).toLocaleDateString("en-IN", {
      weekday: "short",
      day: "numeric",
      month: "short",
    }),
  time = (d) =>
    new Date(d).toLocaleTimeString("en-IN", {
      hour: "numeric",
      minute: "2-digit",
    });
function calendar(item) {
  const stamp = (t) =>
    new Date(t)
      .toISOString()
      .replace(/[-:]/g, "")
      .replace(/\.\d{3}/, "");
  const safe = (s) =>
    s.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/[,;]/g, "\\$&");
  const start = Date.parse(item.starts_at);
  const text = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Project Beta//Sessions//EN",
    "BEGIN:VEVENT",
    "UID:" +
      (item.title ? "session" : "review") +
      "-" +
      item.id +
      "@projectbeta",
    "DTSTAMP:" + stamp(Date.now()),
    "DTSTART:" + stamp(start),
    "DTEND:" + stamp(start + item.minutes * 60000),
    "SUMMARY:" + safe(item.title || "Project Beta review call"),
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
  const url = URL.createObjectURL(new Blob([text], { type: "text/calendar" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "project-beta.ics";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
export default function Cohort({ owned }) {
  const mine = owned.includes("cohort"),
    [sessions, setSessions] = useState([]),
    [slots, setSlots] = useState([]),
    [loaded, setLoaded] = useState(false),
    [err, setErr] = useState(""),
    [rev, refresh] = useState(0),
    [now, setNow] = useState(Date.now()),
    [chosenDay, setDay] = useState(""),
    [chosen, setSlot] = useState(null),
    [change, setChange] = useState(false),
    task = useTask();
  useEffect(() => {
    if (!mine) return;
    let active = true;
    Promise.all([
      result(db.rpc("member_sessions")),
      result(db.rpc("list_review_slots")),
    ])
      .then(([s, r]) => {
        if (active) {
          setSessions(s);
          setSlots(r);
          setLoaded(true);
          setErr("");
        }
      })
      .catch((e) => {
        if (active) setErr(readable(e));
      });
    const timer = setInterval(() => setNow(Date.now()), 15000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [mine, rev]);
  if (!mine)
    return (
      <>
        <Heading label="Cohort" title="The live step after the courses." />
        <section className="feature band-dark">
          <p className="label">Project Beta cohort</p>
          <h2 className="feature-title">
            Live sessions, review calls, and the top-3 hiring track.
          </h2>
          <p className="card-meta">
            From ₹1,999. Course buyers get first access.
          </p>
          <div className="card-actions">
            <Action href="/waitlist">
              {owned.length ? "Claim first access" : "Join the waitlist"}
            </Action>
          </div>
        </section>
        <h2 className="section-title">What’s inside</h2>
        <div className="cards cards--3">
          {["Live sessions", "Review calls", "Top-3 hiring"].map((x) => (
            <article className="card" key={x}>
              <p className="card-title">{x}</p>
            </article>
          ))}
        </div>
      </>
    );
  const end = (s) => Date.parse(s.starts_at) + s.minutes * 60000,
    upcoming = sessions.filter((s) => end(s) > now),
    live = upcoming.filter((s) => Date.parse(s.starts_at) <= now + 600000),
    later = upcoming.filter((s) => !live.includes(s)),
    recordings = sessions
      .filter((s) => end(s) <= now && httpsUrl(s.recording_url))
      .reverse();
  const future = slots.filter((s) => Date.parse(s.starts_at) > now),
    booked = future.find((s) => s.mine),
    days = [...new Set(future.map((s) => day(s.starts_at)))],
    picked = days.includes(chosenDay) ? chosenDay : days[0];
  function mutate(method, id) {
    task.run(async () => {
      const ok = await result(db.rpc(method, { slot_id: id }));
      setChange(false);
      setSlot(null);
      refresh((v) => v + 1);
      return ok
        ? method === "book_review_slot"
          ? "Your review call is booked."
          : "Booking cancelled."
        : "That slot is no longer available. Please select another.";
    });
  }
  return (
    <>
      <Heading label="Cohort" title="Live and on call." />
      {err ? (
        <>
          <Notice text={err} />
          <Action onClick={() => refresh((v) => v + 1)}>Try again</Action>
        </>
      ) : !loaded ? (
        <p>Loading sessions…</p>
      ) : (
        <>
          {live.map((s) => (
            <section key={s.id} className="feature feature--split band-dark">
              <div>
                <span className="pill pill--live">Live now</span>
                <h2 className="feature-title">{s.title}</h2>
                <p className="card-meta">
                  {time(s.starts_at)} · {s.minutes} min
                </p>
              </div>
              {httpsUrl(s.join_url) && (
                <Action href={s.join_url} target="_blank" rel="noreferrer">
                  Join now
                </Action>
              )}
            </section>
          ))}
          <h2 className="section-title">Upcoming sessions</h2>
          {!later.length ? (
            <Empty icon="calendar" title="Nothing scheduled yet.">
              <p>New live sessions show up here as soon as they’re set.</p>
            </Empty>
          ) : (
            <div className="rows">
              {later.map((s) => (
                <div className="row" key={s.id}>
                  <span className="date-block">
                    <b>{new Date(s.starts_at).getDate()}</b>
                    <small>
                      {new Date(s.starts_at).toLocaleDateString("en-IN", {
                        month: "short",
                      })}
                    </small>
                  </span>
                  <div className="row-main">
                    <p className="row-title">{s.title}</p>
                    <p className="row-meta">
                      {day(s.starts_at)} · {time(s.starts_at)} · {s.minutes} min
                    </p>
                  </div>
                  <div className="row-end">
                    <Action small quiet onClick={() => calendar(s)}>
                      Add to calendar
                    </Action>
                  </div>
                </div>
              ))}
            </div>
          )}
          <h2 className="section-title">Recordings</h2>
          {!recordings.length ? (
            <Empty icon="video" title="No recordings yet.">
              <p>Watch published recordings here after a session ends.</p>
            </Empty>
          ) : (
            <div className="rows">
              {recordings.map((s) => (
                <div className="row" key={s.id}>
                  <span className="row-num">▶</span>
                  <div>
                    <p className="row-title">{s.title}</p>
                    <p className="row-meta">{day(s.starts_at)}</p>
                  </div>
                  <Action
                    quiet
                    small
                    href={s.recording_url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Watch
                  </Action>
                </div>
              ))}
            </div>
          )}
          <h2 className="section-title">Review call</h2>
          {booked && !change ? (
            <div className="card">
              <span className="pill pill--done">Booked</span>
              <p className="card-title">
                {day(booked.starts_at)} at {time(booked.starts_at)}
              </p>
              <p className="card-meta">{booked.minutes} minutes</p>
              <div className="card-actions">
                <Action quiet small onClick={() => calendar(booked)}>
                  Add to calendar
                </Action>
                <Action quiet small onClick={() => setChange(true)}>
                  Change time
                </Action>
                <Action
                  quiet
                  small
                  disabled={task.busy}
                  onClick={() => {
                    if (confirm("Cancel your booked review call?"))
                      mutate("cancel_review_slot", booked.id);
                  }}
                >
                  Cancel call
                </Action>
              </div>
            </div>
          ) : (
            <div className="card picker">
              {future.some((s) => !s.taken) ? (
                <>
                  <fieldset className="choices">
                    <legend>Day</legend>
                    {days.map((d) => (
                      <label className="choice" key={d}>
                        <input
                          name="day"
                          type="radio"
                          checked={picked === d}
                          onChange={() => {
                            setDay(d);
                            setSlot(null);
                          }}
                        />
                        <span>{d}</span>
                      </label>
                    ))}
                  </fieldset>
                  <fieldset className="choices">
                    <legend>Time</legend>
                    {future
                      .filter((s) => day(s.starts_at) === picked)
                      .map((s) => (
                        <label key={s.id} className="choice">
                          <input
                            name="slot"
                            type="radio"
                            disabled={s.taken}
                            checked={chosen === s.id}
                            onChange={() => setSlot(s.id)}
                          />
                          <span>{time(s.starts_at)}</span>
                        </label>
                      ))}
                  </fieldset>
                  <Action
                    disabled={!chosen || task.busy}
                    onClick={() => mutate("book_review_slot", chosen)}
                  >
                    Book this slot
                  </Action>
                </>
              ) : (
                <p className="card-title">No open slots right now.</p>
              )}
              {booked && (
                <Action quiet onClick={() => setChange(false)}>
                  Keep my current time
                </Action>
              )}
            </div>
          )}
          <Notice text={task.notice} />
          <h2 className="section-title">Top-3 hiring</h2>
          <div className="card">
            <p className="card-meta">
              Selection details will be published with the cohort schedule.
            </p>
          </div>
        </>
      )}
    </>
  );
}
