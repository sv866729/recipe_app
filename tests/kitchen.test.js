const { test } = require('node:test');
const assert = require('node:assert');
const K = require('../kitchen.js');
const p = (s) => { const { qty, unit, key } = K.parse(s); return [qty, unit, key]; };

test('reads amounts, units and names', () => {
  assert.deepEqual(p('2 cans tomatoes'), [2, 'can', 'tomato']);
  assert.deepEqual(p('1 (14 oz) can tomatoes'), [1, 'can', 'tomato']);
  assert.deepEqual(p('1 14-oz can tomatoes'), [1, 'can', 'tomato']);
  assert.deepEqual(p('1 1/2 cups flour'), [1.5, 'cup', 'flour']);
  assert.deepEqual(p('1½ cups flour'), [1.5, 'cup', 'flour']);
  assert.deepEqual(p('½ cup Parmesan, grated'), [0.5, 'cup', 'parmesan']);
  assert.deepEqual(p('3 cloves garlic, minced'), [3, 'clove', 'garlic']);
  assert.deepEqual(p('Handful of parsley'), [1, 'handful', 'parsley']);
  assert.deepEqual(p('200g butter'), [200, 'g', 'butter']);
  assert.deepEqual(p('2-3 large carrots'), [3, '', 'carrot']);
  assert.deepEqual(p('- 2 Tbsp. olive oil'), [2, 'tbsp', 'olive oil']);
  assert.deepEqual(p('Salt to taste'), [null, '', 'salt']);
  assert.deepEqual(p('1 can'), [1, '', 'can']);
  assert.deepEqual(p('0.5 lb steak'), [0.5, 'lb', 'steak']);
});
test('knows when two names mean the same thing', () => {
  const s = (a, b) => K.same(K.tokens(a), K.tokens(b));
  assert.ok(s('onion', 'red onions')); assert.ok(s('yellow onion', 'onion')); assert.ok(s('eggs', 'large egg'));
  assert.ok(s('cheddar cheese', 'cheddar')); assert.ok(s('chicken', 'chicken breasts')); assert.ok(s('tomatoes', 'tomato'));
  assert.ok(!s('butter', 'peanut butter')); assert.ok(!s('milk', 'coconut milk')); assert.ok(!s('chicken', 'chicken broth'));
  assert.ok(!s('hot sauce', 'soy sauce')); assert.ok(!s('tomato', 'tomato sauce')); assert.ok(s('soy sauce', 'low sodium soy sauce'));
  assert.ok(!s('pepper', 'bell peppers')); assert.ok(!s('potato', 'sweet potatoes')); assert.ok(!s('cheese', 'cream cheese'));
});
test('works out what a recipe still needs', () => {
  const r = { ingredients: ['8 oz spaghetti', '1 lb shrimp', '2 tbsp olive oil', 'Salt and pepper', '1 lemon'] };
  assert.deepEqual(K.match(r, ['spaghetti', 'lemons']), { need: ['shrimp'], hit: ['spaghetti', 'lemon'] });
});
test('adds up a shopping list', () => {
  const L = K.shopping([
    { name: 'Soup', ingredients: ['1 onion', '3 cloves garlic', '1/2 cup parmesan', '2 cans tomatoes', '4 cups chicken broth'] },
    { name: 'Tacos', ingredients: ['1 onion', '2 cloves garlic', '1 lb steak', 'Cilantro', '1 tbsp parmesan', '1 tomato'] }], ['garlic']);
  const by = Object.fromEntries(L.map((i) => [i.key, i]));
  assert.equal(by.onion.text, '2 onions'); assert.deepEqual(by.onion.dishes, ['Soup', 'Tacos']); assert.equal(by.onion.aisle, 'Produce');
  assert.equal(by.garlic.text, '5 cloves garlic'); assert.ok(by.garlic.atHome); assert.ok(!by.onion.atHome);
  assert.equal(by.parmesan.text, '3/4 cup parmesan');
  assert.equal(by['canned tomato'].text, '2 cans tomatoes'); assert.equal(by.tomato.text, '1 tomato');
  assert.equal(K.shopping([{ name: 'X', ingredients: ['2 tbsp hot sauce'] }], ['soy sauce'])[0].aisle, 'Pantry');
  assert.equal(by['chicken broth'].aisle, 'Pantry'); assert.equal(by.steak.aisle, 'Meat and fish'); assert.equal(by.cilantro.text, 'Cilantro');
});
test('finds the times in a step', () => {
  assert.deepEqual(K.times('Simmer 15 to 20 minutes, then rest 5 min.'), [900, 300]);
  assert.deepEqual(K.times('Bake 1 hour 15 minutes at 350°F'), [4500]);
  assert.deepEqual(K.times('Bake 1 1/2 hours'), [5400]);
  assert.deepEqual(K.times('Stir for 30 seconds. Let it sit for a minute.'), [30, 60]);
  assert.deepEqual(K.times('Boil 10-minute rice'), [600]);
  assert.deepEqual(K.times('Cook 3 minutes a side, 3 minutes more'), [180]);
  assert.deepEqual(K.times('Add 2 medium onions, 1/4 cup milk and 3 more. Heat to 425°F. Use a small pan.'), []);
});
test('keeps the amount apart from the ingredient', () => {
  const S = (l) => { const x = K.split(l); return [x.amount, x.name]; };
  assert.deepEqual(S('1 1/2 lb ground beef'), ['1 1/2 lb', 'ground beef']);
  assert.deepEqual(S('2 onions, chopped'), ['2', 'onions, chopped']);
  assert.deepEqual(S('1 (14 oz) can tomatoes'), ['1 (14 oz) can', 'tomatoes']);
  assert.deepEqual(S('1 14-oz can tomatoes'), ['1 14-oz can', 'tomatoes']);
  assert.deepEqual(S('a pinch of salt'), ['a pinch', 'salt']);
  assert.deepEqual(S('2 to 3 cloves garlic'), ['2 to 3 cloves', 'garlic']);
  assert.deepEqual(S('Salt'), ['', 'Salt']);
  assert.deepEqual(S('cloves'), ['', 'cloves']);
  assert.deepEqual(S('1/2 tsp\tcloves'), ['1/2 tsp', 'cloves']);
  assert.deepEqual(S(K.join('', '7 Up')), ['', '7 Up']);
  const p = (l) => { const { qty, unit, name } = K.parse(l); return [qty, unit, name]; };
  assert.deepEqual(p('1/2 tsp\tcloves'), [0.5, 'tsp', 'cloves']);
  assert.deepEqual(p('\t7 Up'), [null, '', '7 Up']);
  assert.deepEqual(p('1 lb\tsteak, sliced'), [1, 'lb', 'steak']);
  assert.equal(K.shopping([{ name: 'A', ingredients: ['1 cup\tmilk'] }, { name: 'B', ingredients: ['2 cups milk'] }], [])[0].text, '3 cups milk');
});
test('splitting a starter ingredient does not change what it means', () => {
  for (const r of [...require('../starters.js').STARTERS, ...require('./recipes.js').RECIPES]) for (const l of r.ingredients) {
    const { amount, name } = K.split(l), a = K.parse(l), b = K.parse(K.join(amount, name));
    assert.deepEqual([b.qty, b.unit, b.key], [a.qty, a.unit, a.key], l);
  }
});
test('timers can be added to a step or taken off it', () => {
  assert.deepEqual(K.step('Simmer 15 minutes').timers, [900]);
  assert.deepEqual(K.step('Simmer 15 minutes\t-900,300').timers, [300]);
  assert.deepEqual(K.step('Let it cool\t600').timers, [600]);
  assert.deepEqual(K.step('Let it cool\tjunk,999999999').timers, []);
});
test('search ignores capitals and plurals on both sides', () => {
  for (const q of ['Limes', 'limes', 'LIME', 'lime']) for (const t of ['2 Limes', '1 lime', 'LIMES']) assert.ok(K.finds(q, t), q + ' in ' + t);
  assert.ok(K.finds('Tomato soup', 'soup, 2 TOMATOES')); assert.ok(K.finds('jalapenos', 'Jalapeño')); assert.ok(!K.finds('lime', 'lemon'));
  assert.equal(K.keyOf('Limes'), K.keyOf('lime'));
});
test('guesses the ingredient being typed', () => {
  const N = ['lime', 'lime juice', 'tomatoes', 'canned tomatoes', 'broccoli', 'rice', 'ground beef', 'butter', 'peanut butter'];
  assert.deepEqual(K.suggest('Limes', N), ['lime', 'lime juice']);
  assert.deepEqual(K.suggest('TOM', N), ['tomatoes', 'canned tomatoes']);
  assert.deepEqual(K.suggest('brocoli', N), ['broccoli']);
  assert.deepEqual(K.suggest('beef', N), ['ground beef']);
  assert.deepEqual(K.suggest('x', N), []); assert.deepEqual(K.suggest('', N), []);
});
test('timers can run for hours', () => {
  assert.deepEqual(K.times('Chill for 2 hours'), [7200]); assert.deepEqual(K.times('Cook on low about 8 hours'), [28800]);
  assert.deepEqual(K.times('Let it rise 1 to 2 hours'), [3600]); assert.deepEqual(K.times('Marinate 2 1/2 hrs'), [9000]);
  assert.deepEqual(K.times('Rest 24 hours'), [86400]); assert.deepEqual(K.times('Age 48 hours'), []);
  assert.deepEqual(K.step('Let the dough rise\t43200').timers, [43200]);
});
test('guessing tries the whole phrase, then each word', () => {
  const N = ['salt', 'salted peanuts', 'sea salt', 'sea bass', 'butter', 'peanut butter', 'rice'];
  assert.deepEqual(K.suggest('Sea Salt', N, 9), ['sea salt', 'salt', 'salted peanuts', 'sea bass']);
  assert.equal(K.suggest('salt', N)[0], 'salt'); assert.ok(K.suggest('salt', N).includes('sea salt')); assert.ok(K.suggest('sea', N).includes('sea salt'));
  assert.deepEqual(K.suggest('sea salt', ['salt', 'rice']), ['salt']);
  assert.equal(K.shopping([{ name: 'A', ingredients: ['1 cup butter', '1 cup peanut butter'] }], []).length, 2);
});
test('amounts only take known measurements', () => {
  const ok = { '': '', 2: '2', '1/2 Cup': '1/2 cup', '2 cup': '2 cups', '2 Tablespoons': '2 tbsp', '1 1/2 pounds': '1 1/2 lb', '2c': '2 cups', '1-2 cloves': '1-2 cloves', '1 cups': '1 cup', '½ tsp.': '½ tsp', '2 loaf': '2 loaves', '8 fl. oz': '8 fl oz', pinch: 'pinch', 'a pinch': 'a pinch', 'To taste': 'to taste', '1 (14 oz) can': '1 (14 oz) can', '1 14-oz can': '1 14-oz can' };
  for (const [a, b] of Object.entries(ok)) assert.equal(K.measure(a), b, a);
  for (const bad of ['2 glugs', 'some', 'lots', '2 big', '2 cu', 'steak', '1/2/3', '2 cups steak', 'constructor']) assert.equal(K.measure(bad), null, bad);
  for (const r of [...require('../starters.js').STARTERS, ...require('./recipes.js').RECIPES]) for (const l of r.ingredients) { const x = K.split(l), m = K.measure(x.amount); assert.notEqual(m, null, l); const a = K.parse(l), b = K.parse(K.join(m, x.name)); assert.deepEqual([b.qty, b.unit, b.key], [a.qty, a.unit, a.key], l); }
});
test('guesses the measurement being typed', () => {
  assert.deepEqual(K.measures('2 t').slice(0, 2), ['2 tbsp', '2 tsp']); assert.equal(K.measures('1/2 cu')[0], '1/2 cup');
  assert.equal(K.measures('3 tabelspoon')[0], '3 tbsp'); assert.equal(K.measures('pin')[0], '1 pint'); assert.ok(K.measures('pin').includes('1 pinch'));
  assert.ok(K.measures('2').includes('2 cups')); assert.deepEqual(K.measures(''), []); assert.deepEqual(K.measures('2 zzz'), []); assert.equal(K.measures('to')[0], 'to taste');
  for (const t of ['2', '1/2', '3 c', 'b', '2 s', '4 g', 'fl', '2 l']) for (const m of K.measures(t, 99)) assert.equal(K.measure(m), m, m);
  assert.deepEqual([K.parse('8 fl oz\tmilk').unit, K.parse('8 fl oz milk').name, K.parse('to taste\tsalt').qty], ['fl oz', 'milk', null]);
});
test('ingredients and steps can be optional', () => {
  const l = K.join('1/2 cup', 'walnuts', true), x = K.split(l);
  assert.deepEqual(x, { amount: '1/2 cup', name: 'walnuts', optional: true }); assert.equal(K.parse(l).key, 'walnut'); assert.equal(K.join('', '', true), '');
  for (const t of ['1/2 cup walnuts (optional)', '1/2 cup walnuts, optional', 'Optional: 1/2 cup walnuts']) assert.deepEqual(K.split(t), x, t);
  assert.equal(K.split('1 cup\tmilk').optional, false); assert.equal(K.split('optional').name, 'optional');
  assert.deepEqual(K.match({ ingredients: ['1 cup\tflour', l] }, ['flour']), { need: [], hit: ['flour'] });
  assert.deepEqual(K.match({ ingredients: ['1 cup\tflour', l] }, ['walnuts']), { need: ['flour'], hit: ['walnuts'] });
  assert.deepEqual(K.match({ ingredients: ['1 tbsp\tbutter\toptional', '1 cup\tbutter'] }, []).need, ['butter']);
  const A = { name: 'A', ingredients: [l] }, B = { name: 'B', ingredients: ['1 cup\twalnuts'] };
  assert.equal(K.shopping([A], [])[0].optional, true); assert.deepEqual([K.shopping([A, B], [])[0].optional, K.shopping([A, B], [])[0].text], [false, '1 1/2 cups walnuts']);
  const s = K.step(K.joinStep('Toast the nuts 5 minutes', [-300, 60], true)); assert.deepEqual([s.text, s.timers, s.optional], ['Toast the nuts 5 minutes', [60], true]);
  assert.deepEqual([K.joinStep('Mix', [], false), K.step('Mix').optional], ['Mix', false]);
});

