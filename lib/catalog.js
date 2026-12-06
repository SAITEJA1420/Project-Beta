const numbered = (prefix, label, n) =>
  Array.from({ length: n }, (_, i) => [
    prefix + (i + 1),
    label + " " + (i + 1),
  ]);
export const courses = {
  placement: {
    name: "Placement Decoded",
    sub: "The technical rounds, the online tests and the job hunt",
    price: "₹499 early-bird, then ₹799",
    modules: [
      ["The 10 interviews", numbered("pd-i", "Interview", 10)],
      ["Your LinkedIn", [["pd-li", "LinkedIn optimiser guide"]]],
      ["Placement season", [["pd-dd", "What to do, and what not to do"]]],
      ["Off-campus", [["pd-oc", "The off-campus job hunt system"]]],
      ["Interview practice", [["pd-ai", "AI mock interview setup"]]],
    ],
  },
  communication: {
    name: "Communication & Networking",
    sub: "The HR round, speaking, LinkedIn networking and referrals",
    price: "₹499, or ₹299 with your discount",
    modules: [
      ["Lectures", numbered("cm-l", "Lecture", 10)],
      [
        "Practice tasks",
        [
          ["cm-t1", "Record a self-introduction"],
          ["cm-t2", "Record a mock HR answer"],
          ["cm-t3", "Write a cold referral message"],
        ],
      ],
      [
        "Interviews",
        [
          ["cm-hr", "AI mock HR interview setup"],
          ["cm-in", "Internship interview tips"],
        ],
      ],
      [
        "Extras",
        [
          ["cm-tp", "Important tips"],
          ["cm-pdf", "PDF hacks"],
        ],
      ],
    ],
  },
  video: {
    name: "Video Editing + Content Creation",
    sub: "Edit videos, create content, finish with a 5-reel portfolio",
    price: "₹599",
    modules: [
      ["Editing", numbered("ve-e", "Editing lesson", 3)],
      ["Content creation", numbered("ve-c", "Content lesson", 3)],
      ["Your portfolio", [["ve-p", "Build your 5-reel portfolio"]]],
    ],
  },
};
export const products = {
  placement: courses.placement.name,
  communication: courses.communication.name,
  video: courses.video.name,
  pair: "Placement Decoded + Communication",
  all: "All three courses",
  cohort: "Project Beta cohort",
};
export function courseCatalog(outline) {
  const catalog = structuredClone(courses);
  for (const row of outline) {
    const course = catalog[row.product];
    if (!course) continue;
    const original = course.modules.find(([, items]) =>
      items.some(([id]) => id === row.lesson_id),
    );
    if (original && (!row.module_name || row.module_name === original[0])) {
      original[1].find(([id]) => id === row.lesson_id)[1] = row.title;
      continue;
    }
    if (original)
      original[1] = original[1].filter(([id]) => id !== row.lesson_id);
    const moduleName = row.module_name || "Lessons";
    let group = course.modules.find(([name]) => name === moduleName);
    if (!group) course.modules.push((group = [moduleName, []]));
    group[1].push([row.lesson_id, row.title]);
  }
  for (const course of Object.values(catalog))
    course.modules = course.modules.filter(([, items]) => items.length);
  return catalog;
}
export function lessons(course, catalog = courses) {
  return catalog[course].modules.flatMap(([module, items]) =>
    items.map(([id, title]) => ({ module, id, title })),
  );
}
export const courseLink = (c, l) =>
  "/course?c=" +
  encodeURIComponent(c) +
  (l ? "&l=" + encodeURIComponent(l) : "");
