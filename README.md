# lilak_rack

The rack services of the [LILAK Web Portal](https://github.com/lilak-project): research records
kept as dense tables (racks) that share one set of tags.

| folder | what |
|---|---|
| `activities/` | activities — talks, meetings, travel — and their calendar |
| `authors/` | people, affiliations and author groups |
| `reference_manager/` | papers and journals |
| `inventory/` | equipment and assets |
| `note/` | notes and to-dos (markdown, `#tags`, `+projects`) |
| `project_manager/` | projects: a set of tags gathered across every service |
| `inbox/` | candidates (mail, agents' proposals, jobs) waiting for a person's yes before they are made |
| `paperwork/` | purchases, and trip plans and reports filled into the office's hwpx forms ([`lilak_paperwork`](https://github.com/lilak-project/lilak_paperwork), a submodule; installed on its own) |
| `mail/` | one person's mailbox, managers only ([`lilak_mail`](https://github.com/lilak-project/lilak_mail), a submodule; installed on its own) |
| `racklist/` | the frame every service above is drawn with (table, editors, calendar, tags, trash) |
| `rackstore/` | the backend they share: one record per file, trash, tags, folders (`pip install -e rackstore`) |
| `seed/` | each service's portal manifest |
| `scripts/new-rack-service.mjs` | a new rack service from a declaration |

The log bundle ([`lilak_log`](https://github.com/lilak-project/lilak_log): logbook, parameters) is drawn
with the same `racklist`/`rackstore` but installs, builds and shares its tags on its own.

**The menu column (`racklist/menu.jsx` MenuRow):** the sections every tab has — the service (+new, reload,
settings), then the tabs — stand first and never move; what one tab adds (a filter, picking, a tags tab's kind,
scope and new project, merging) is an `extra` section with its own ground, always under them.
Buttons keep to one line.

**Button widths (`--rk-swap-w`, toolbox's, 4.75em):** a button is as wide as its word, and no word is longer
than toolbox — close and flow stay small. A button whose word changes as it is pressed (lock/unlock,
compact/full, folders/files, copy/copied) wears `className="rl-btn rl-swap"` and is exactly toolbox wide, so
pressing it moves neither it nor the buttons after it (a longer word is cut with …; the `title` gives it whole).
A new such button gets the class; none sizes itself.

They install **together** — from the portal's Service Manager ("rack services"), which clones this
checkout into the portal's stack (`web_service/lilak_rack`), builds each service and registers all
of them. A service is a `def.js` declaration fed to `<RackService>` (`racklist/service.jsx`), plus a
30-line backend on `rackstore`.

Runs inside the portal only: sign-in, the `/pp/<service>/<project>/` proxy, and sync come from the
portal; fonts and the language choice from the shared kit
[`lilak_ui`](https://github.com/lilak-project/lilak_ui) (aliased as `lilak-ui`, `LILAK_UI_PATH`).

```bash
npm install && npx vitest run                      # racklist tests
python3 -W ignore tests/test_store_security.py     # rackstore tests (portal venv)
```