test('the 300 everyday ingredients are listed once each and have a store section', () => {
  const all = Object.values(require('../starters.js').COMMON).flat();
  assert.equal(all.length, 300); assert.equal(new Set(all).size, 300);
  const by = (n) => K.shopping([{ name: 'x', ingredients: ['2\t' + n] }], [])[0].aisle;
  assert.deepEqual(all.filter((n) => by(n) === 'Everything else'), []);
  for (const [n, a] of [['flour tortillas', 'Bread and tortillas'], ['hot dogs', 'Meat and fish'], ['hot dog buns', 'Bread and tortillas'], ['cream of chicken soup', 'Pantry'], ['ginger', 'Produce'], ['ground ginger', 'Pantry'], ['garlic', 'Produce'], ['olive oil', 'Pantry'], ['pepper jack cheese', 'Dairy and eggs']]) assert.equal(by(n), a, n);
});

test('chicken breasts and thighs are separate, and plain chicken could be either', () => {
  const r = (...ingredients) => ({ name: 'x', ingredients }), need = (have, i) => K.match(r(i), [have]).need.length;
  assert.notEqual(K.keyOf('chicken breasts'), K.keyOf('chicken thighs'));
  assert.equal(K.keyOf('Boneless skinless chicken breast fillets'), K.keyOf('chicken breasts'));
  assert.equal(need('chicken thighs', '1 lb chicken breasts, sliced'), 1); assert.equal(need('chicken breasts', '2 lb chicken thighs'), 1);
  assert.equal(need('chicken breasts', '1 lb boneless chicken breast'), 0);
  assert.equal(need('chicken', '2 lb chicken thighs'), 0); assert.equal(need('chicken thighs', '2 lb chicken'), 0);
  assert.equal(need('ground chicken', '1 lb chicken breasts'), 1); assert.equal(need('chicken breasts', '2 cups chicken broth'), 1);
  const list = K.shopping([r('1 lb chicken breasts', '2 lb chicken thighs'), r('1 lb chicken breast')], ['chicken thighs']);
  assert.deepEqual(list.map((e) => [e.key, e.atHome, e.aisle]), [['chicken breast', false, 'Meat and fish'], ['chicken thigh', true, 'Meat and fish']]);
  const all = Object.values(require('../starters.js').COMMON).flat(); assert.equal(new Set(all.map(K.keyOf)).size, 300);
});

