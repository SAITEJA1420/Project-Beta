import { useEffect, useState } from "react";
import { db, result, readable } from "../lib/client";
import { courses, lessons, courseLink } from "../lib/catalog";
import { Heading, Action, Empty, useTask, Notice } from "./Member";
import Icon from "./Icon";
function stats(c, done, catalog) {
  const all = lessons(c, catalog),
    count = all.filter((l) => done.includes(l.id)).length;
  return {
    count,
    total: all.length,
    percent: Math.round((count * 100) / all.length),
    next: all.find((l) => !done.includes(l.id)) || all[0],
  };
}
function Progress({ value }) {
  return (
    <div
      className="progress"
      role="progressbar"
      aria-label="Course progress"
      aria-valuemin="0"
      aria-valuemax="100"
      aria-valuenow={value}
    >
      <span style={{ width: value + "%" }} />
    </div>
  );
}
export function Cards({ owned, done, onlyOwned = false, catalog = courses }) {
  return (
    <div className="cards cards--3">
      {Object.entries(catalog)
        .filter(([c]) => !onlyOwned || owned.includes(c))
        .map(([c, course]) => {
          const mine = owned.includes(c),
            s = stats(c, done, catalog);
          return (
            <article className="card course-card" key={c}>
              <span className={"pill " + (mine ? "pill--done" : "pill--lock")}>
                <Icon name={mine ? "check" : "lock"} small />
                {mine ? "Unlocked" : "Locked"}
              </span>
              <h2 className="card-title">{course.name}</h2>
              <p className="card-meta">{course.sub}</p>
              {mine ? (
                <>
                  <div className="progress-row">
                    <Progress value={s.percent} />
                    <span>{s.percent}%</span>
                  </div>
                  <p className="row-meta">
                    {s.count} of {s.total} lessons done
                  </p>
                </>
              ) : (
                <p className="card-meta">{course.price}</p>
              )}
              <div className="card-actions">
                <Action
                  small
                  quiet={!mine}
                  href={courseLink(c, mine ? s.next.id : null)}
                >
                  {mine
                    ? s.count
                      ? "Continue"
                      : "Start course"
                    : "See what’s inside"}
                </Action>
                {!mine && (
                  <Action small href={"/checkout?product=" + c}>
                    Unlock
                  </Action>
                )}
              </div>
            </article>
          );
        })}
    </div>
  );
}
export function Courses(props) {
  return (
    <>
      <Heading label="Your library" title="Courses.">
        Your courses and everything else you can unlock.
      </Heading>
      <Cards {...props} />
      {props.owned.filter((k) => courses[k]).length < 3 && (
        <section className="feature band-dark">
          <p className="label">Bundles</p>
          <p className="feature-title">All three courses for ₹1,299.</p>
          <Action href="/#bundles">See bundles</Action>
        </section>
      )}
    </>
  );
}
export function Dashboard({ owned, done, name, user, purchases, catalog }) {
  const [last, setLast] = useState(null),
    [session, setSession] = useState(null),
    [scores, setScores] = useState([]),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    Promise.all([
      result(
        db
          .from("lesson_activity")
          .select("lesson_id")
          .eq("user_id", user.id)
          .maybeSingle(),
      ),
      owned.includes("cohort") ? result(db.rpc("member_sessions")) : [],
      owned.includes("placement")
        ? result(
            db.from("test_attempts").select("score").not("score", "is", null),
          )
        : [],
    ])
      .then(([row, list, attempts]) => {
        if (active) {
          setScores(attempts.map((a) => a.score));
          setLast(row?.lesson_id);
          setSession(
            list.find(
              (s) => Date.parse(s.starts_at) + s.minutes * 60000 > Date.now(),
            ),
          );
        }
      })
      .catch((e) => {
        if (active) setError(readable(e));
      });
    return () => {
      active = false;
    };
  }, [user.id, owned]);
  const now = new Date(),
    ids = owned.filter((c) => courses[c]),
    c =
      ids.find((c) => lessons(c, catalog).some((l) => l.id === last)) || ids[0],
    s = c && stats(c, done, catalog),
    lesson = c && (lessons(c, catalog).find((l) => l.id === last) || s.next);
  const eligible = purchases.some(
    (p) =>
      ["placement", "video"].includes(p.product) &&
      p.reference !== "tester" &&
      Date.parse(p.created_at) > Date.now() - 7 * 86400000,
  );
  return (
    <>
      <Heading
        label={now.toLocaleDateString("en-IN", {
          weekday: "long",
          day: "numeric",
          month: "long",
        })}
        title={
          "Good " +
          (now.getHours() < 12
            ? "morning"
            : now.getHours() < 17
              ? "afternoon"
              : "evening") +
          ", " +
          name.split(" ")[0] +
          "."
        }
      />
      <Notice text={error} />
      {c ? (
        <>
          <section className="feature feature--split band-dark">
            <div>
              <p className="label">
                {last || s.count ? "Continue where you left off" : "Start here"}
              </p>
              <h2 className="feature-title">{lesson.title}</h2>
              <p className="card-meta">
                {courses[c].name} · {lesson.module}
              </p>
            </div>
            <div className="feature-side">
              <div className="progress-row">
                <Progress value={s.percent} />
                <span>{s.percent}%</span>
              </div>
              <Action href={courseLink(c, lesson.id)}>
                <Icon name="play" small />
                {last || s.count ? "Resume" : "Start lesson"}
              </Action>
            </div>
          </section>
          {eligible && !owned.includes("communication") && (
            <div className="card">
              <span className="pill pill--buy">Your ₹200 discount</span>
              <p className="card-title">
                Communication &amp; Networking for ₹299.
              </p>
              <Action small href="/checkout?product=communication">
                Use my discount
              </Action>
            </div>
          )}
          <h2 className="section-title">
            Your courses <a href="/courses">All courses</a>
          </h2>
          <Cards owned={owned} done={done} catalog={catalog} />
        </>
      ) : (
        <>
          <Empty icon="courses" title="You don’t have a course yet.">
            <p>
              Start with Placement Decoded, or get all three courses for ₹1,299.
            </p>
            <div className="card-actions">
              <Action href="/#bundles">Get all three for ₹1,299</Action>
              <Action quiet href="/#courses">
                See the courses
              </Action>
            </div>
          </Empty>
          <h2 className="section-title">Free to start</h2>
          <div className="card">
            <p className="card-title">Your placement roadmap.</p>
            <Action small quiet href="/free">
              Get it free
            </Action>
          </div>
        </>
      )}
      {owned.includes("cohort") && (
        <>
          <h2 className="section-title">
            Cohort <a href="/cohort">All sessions</a>
          </h2>
          <div className="card">
            <p className="card-title">
              {session?.title || "Nothing scheduled yet."}
            </p>
            {session && (
              <p>{new Date(session.starts_at).toLocaleString("en-IN")}</p>
            )}
          </div>
        </>
      )}
      {owned.includes("placement") && (
        <>
          <h2 className="section-title">
            Practice tests <a href="/tests">All tests</a>
          </h2>
          <div className="card">
            <p className="card-title">{scores.length} completed</p>
            <p className="card-meta">
              {scores.length
                ? "Best score · " + Math.max(...scores) + "%"
                : "Start your first online test."}
            </p>
            <Action quiet small href="/tests">
              Go to tests
            </Action>
          </div>
        </>
      )}
    </>
  );
}
export function Player({ owned, done, user, refresh, catalog }) {
  const q = new URLSearchParams(location.search),
    key = q.get("c") || "placement",
    valid = Object.hasOwn(courses, key),
    c = valid ? key : "placement",
    course = catalog[c],
    all = lessons(c, catalog),
    mine = owned.includes(c),
    s = stats(c, done, catalog);
  const [fallback] = useState(() => s.next.id),
    l = all.find((x) => x.id === (q.get("l") || fallback)) || all[0],
    idx = all.indexOf(l),
    completed = done.includes(l.id);
  const [media, setMedia] = useState(null),
    [resource, setResource] = useState(null),
    [body, setBody] = useState(null),
    [issue, setIssue] = useState("");
  const task = useTask();
  useEffect(() => {
    if (!mine || !valid) return;
    let active = true;
    async function load() {
      const row = await result(
        db.from("lesson_material").select("*").eq("lesson_id", l.id).single(),
      );
      const sign = async (p) =>
        p
          ? (
              await result(
                db.storage.from("course-media").createSignedUrl(p, 7200),
              )
            ).signedUrl
          : null;
      const [video, file] = await Promise.all([
        sign(row.video_path),
        sign(row.resource_path),
      ]);
      if (!active) return;
      setBody(row);
      setMedia(video);
      setResource(file);
      await result(
        db
          .from("lesson_activity")
          .upsert({ user_id: user.id, lesson_id: l.id }),
      );
    }
    load().catch((e) => {
      if (active) setIssue(readable(e));
    });
    return () => {
      active = false;
    };
  }, [user.id, l.id, mine, valid]);
  if (!valid)
    return (
      <Empty title="Course not found">
        <Action href="/courses">All courses</Action>
      </Empty>
    );
  return (
    <>
      <a className="crumb" href="/courses">
        <Icon name="back" small /> All courses
      </a>
      {!mine && (
        <Heading label="Course" title={course.name}>
          {course.sub}
        </Heading>
      )}
      <div className="player">
        <article>
          {!mine ? (
            <Empty title={course.name + " is locked."}>
              <p>
                {course.sub}. {course.price}.
              </p>
              <div className="card-actions">
                <Action href={"/checkout?product=" + c}>
                  Unlock the course
                </Action>
                <Action quiet href="/#bundles">
                  See bundles
                </Action>
              </div>
            </Empty>
          ) : (
            <>
              <div className="video-slot band-dark">
                {media ? (
                  <video controls playsInline src={media} />
                ) : (
                  <>
                    <span className="video-play">
                      <Icon name="play" />
                    </span>
                    <span className="video-note">
                      {body
                        ? "Recording awaiting publication"
                        : "Loading lesson…"}
                    </span>
                  </>
                )}
              </div>
              <div className="lesson-head">
                <p className="label">
                  {course.name} · {l.module}
                </p>
                <h1 className="lesson-title">{body?.title || l.title}</h1>
              </div>
              <Notice text={issue} />
              {body?.body && <p className="lesson-copy">{body.body}</p>}
              <div className="lesson-actions">
                <Action
                  quiet={completed}
                  disabled={
                    task.busy ||
                    !body ||
                    (!body.body && !media && !resource && !completed)
                  }
                  aria-pressed={completed}
                  onClick={() =>
                    task.run(async () => {
                      await result(
                        completed
                          ? db
                              .from("lesson_progress")
                              .delete()
                              .eq("user_id", user.id)
                              .eq("lesson_id", l.id)
                          : db
                              .from("lesson_progress")
                              .insert({ lesson_id: l.id, user_id: user.id }),
                      );
                      refresh();
                      return "Progress saved.";
                    })
                  }
                >
                  {completed ? "✓ Completed" : "Mark as complete"}
                </Action>
                {completed && all[idx + 1] && (
                  <Action quiet href={courseLink(c, all[idx + 1].id)}>
                    Next lesson
                  </Action>
                )}
              </div>
              <Notice text={task.notice} />
              {resource && (
                <a
                  className="resource card"
                  href={resource}
                  target="_blank"
                  rel="noreferrer"
                >
                  <Icon name="doc" /> Open lesson resource
                </a>
              )}
              {s.percent === 100 && <div className="card">Course complete</div>}
              <nav className="lesson-nav" aria-label="Lessons">
                {idx > 0 ? (
                  <a href={courseLink(c, all[idx - 1].id)}>
                    <small>Previous</small>
                    {all[idx - 1].title}
                  </a>
                ) : (
                  <span />
                )}
                {all[idx + 1] && (
                  <a href={courseLink(c, all[idx + 1].id)}>
                    <small>Next</small>
                    {all[idx + 1].title}
                  </a>
                )}
              </nav>
            </>
          )}
        </article>
        <nav className="outline" aria-label="Course outline">
          <div className="outline-head">
            <p className="card-title">{course.name}</p>
            <p className="label">
              {mine ? s.count + " of " + s.total + " done" : "Locked"}
            </p>
            {mine && <Progress value={s.percent} />}
          </div>
          {course.modules.map(([title, items]) => (
            <details open key={title}>
              <summary>
                {title} <small>{items.length}</small>
              </summary>
              <ol>
                {items.map(([id, t]) => (
                  <li key={id}>
                    {mine ? (
                      <a
                        href={courseLink(c, id)}
                        aria-current={l.id === id ? "page" : undefined}
                      >
                        <span
                          className={
                            "dot " + (done.includes(id) ? "dot--done" : "")
                          }
                        >
                          {done.includes(id) && <Icon name="check" />}
                        </span>
                        {t}
                      </a>
                    ) : (
                      <span>
                        <span className="dot dot--lock">
                          <Icon name="lock" small />
                        </span>
                        {t}
                      </span>
                    )}
                  </li>
                ))}
              </ol>
            </details>
          ))}
        </nav>
      </div>
    </>
  );
}
