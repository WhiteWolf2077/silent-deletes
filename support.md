# Three texts for the support desk

The customer is made up, the numbers are from the README.

## Answer to the customer

> i delete a booking, it says deleted, i refresh and its back again!! is my data broken?

Hi Ana,

your data is fine. The delete never reached it.

Your bookings table has rules for who can see, add and change a booking, and none for who can delete one. The database ignores such a request without an error, and your app takes that as a yes.

Please paste this into the chat of your project:

> The app says "Deleted" but the booking comes back after a refresh. Add a row-level security policy so that customers can delete their own bookings and nobody else's. Then change the delete in the screen so it checks whether a row was really deleted, and shows an error if none was.

Before you do, decide whether customers may also delete a booking that's already confirmed. If not, say so in the same message.

Then delete one test booking and refresh. If it's back again, write to me and I'll go through the rule with you.

## Bug report for the product team

**Apps say "Deleted" when the table has no rule for deleting**

*What people see.* The success message appears, the item disappears, and after a refresh it's back. With "Delete my account" nobody refreshes, so nobody finds out.

*How often.* In 179 public projects, 14 of 1,212 delete calls check whether anything was deleted. 9 projects have buttons that can't work and say they did, 16 in total. Of 12 projects with a "Delete my account" button, 4 say the account is gone or will be, and it isn't.

*Steps.*
1. Make a table with rules for select, insert and update.
2. In a later message, ask for a delete button.
3. Press it and refresh.

*Cause.* The rules get written with the table and the button comes later, in 10 of the 16 cases about four weeks or more. Two buttons worked at first and broke when the rules were tightened. The API answers 204 without an error when the rules filter everything out, and the generated code only looks at `error`.

*What I'd change.*
1. When the agent writes `.delete()` or `.update()`, it looks for a rule for that command. If there is none, it asks the user who may do it, because that's a decision about people's data.
2. Generated calls end in `.select()` and treat an empty answer as a failure.
3. A check like `silent.mjs` runs before publishing.

*How we'd know it worked.* The share of delete calls that check their result, and the number of tickets with "comes back" or "still there" in them.

## Help page

**I delete something and it comes back**

Your app has one rule for each thing a person can do with a table: see, add, change, delete. If the rule for deleting is missing, the database ignores the request and doesn't say so.

1. Refresh the page after deleting. If the item is back, this page is for you. If it stays away, everything works.
2. Decide who may delete it: only the person who made it, or admins too?
3. Tell the chat: "Deleting [the item] doesn't work, it comes back after a refresh. Add a row-level security policy so that [who] can delete it. In the screen, check whether a row was really deleted and show an error if not."
4. Delete a test item and refresh again. Then sign in as somebody who shouldn't be able to delete it and try the same.

It's the same when a change you saved is gone after a refresh. Write "change" in place of "delete".