test('sections she picked win over the word lists', () => {
  const by = (n, sections) => K.shopping([{ name: 'x', ingredients: [n] }], [], sections)[0].aisle;
  assert.equal(by('2 paper towels'), 'Everything else'); assert.equal(by('2 paper towels', { 'paper towel': 'Pantry' }), 'Pantry');
  assert.equal(by('1 lb Paper Towel', { 'paper towel': 'Pantry' }), 'Pantry'); assert.equal(by('constructor'), 'Everything else');
  for (const [n, a] of [['butter lettuce', 'Produce'], ['firm tofu', 'Produce'], ['dragon fruit', 'Produce'], ['chicken bouillon', 'Pantry'], ['dried apricots', 'Pantry'], ['fennel seeds', 'Pantry'], ['2 tbsp butter', 'Dairy and eggs']]) assert.equal(by(n), a, n);
});

test('the shopping list tells what is in the pantry from basics like salt', () => {
  const L = K.shopping([{ name: 'Tacos', ingredients: ['2\tonions', '1 tsp\tsalt', '1 lb\tground beef'] }], ['onion']);
  const got = (k) => { const i = L.find((x) => x.key === k); return [i.have, i.atHome]; };
  assert.deepEqual(got('onion'), [true, true]);
  assert.deepEqual(got('salt'), [false, true]);
  assert.deepEqual(got('ground beef'), [false, false]);
});

