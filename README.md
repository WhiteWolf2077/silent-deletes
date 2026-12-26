# silent-deletes

You press Delete, the app says "Deleted", you refresh, and it's back.

I ran into this in an open-source CRM made with Lovable. An owner removed somebody from the team, the screen said "Member removed", and that person kept full access ([my fix](https://github.com/alexandre-viverdeia/via-crm/pull/39)). Then I wanted to know how common it is, so I wrote a script and read 179 projects with it.

## Why it happens

Supabase tables have rules for who may read, add, change and delete rows. When a table has no rule for deleting, the database doesn't complain. It answers "ok, 0 rows". The screen only looks for an error, finds none and says it worked. [That's how these rules are meant to work](https://github.com/PostgREST/postgrest/discussions/1844), so the app has to look at what came back.

I looked up the history of the 16 buttons from the table below. 14 of them never worked, because there never was a rule for them. In 10 cases the button was added between about four weeks and seven months after the table, and nobody went back for the missing rule. The other two, both in one project, worked at first and stopped when the rules were tightened.

## What I counted

179 public GitHub projects made with Lovable that keep their database migrations in the repository, as they were on 26 December 2026.

| | |
|---|---|
| delete calls in screens people can reach | 1,212 |
| of these, calls that check whether anything was deleted | 14 (1.2%) |
| calls that save a change | 2,705 |
| of these, calls that check whether anything was saved | 338 (12.5%) |
| projects where I could hold such a call against the table's rules | 118 |
| projects with a button that can't work and says it did | 9, with 16 such buttons |

The script flagged 23 projects and I read all of them. 14 dropped out. Four never call the function outside a test page, four only leave something behind after a delete that does work, in three nothing can be there to delete or the person gets an error anyway, in two the database isn't fully described by the migrations, and in one the item comes back without any message.

**"Delete my account" is the worst spot.** 12 projects have that button. In 3 it calls a server function, which is the right way. In 4 the app says the account is gone or will be, and nothing deletes it. In 3 the button isn't connected to anything. In 2 it ends in an error.

I don't name the projects. I read their public code and rebuilt their databases on my own machine. No live app or database was touched.

## Check your own project

```
npm install
node silent.mjs ../my-app      # a folder with src and supabase/migrations
```

It runs the migrations in an in-memory Postgres, finds the delete and save calls in your screens, puts a row into each table in question and presses the button as a signed-in user. For the small app in `sample`:

```
src/pages/Requests.tsx:6  delete on "requests"
  The table has rules ("Customers see their requests", "Customers add requests", "Customers change their requests"), none of them lets anybody delete a row.
  Tried as a signed-in user with a row of their own: no error, 0 rows deleted, the row is still there.
  In the screen: add .select() at the end of the call and show an error when nothing comes back.
  In the database, if the people from "Customers change their requests" may delete it too:
    create policy "delete for the same people" on public.requests for delete to authenticated using ((auth.uid() = customer_id));
  Tried with that rule: works.
```

Whether those people should be allowed to delete is your decision. The script only shows that the rule would do it.

## What it can't see

- Rules somebody changed in the dashboard and never wrote into a migration.
- A rule that exists but is for somebody else. If only owners may delete and an admin screen tries it, the same thing happens, and the script says nothing. So the numbers above are a lower limit.
- Deletes inside server functions. They usually run with a key that skips the rules.
- Migrations that don't run on a plain Postgres. If a rule was in one of them, the script says nothing about that table.

[support.md](support.md) has the answer to somebody this happened to, the bug report for the people who build the builder, and a help page. `node test.mjs` checks the script against the sample.

MIT licence.
