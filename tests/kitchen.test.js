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