test('alike finds the same dish under different names', () => {
  const R = (name, ...ingredients) => ({ name, ingredients }), bb = R('Banana bread', '3 bananas', '1 cup flour', '1 egg', '1/2 cup sugar');
  for (const n of ['banana bread', 'Bananna Bread', "Mom's best banana bread", 'Banana breads', 'Banana Bread v2']) assert.equal(K.alike(bb, R(n)), 1, n);
  assert.ok(K.alike(bb, R('Chocolate chip banana bread', '3 bananas', '2 cups flour', '1 cup chocolate chips')) > 0);
  assert.ok(K.alike(R('Chili', '1 lb ground beef', '1 onion', '1 can kidney beans'), R('Beef chili', '2 lb ground beef', '1 onion', '2 cans kidney beans')) > 0);
  assert.equal(K.alike(bb, R('Garlic bread', '1 baguette', '4 cloves garlic', '1/2 cup butter')), 0); assert.equal(K.alike(bb, R('Apple crisp', '3 apples')), 0);
  assert.equal(K.alike(R('Soup', '1 onion', '2 carrots'), R('Tomato soup', '2 cans tomatoes', '1 cup cream')), 0);
  const all = require('./recipes.js').RECIPES, odd = []; all.forEach((a, i) => all.slice(i + 1).forEach((b) => { if (K.alike(a, b)) odd.push(a.name + ' / ' + b.name); })); assert.deepEqual(odd, []);
});

