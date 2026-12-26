# Family Tasks: agreed requirements

Everything users see is in Hebrew, right to left. This file is in English
because it is a working document for the owner and Claude.

## Decided by the owner

### Users
- One shared user for the whole family. There are no personal accounts, and
  nobody picks a name on their phone.
- Everyone sees exactly the same page. There is no "my tasks", and the
  system does not record who added or completed a task.
- Family members exist only as names that tasks are assigned to.
- The family list (names and colours) is never hard-coded. It's saved with
  the tasks, and anyone in the family can add, rename, recolour or remove a
  person on the page. Assistants can do the same through links.
- One secret key for the whole family.

### Tasks
- A task has a title, an assignee, an optional due date and time, an
  optional free-text note, and whether it's done.
- The assignee is one family member or "Everyone". A task added without an
  assignee goes to "Everyone".
- One tick completes a task, including an "Everyone" task.
- Done tasks move to a closed "Done" section, where a tick can be undone.
  They are deleted automatically after 2 days.

### Tasks page
- One block per person, plus one for "Everyone".
- Inside each block: overdue tasks first in red, then today's in orange,
  then the rest by date.
- Style: calm and clean. Light background, white cards, plenty of space, a
  soft colour per person.
- Must work well on phones.

### Shopping list
- A separate tab with one shopping list. Items are not assigned to anyone.
- A ticked item is crossed out, then deleted automatically after 2 days.

### AI assistants
- An assistant works only by opening web links. No MCP or plugins.
- The main page links to an "Instructions for AI assistants" page, with
  detailed usage of the links and general guidelines.
- To connect an assistant, a "Copy" button on that page gives a short
  message with one link and the family key. The assistant opens the link and
  reads the full instructions itself.
- Assistants act right away without asking first, including when deleting,
  and then say what they did.

## Assumed by Claude, not confirmed by the owner

- Deleted tasks can be restored for 2 days, because assistants delete
  without asking.
- When a person is removed, their tasks move to "Everyone".
- Assistants can manage the shopping list as well as the tasks.
- A shopping item is a single line of text, such as "milk x2".
- Times are Israel time.
- On a phone all blocks start open, and a tap on a name closes its block.

## Not in the first version

- Repeating tasks
- Phone reminders
- More lists besides shopping
