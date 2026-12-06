import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
const a = "00000000-0000-4000-8000-000000000001",
  b = "00000000-0000-4000-8000-000000000002";
test("Project Beta database migrations and member workflows", async (t) => {
  const pg = new PGlite();
  try {
    await pg.exec(`create role anon; create role authenticated; create role service_role bypassrls;
 create schema auth; create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,created_at timestamptz default now());
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 grant usage on schema auth to anon,authenticated,service_role;
 create schema storage; create table storage.buckets(id text primary key,name text,public boolean);
 create table storage.objects(id bigint,name text,bucket_id text);alter table storage.objects enable row level security;
 grant usage on schema storage to authenticated; grant select on storage.objects to authenticated;
 insert into auth.users values('${a}'),('${b}');`);
    for (const file of (await readdir("supabase/migrations")).sort())
      await pg.exec(await readFile("supabase/migrations/" + file, "utf8"));
    const rows = async (sql, args = []) => (await pg.query(sql, args)).rows;
    const admin = () => pg.exec("reset role");
    const as = async (uid) => {
      await admin();
      await pg.exec("set role authenticated");
      await rows("select set_config('request.jwt.claim.sub',$1,false)", [uid]);
    };
    let order;
    await t.test(
      "server calculates the bundle, member cannot self-enrol or settle it",
      async () => {
        await as(a);
        await assert.rejects(
          rows("select public.reserve_checkout($1,'pair')", [a]),
          /permission denied/,
        );
        await assert.rejects(
          rows(
            "insert into public.purchases(user_id,product) values($1,'placement')",
            [a],
          ),
          /permission denied/,
        );
        await admin();
        order = (
          await rows("select * from public.reserve_checkout($1,'pair')", [a])
        )[0];
        assert.equal(order.amount_paise, 89900);
        assert.equal(
          (
            await rows("select id from public.reserve_checkout($1,'pair')", [a])
          )[0].id,
          order.id,
        );
        await assert.rejects(
          rows("select * from public.reserve_checkout($1,'placement')", [a]),
          /Another checkout/,
        );
        await assert.rejects(
          rows("select public.fulfill_checkout($1,'plink_1',49900,'INR')", [
            order.id,
          ]),
          /mismatch/,
        );
        for (let i = 0; i < 2; i++)
          await rows(
            "select public.fulfill_checkout($1,'plink_1',89900,'INR')",
            [order.id],
          );
        assert.equal((await rows("select * from public.purchases")).length, 2);
      },
    );
    await t.test(
      "cross-account reads, protected media and writes follow entitlements",
      async () => {
        await admin();
        await pg.exec(
          "update public.lesson_material set video_path='placement/interview1.mp4' where lesson_id='pd-i1';insert into storage.objects(name,bucket_id) values ('placement/interview1.mp4','course-media')",
        );
        await as(a);
        assert.equal((await rows("select * from storage.objects")).length, 1);
        await rows(
          "insert into public.lesson_progress(lesson_id) values('pd-i1')",
        );
        await assert.rejects(
          rows(
            "insert into public.lesson_progress(lesson_id) values('pd-fake')",
          ),
          /foreign key/,
        );
        await as(b);
        assert.equal(
          (await rows("select * from public.lesson_progress")).length,
          0,
        );
        assert.equal((await rows("select * from storage.objects")).length, 0);
        assert.equal(
          (await rows("select * from public.checkout_orders")).length,
          0,
        );
        await assert.rejects(
          rows("insert into public.lesson_progress(lesson_id) values('pd-i1')"),
          /row-level security/,
        );
      },
    );
    await t.test(
      "practice drafts resume, scores are immutable, unreleased content and keys are protected",
      async () => {
        await as(b);
        await assert.rejects(
          rows("select public.save_test(1,'{}',false)"),
          /unavailable/,
        );
        await as(a);
        await assert.rejects(
          rows("select * from public.practice_keys"),
          /permission denied/,
        );
        await rows(`select public.save_test(1,'{"11":1}',false)`);
        assert.deepEqual(
          (await rows("select answers from public.test_attempts"))[0].answers,
          { 11: 1 },
        );
        await assert.rejects(
          rows(`select public.save_test(1,'{"11":1}',true)`),
          /every question/,
        );
        await assert.rejects(
          rows(`select public.save_test(6,'{}',false)`),
          /unavailable/,
        );
        assert.equal(
          (
            await rows(
              `select public.save_test(1,'{"11":1,"12":2,"13":2}',true) as score`,
            )
          )[0].score,
          100,
        );
        assert.equal(
          (await rows(`select public.save_test(1,'{}',false) as score`))[0]
            .score,
          100,
        );
      },
    );
    await t.test(
      "an occupied slot preserves the original reservation and private booking details",
      async () => {
        await admin();
        await rows(
          "insert into public.purchases(user_id,product) values($1,'cohort'),($2,'cohort')",
          [a, b],
        );
        await pg.exec(
          "insert into public.review_slots(starts_at) values(now()+interval '1 day'),(now()+interval '2 days');insert into public.cohort_sessions(title,starts_at,join_url) values ('Upcoming',now()+interval '1 day','https://example.org/meeting')",
        );
        await as(a);
        assert.equal(
          (await rows("select public.book_review_slot(1) ok"))[0].ok,
          true,
        );
        assert.equal(
          (await rows("select join_url from public.member_sessions()"))[0]
            .join_url,
          null,
        );
        await as(b);
        await rows("select public.book_review_slot(2)");
        await assert.rejects(
          rows("select booked_by from public.review_slots"),
          /denied/,
        );
        await as(a);
        assert.equal(
          (await rows("select public.book_review_slot(2) ok"))[0].ok,
          false,
        );
        assert.equal(
          (
            await rows(
              "select count(*) n from public.list_review_slots() where mine",
            )
          )[0].n,
          1,
        );
        assert.equal(
          (await rows("select public.cancel_review_slot(2) ok"))[0].ok,
          false,
        );
      },
    );
    await t.test(
      "free downloads and waitlist registration are idempotent and private",
      async () => {
        await as(a);
        for (let i = 0; i < 2; i++)
          await rows("select public.register_interest('waitlist')");
        assert.equal(
          (await rows("select * from public.member_requests")).length,
          1,
        );
        await as(b);
        assert.equal(
          (await rows("select * from public.member_requests")).length,
          0,
        );
      },
    );
    await t.test(
      "discount window and first 100 buyer reservation boundary",
      async () => {
        await admin();
        await rows(
          "insert into public.purchases(user_id,product) values($1,'video')",
          [b],
        );
        let q = (
          await rows(
            "select * from public.reserve_checkout($1,'communication')",
            [b],
          )
        )[0];
        assert.equal(q.amount_paise, 29900);
        await rows(
          "update public.checkout_orders set expires_at=now()-interval '1 day' where id=$1",
          [q.id],
        );
        await rows(
          "update public.purchases set created_at=now()-interval '8 days' where user_id=$1",
          [b],
        );
        q = (
          await rows(
            "select * from public.reserve_checkout($1,'communication')",
            [b],
          )
        )[0];
        assert.equal(q.amount_paise, 49900);
        await pg.exec(
          "with u as (insert into auth.users select gen_random_uuid() from generate_series(1,98) returning id) insert into public.purchases(user_id,product) select id,'placement' from u",
        );
        assert.equal(
          (
            await rows(
              "select amount_paise from public.reserve_checkout($1,'placement')",
              [b],
            )
          )[0].amount_paise,
          49900,
        );
        const newBuyer = (
          await rows(
            "insert into auth.users values(gen_random_uuid()) returning id",
          )
        )[0].id;
        assert.equal(
          (
            await rows(
              "select amount_paise from public.reserve_checkout($1,'placement')",
              [newBuyer],
            )
          )[0].amount_paise,
          79900,
        );
      },
    );
    await t.test(
      "admin publishing, member delivery and directory authorization",
      async () => {
        await admin();
        const staff = (
          await rows(
            "insert into auth.users values(gen_random_uuid(),'staff@example.com',now()) returning id",
          )
        )[0].id;
        await rows("insert into beta_admin.staff values($1)", [staff]);
        await pg.exec("grant insert on storage.objects to authenticated");
        const questions = JSON.stringify([
          {
            prompt: "Which option?",
            options: ["A", "B", "C", "D"],
            correct: 2,
          },
        ]);
        await as(b);
        assert.equal(
          (await rows("select public.is_site_admin() as ok"))[0].ok,
          false,
        );
        for (const query of [
          "select * from public.admin_directory('',0,false)",
          "select public.admin_test_questions(1)",
          "select public.admin_grant_access(auth.uid(),'cohort')",
          "select public.admin_save_test(null,'test','[]',true)",
          "insert into storage.objects(name,bucket_id) values('x','course-media')",
          "insert into public.lesson_material(lesson_id,product,title) values('pd-restricted','placement','restricted')",
        ])
          await assert.rejects(
            rows(query),
            /Administrator access required|row-level security/,
          );
        await as(staff);
        await rows(
          "insert into public.lesson_material(lesson_id,product,title,module_name,body,video_path) values('ve-extra','video','Extra','Studio','Notes','video/private.mp4')",
        );
        await rows(
          "insert into storage.objects(name,bucket_id) values('video/private.mp4','course-media')",
        );
        const id = (
          await rows(
            "select public.admin_save_test(null,'New test',$1,false) as id",
            [questions],
          )
        )[0].id;
        await assert.rejects(
          rows("select public.admin_save_test($1,'Bad',$2,true)", [
            id,
            questions.replace('"correct":2', '"correct":9'),
          ]),
          /correct answer/,
        );
        assert.equal(
          (await rows("select public.admin_test_questions($1) as q", [id]))[0]
            .q[0].correct,
          2,
        );
        await rows("select public.admin_save_test($1,'Ready',$2,true)", [
          id,
          questions,
        ]);
        await assert.rejects(
          rows("select public.admin_save_test($1,'Edit',$2,true)", [
            id,
            questions,
          ]),
          /locked/,
        );
        assert.equal(
          (
            await rows(
              "select * from public.admin_directory('staff@example.com',0,false)",
            )
          ).length,
          1,
        );
        await as(b);
        assert.equal(
          (
            await rows(
              "select * from public.course_outline() where lesson_id='ve-extra'",
            )
          ).length,
          1,
        );
        await admin();
        const reader = (
          await rows(
            "insert into auth.users values(gen_random_uuid()) returning id",
          )
        )[0].id;
        await as(reader);
        assert.equal(
          (
            await rows(
              "select * from public.lesson_material where lesson_id='ve-extra'",
            )
          ).length,
          0,
        );
        assert.equal(
          (
            await rows(
              "select * from storage.objects where name='video/private.mp4'",
            )
          ).length,
          0,
        );
        await as(staff);
        await rows("select public.admin_grant_access($1,'video')", [reader]);
        await as(reader);
        assert.equal(
          (
            await rows(
              "select * from public.lesson_material where lesson_id='ve-extra'",
            )
          ).length,
          1,
        );
        assert.equal(
          (
            await rows(
              "select * from storage.objects where name='video/private.mp4'",
            )
          ).length,
          1,
        );
      },
    );
  } finally {
    await pg.close();
  }
});