test('capitals, spacing and small slips do not hide a match', () => {
  const R = (name) => ({ name, ingredients: [] });
  for (const [a, b] of [['BANANA BREAD', 'banana bread'], ['Bananabread', 'Banana Bread'], ['banana-bread', 'Banana bread'], ['Banaan bread', 'Banana bread'], ['Mac & Cheese', 'mac and cheese'], ['MAC N CHEESE', 'Mac and cheese'], ['Crème Brûlée', 'creme brulee']]) assert.equal(K.alike(R(a), R(b)), 1, a);
  for (const [a, b] of [['Beef stew', 'Beet stew'], ['Pancakes', 'Pound cake'], ['Apple pie', 'Apple crisp']]) assert.equal(K.alike(R(a), R(b)), 0, a);
  for (const t of ['gluten-free', 'GLUTEN FREE', 'GlutenFree', 'gluten  free', 'Gluten frees']) assert.equal(K.tagKey(t), K.tagKey('Gluten free'), t);
  for (const [a, b] of [['Vegitarian', 'Vegetarian'], ['Diary free', 'Dairy free'], ["Daniel's fast", 'Daniel fast'], ['Danial fast', 'Daniel fast'], ['Low carbs', 'Low carb']]) assert.ok(K.tagNear(a, b), a);
  for (const [a, b] of [['Vegan', 'Vegetarian'], ['Dairy free', 'Gluten free'], ['Week 1', 'Week 2'], ['Lunch', 'Brunch'], ['Under 30 minutes', 'Under 20 minutes']]) assert.ok(!K.tagNear(a, b), a);
});

test('word order does not matter', () => {
  const R = (name) => ({ name, ingredients: [] }), hay = 'Banana bread 3 ripe bananas flour';
  for (const n of ['Bread and banana', 'bread & bananas', 'BREAD WITH BANANA', 'bread banana']) { assert.equal(K.alike(R(n), R('Banana bread')), 1, n); assert.ok(K.finds(n, hay), n); }
  assert.ok(K.tagNear('fast Daniel', 'Daniel fast')); assert.ok(!K.finds('bread and apple', hay)); assert.ok(K.finds('and', 'Mac and cheese')); assert.ok(!K.finds('and', 'Soup'));
});
