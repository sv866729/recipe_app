# What's cooking

A recipe app that runs in the browser and works offline. Plain HTML, CSS and JavaScript, with no build step.

- Recipes with photos, sections, favorites, "next time" notes and the days each one was made
- A pantry that remembers what is in the kitchen, sorted by section, and shows which recipes it covers
- Ingredients have a separate amount and name
- Ingredients and steps can be marked optional
- A recipe can have versions, such as v1 and v2 or alcoholic and non-alcoholic, with one set as the default
- Tags such as Vegan or Daniel fast, or any she types, to filter by
- Look-alike recipes can be merged into versions of one, and are offered as versions when added, shared or restored
- Restoring a backup adds to what is on the device and never replaces it
- Timers: a step that mentions a time gets a Start button, more can be added to any step, and the countdown stays on screen everywhere in the app
- Pick recipes and get one shopping list, added up and grouped by store section. Ticked things go into the pantry with one tap
- Share a recipe from an iPhone as a link. The recipe travels inside the link itself, without its photo or notes
- One starter recipe that uses every feature, and can be edited or deleted
- A shopping list sorted by store section, which remembers where she moves things
- 300 everyday ingredients to tap or pick from while typing, plus any she adds, kept in the section she picks
- A first-time walk-through, which the ? button runs again
- A monthly reminder to save a backup file

## Hosting

In the repository settings, open Pages, choose "Deploy from a branch", then this branch and `/ (root)`.

## Where things are kept

Recipes and photos stay in the browser's own storage on each device. Nothing is uploaded. The backup file holds everything, photos included, and restoring it adds to what is already there. On iPhone, add the site to the Home Screen before adding recipes, because Safari can clear a site's data when it goes unused.

## Files

- `app.js` screens, storage, photos, sharing and backup
- `kitchen.js` reading ingredient lines, matching and shopping lists. Test with `node --test tests/kitchen.test.js`
- `starters.js` the starter recipe, photo credits and everyday ingredients
- `sw.js` offline support

## License

Free to use, change and share for any noncommercial purpose, under the [PolyForm Noncommercial License 1.0.0](LICENSE). Selling it or using it commercially is not allowed.

Two things in here belong to other people and keep their own licenses: the starter photos are CC BY 2.0, credited in `photos/CREDITS.md`, and the Archivo font is under the SIL Open Font License, in `fonts/`.
