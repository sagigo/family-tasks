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

### Lock (view only)
- A small lock button at the top switches between two modes: locked (view
  only) and open (editing). It protects the lists from small children who
  press things by mistake.
- While locked, nothing can be added, edited, ticked, deleted or restored,
  in the tasks or in the shopping list. Looking around still works.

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
- Locking takes one tap. Unlocking needs a press of about a second, so a
  child's tap doesn't open it.
- The lock belongs to the device: each phone remembers its own state, and
  locking one phone doesn't lock the others or the AI assistants.
- While locked, the link to the family list is hidden.
- When a person is removed, their tasks move to "Everyone".
- Assistants can manage the shopping list as well as the tasks.
- A shopping item is a single line of text, such as "milk x2".
- Times are Israel time.
- On a phone all blocks start open, and a tap on a name closes its block.

## Open for discussion

- Whether the "Instructions for AI assistants" page is the best way to teach
  the assistants. The owner wants to discuss it before it's built.
  A trial is running to see what each assistant can really do. The direction
  being tested: the copied message itself carries the key, the main rules and
  example links; the full instructions are a short plain-text page; and every
  answer includes ready-made links for each task, because some assistants
  can't open a link they wrote themselves.

## Mockup

- Hebrew mockup of all the screens (private to the owner):
  https://claude.ai/artifact/RzzasUY2B9nQocYCLGsm9N

## Not in the first version

- Repeating tasks
- Phone reminders
- More lists besides shopping
