'use strict';
/* Reading ingredient lines, matching them to what is in the kitchen, and
   adding them up into a shopping list. No page code here, so it can be tested
   with: node --test tests/ */
const Kitchen = (() => {
  const UNITS = {
    cup: 'cup|cups|c', tbsp: 'tbsp|tbsps|tbs|tablespoon|tablespoons', tsp: 'tsp|tsps|teaspoon|teaspoons',
    oz: 'oz|ounce|ounces', lb: 'lb|lbs|pound|pounds', g: 'g|gram|grams', kg: 'kg|kilogram|kilograms',
    ml: 'ml|milliliter|milliliters', l: 'l|liter|liters|litre|litres', pint: 'pint|pints', quart: 'quart|quarts',
    can: 'can|cans|tin|tins', jar: 'jar|jars', bottle: 'bottle|bottles', bag: 'bag|bags', box: 'box|boxes',
    package: 'package|packages|pkg|packet|packets|pack|packs', clove: 'clove|cloves', slice: 'slice|slices',
    stick: 'stick|sticks', bunch: 'bunch|bunches', head: 'head|heads', stalk: 'stalk|stalks', sprig: 'sprig|sprigs',
    handful: 'handful|handfuls', pinch: 'pinch|pinches', dash: 'dash|dashes', piece: 'piece|pieces',
    'fl oz': 'fl oz|fluid ounce|fluid ounces', gallon: 'gallon|gallons|gal', container: 'container|containers|tub|tubs', carton: 'carton|cartons',
    loaf: 'loaf|loaves', ear: 'ear|ears', strip: 'strip|strips', sheet: 'sheet|sheets', scoop: 'scoop|scoops', drop: 'drop|drops',
  };
  const UNIT_OF = {};
  for (const [u, words] of Object.entries(UNITS)) words.split('|').forEach((w) => { UNIT_OF[w] = u; });
  const NO_PLURAL = new Set(['fl oz', 'tbsp', 'tsp', 'oz', 'lb', 'g', 'kg', 'ml', 'l']);
  const FRACTIONS = { '½': 1 / 2, '⅓': 1 / 3, '⅔': 2 / 3, '¼': 1 / 4, '¾': 3 / 4, '⅛': 1 / 8, '⅜': 3 / 8, '⅝': 5 / 8, '⅞': 7 / 8 };

  // Words that describe an ingredient without changing what to buy.
  const FILLER = new Set(('fresh freshly large medium small big chopped minced diced sliced grated shredded crushed peeled '
    + 'ripe whole boneless skinless cooked uncooked raw unsalted salted softened melted cold warm hot finely roughly thinly '
    + 'optional of a an the extra virgin lean organic plain good quality some few heaping packed '
    + 'fillet filet steaks clove leaf').split(' '));
  // Two words that name a different thing from the second word alone.
  const PAIRS = ['peanut butter', 'almond butter', 'apple butter', 'cookie butter', 'cocoa butter', 'coconut milk', 'almond milk', 'oat milk', 'soy milk',
    'condensed milk', 'evaporated milk', 'cream cheese', 'cottage cheese', 'ice cream', 'sour cream', 'coconut cream', 'bell pepper', 'chili pepper', 'cayenne pepper', 'jalapeno pepper',
    'sweet potato', 'green bean', 'green onion', 'spring onion', 'sesame oil', 'coconut oil', 'chili oil', 'truffle oil', 'brown sugar', 'powdered sugar',
    'almond flour', 'coconut flour', 'corn flour', 'rice noodle', 'lemon juice', 'lime juice', 'coconut water', 'rose water', 'hot dog', 'graham cracker',
    'hot sauce', 'soy sauce', 'fish sauce', 'oyster sauce', 'teriyaki sauce', 'barbecue sauce', 'bbq sauce', 'pizza sauce', 'marinara sauce', 'tomato sauce', 'worcestershire sauce', 'apple sauce', 'tomato paste', 'curry paste'];
  const STAPLES = new Set(['salt', 'pepper', 'oil', 'water', 'ice']);

  const singular = (w) => {
    if (w.length < 4 || /(ss|us|is)$/.test(w)) return w;
    if (w === 'leaves') return 'leaf';
    if (w === 'cookies') return 'cookie';
    if (/ies$/.test(w)) return w.slice(0, -3) + 'y';
    if (/(oes|ches|shes|xes|sses)$/.test(w)) return w.slice(0, -2);
    return w.endsWith('s') ? w.slice(0, -1) : w;
  };
  const plural = (name) => {
    if (/s$/i.test(name)) return name;
    if (/loaf$/i.test(name)) return name.slice(0, -1) + 'ves';
    if (/[^aeiou]y$/i.test(name)) return name.slice(0, -1) + 'ies';
    if (/(tomato|potato|ch|sh|x)$/i.test(name)) return name + 'es';
    return name + 's';
  };

  function tokens(name) {
    const words = name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/\([^)]*\)/g, ' ').replace(/,.*$/, '').replace(/\b(to taste|for serving|for garnish|as needed)\b/g, ' ')
      .replace(/[^a-z0-9& -]/g, ' ').split(/[\s-]+/).filter(Boolean).map(singular);
    let t = ' ' + words.join(' ') + ' ';
    for (const p of PAIRS) t = t.replace(` ${p} `, ` ${p.replace(' ', '_')} `);
    const all = t.trim().split(' ').filter(Boolean);
    const kept = all.filter((w) => !FILLER.has(w));
    return kept.length ? kept : all;
  }

  function number(s) {
    let total = 0, m;
    s = s.replace(/[½⅓⅔¼¾⅛⅜⅝⅞]/g, (f) => ' ' + FRACTIONS[f] + ' ').trim();
    for (const part of s.split(/\s+/)) total += (m = part.match(/^(\d+)\/(\d+)$/)) ? (+m[2] ? m[1] / m[2] : 0) : +part || 0;
    return total;
  }

  // A saved ingredient is "amount<tab>ingredient", with "<tab>optional" on the end when it can be left out. Lines without the tab (starters, pasted lists,
  // older recipes) are split by looking for a number and a measuring word at the start.
  const AMOUNT = new RegExp('^(?:(?:NUM(?:\\s*(?:-|–|to)\\s*NUM)?(?![\\d/])\\s*(?:\\([^)]*\\)\\s*)?(?:\\d+(?:\\.\\d+)?[\\s-]*(?:oz|ounce|g|ml|lb)\\.?\\s+(?=(?:can|jar|bag|box|package|bottle)s?\\b))?(?:(?:UNIT)\\b\\.?(?=\\s))?)|(?:an?\\s+)?(?:UNIT)\\b\\.?(?=\\s))'
    .replaceAll('NUM', '(?:\\d+\\s+\\d+\\/\\d+|\\d+\\/\\d+|\\d*\\.\\d+|\\d+\\s*[½⅓⅔¼¾⅛⅜⅝⅞]?|[½⅓⅔¼¾⅛⅜⅝⅞])').replaceAll('UNIT', Object.values(UNITS).join('|')), 'i');
  function split(line) {
    const at = line.indexOf('\t');
    if (at >= 0) { const optional = /\toptional$/.test(line.slice(at + 1)); return { amount: line.slice(0, at).trim(), name: line.slice(at + 1).replace(/\toptional$/, '').replace(/\t/g, ' ').trim(), optional }; }
    const bare = line.trim().replace(/^optional\s*:\s*|\s*\(\s*optional\s*\)$|\s*,\s*optional$/i, ''), optional = bare !== line.trim() && !!bare;
    const s = (bare || line).trim().replace(/^[-*•·]\s*/, '').replace(/\u2044/g, '/').replace(/\s+/g, ' '), m = s.match(AMOUNT), name = m ? s.slice(m[0].length).trim().replace(/^of\s+/i, '') : '';
    return name ? { amount: m[0].trim(), name, optional } : { amount: '', name: s, optional };
  }
  const join = (amount, name, optional) => { amount = amount.replace(/\s+/g, ' ').trim(); name = name.replace(/\s+/g, ' ').trim(); const l = name ? amount + '\t' + name : amount && '\t' + amount; return l && optional ? l + '\toptional' : l; };

  // Amounts are a number, a measurement from the list above, or both. Nothing made up, so lists can be added together.
  const COUNT = /^((?:\d+\s+\d+\/\d+|\d+\/\d+|\d*\.\d+|\d+\s*[½⅓⅔¼¾⅛⅜⅝⅞]?|[½⅓⅔¼¾⅛⅜⅝⅞])(?:\s*(?:-|–|to)\s*(?:\d+\s+\d+\/\d+|\d+\/\d+|\d*\.\d+|\d+\s*[½⅓⅔¼¾⅛⅜⅝⅞]?|[½⅓⅔¼¾⅛⅜⅝⅞]))?(?![\d/.]))?\s*(.*)$/i;
  const readAmount = (typed) => { const m = typed.replace(/\u2044/g, '/').replace(/\s+/g, ' ').trim().match(COUNT); return { count: (m[1] || '').trim(), word: m[2].toLowerCase().replace(/\./g, '').trim() }; };
  const withUnit = (count, u) => (count ? count + ' ' : '') + (count && !NO_PLURAL.has(u) && number(count.split(/\s*(?:-|–|to)\s*/i).pop()) > 1 ? plural(u) : u);
  // The tidy form of an amount, or null if it is not one we know.
  function measure(typed) {
    const s = typed.replace(/\s+/g, ' ').trim(), { count, word } = readAmount(s);
    if (!word) return count;
    if (word === 'to taste' && !count) return word;
    if (Object.hasOwn(UNIT_OF, word)) return withUnit(count, UNIT_OF[word]);
    const x = split(s + ' x'); return x.name === 'x' && x.amount === s ? s : null; // "1 (14 oz) can", "a pinch"
  }
  function measures(typed, limit = 6) {
    const { count, word } = readAmount(typed); if (!count && !word) return [];
    let units = ['cup', 'tbsp', 'tsp', 'lb', 'oz', 'can'];
    if (word) {
      const slip = word.length > 6 ? 2 : word.length > 3 ? 1 : 0, score = (u) => Math.min(...UNITS[u].split('|').map((w) => (w === word ? 0 : w.startsWith(word) ? 1 : slip && apart(word, w, slip) <= slip ? 2 : 9)));
      units = Object.keys(UNITS).filter((u) => score(u) < 9).sort((a, b) => score(a) - score(b));
    }
    const out = units.map((u) => withUnit(count || '1', u));
    if (!count && word.length > 1 && 'to taste'.startsWith(word)) out.unshift('to taste');
    return out.filter((t) => t !== typed.trim()).slice(0, limit);
  }

  // A saved step is its text, then an optional tab and timer changes in seconds: "300" adds one, "-600" hides one found in the text. "optional" goes there too.
  function step(line) {
    const [text, extra = ''] = line.split('\t'), edits = extra.split(',').map(Number).filter((n) => Number.isInteger(n) && Math.abs(n) >= 1 && Math.abs(n) <= 86400);
    const timers = times(text).filter((t) => !edits.includes(-t));
    for (const n of edits) if (n > 0 && !timers.includes(n)) timers.push(n);
    return { text, edits, timers, optional: extra.split(',').includes('optional') };
  }
  const joinStep = (text, edits, optional) => { const extra = [...edits, ...(optional ? ['optional'] : [])]; return text + (extra.length ? '\t' + extra : ''); };

  function parse(line) {
    if (line.includes('\t')) { // she said which part is which, so nothing is guessed
      const { amount, name, optional } = split(line), a = amount ? parse(amount + ' x') : { qty: null, unit: '' }, bare = name.replace(/\([^)]*\)/g, ' ').replace(/,.*$/, '').replace(/\s+(to taste|for serving|for garnish|as needed)$/i, '').replace(/\s+/g, ' ').trim(), t = tokens(bare);
      return { qty: a.qty, unit: a.unit, name: bare, tokens: t, key: t.join(' '), optional: optional || /\boptional\b/i.test(name) };
    }
    const N = '(?:\\d+\\s+\\d+\\/\\d+|\\d+\\/\\d+|\\d*\\.\\d+|\\d+\\s*[½⅓⅔¼¾⅛⅜⅝⅞]?|[½⅓⅔¼¾⅛⅜⅝⅞])';
    let s = line.trim().replace(/^[-*•·]\s*/, '').replace(/\([^)]*\)/g, ' ').replace(/\u2044/g, '/').replace(/\s+/g, ' ').trim();
    let qty = null, unit = '';
    const m = s.match(new RegExp(`^(${N})(?:\\s*(?:-|–|to)\\s*(${N}))?(?![\\d/])\\s*`, 'i'));
    if (m) { qty = number(m[2] || m[1]); s = s.slice(m[0].length); }
    // "1 14-oz can tomatoes": the size of the can is not an amount to add up.
    s = s.replace(/^\d+(\.\d+)?[\s-]*(oz|ounce|g|ml|lb)\.?\s+(?=(can|jar|bag|box|package|bottle)s?\b)/i, '');
    const u = s.match(/^(fl\.? oz|fluid ounces?|[a-z]+)\.?(?:\s+|$)/i); if (u) u[1] = u[1].replace(/^fl\./i, 'fl');
    if (u && UNIT_OF[u[1].toLowerCase()] && s.length > u[0].length) {
      unit = UNIT_OF[u[1].toLowerCase()]; s = s.slice(u[0].length); if (qty === null) qty = 1;
    }
    const name = s.replace(/^of\s+/i, '').replace(/,.*$/, '').replace(/\s+(to taste|for serving|for garnish|as needed)$/i, '').trim();
    const t = tokens(name);
    return { qty, unit, name, tokens: t, key: t.join(' '), optional: /\boptional\b/i.test(line) };
  }

  const endsWith = (a, b) => b.length <= a.length && b.every((w, i) => w === a[a.length - b.length + i]);
  // Breasts and thighs are different things to buy, but plain "chicken" could be either.
  const CUTS = new Set(['breast', 'thigh', 'drumstick']);
  const cut = (t) => t.length > 1 && CUTS.has(t[t.length - 1]);
  // "onion" covers "red onion" and the other way round; "butter" does not cover "peanut butter".
  function same(a, b) {
    const drop = (t) => (t.length > 1 && t[t.length - 1] === 'cheese' ? t.slice(0, -1) : t);
    a = drop(a); b = drop(b);
    if (cut(b) && !cut(a)) [a, b] = [b, a];
    if (cut(a) && !cut(b)) return b.length > 0 && endsWith(a.slice(0, -1), b);
    return a.length > 0 && b.length > 0 && (endsWith(a, b) || endsWith(b, a));
  }
  const isStaple = (item) => item.key.split(/ and | & /).every((k) => STAPLES.has(k.split(' ').pop()));

  // What a recipe still needs. Salt, pepper, oil and water are taken for granted, and optional things are never missing.
  function match(recipe, have) {
    const got = have.map(tokens), seen = new Set(), need = [], hit = [];
    for (const it of recipe.ingredients.map(parse).sort((a, b) => a.optional - b.optional)) {
      if (!it.key || seen.has(it.key) || isStaple(it)) continue;
      seen.add(it.key);
      const has = got.some((h) => same(h, it.tokens));
      if (has || !it.optional) (has ? hit : need).push(it.name.toLowerCase());
    }
    return { need, hit };
  }

  const AISLES = [
    // Names whose words would otherwise put them in the wrong place.
    ['Bread and tortillas', /\b(tortilla|bun|english muffin|croissant)\b/],
    ['Frozen', /\b(french fry|tater tot|puff pastry|pie crust)\b/],
    ['Meat and fish', /\btuna steak\b/],
    ['Produce', /\b(lettuce|tofu|tempeh|kimchi)\b/],
    ['Dairy and eggs', /\bpepper jack\b/],
    ['Pantry', /\b(soup|(white|refried|navy|cannellini) bean|ground ginger|cayenne_pepper|green chile|artichoke heart|sriracha|dressing|pesto|tahini|spray|molass|shortening|gelatin|marshmallow|graham_cracker|sprinkle|coconut|date|clove|bay|allspice|coriander|olive|pickle|caper|fettuccine|linguine|orzo|barley|cornmeal|grit|granola|applesauce|bouillon|gochujang|miso|sauerkraut|hummus|tortellini|ravioli|gnocchi)\b/],
    ['Pantry', /\b(broth|stock|\w*paste|\w*sauce|powder|dried|canned|flour|sugar|brown_sugar|powdered_sugar|honey|syrup|vinegar|oil|sesame_oil|coconut_oil|rice|pasta|spaghetti|noodle|rice_noodle|macaroni|penne|lasagna|oat|cereal|lentil|chickpea|quinoa|couscous|yeast|baking|vanilla|cinnamon|cumin|paprika|oregano|turmeric|nutmeg|curry|spice|seasoning|cocoa|chocolate|chip|nut|walnut|pecan|almond|cashew|peanut|peanut_butter|raisin|seed|cornstarch|ketchup|mustard|mayonnaise|mayo|salsa|coconut_milk|condensed_milk|evaporated_milk|jam|jelly|breadcrumb|cracker|tuna|salt|pepper|black bean|kidney bean|pinto bean)\b/],
    ['Frozen', /\b(frozen|ice_cream|ice)\b/],
    ['Meat and fish', /\b(chicken|beef|steak|pork|bacon|sausage|ham|turkey|lamb|veal|mince|meatball|salmon|halibut|lobster|shrimp|prawn|fish|cod|tilapia|crab|scallop|pepperoni|chorizo|hot_dog|prosciutto)\b/],
    ['Dairy and eggs', /\b(milk|cream|sour_cream|cream_cheese|cottage_cheese|cheese|butter|yogurt|yoghurt|egg|parmesan|cheddar|mozzarella|feta|ricotta|buttermilk|almond_milk|oat_milk|soy_milk|half and half|monterey jack|provolone)\b/],
    ['Bread and tortillas', /\b(bread|dough|tortilla|bun|bagel|baguette|pita|roll|naan|crouton)\b/],
    ['Produce', /\b(onion|green_onion|spring_onion|garlic|tomato|potato|sweet_potato|carrot|celery|lettuce|spinach|kale|cabbage|broccoli|cauliflower|bell_pepper|chili_pepper|jalapeno|jalapeno_pepper|cucumber|zucchini|squash|pumpkin|mushroom|corn|pea|green_bean|bean|asparagus|eggplant|avocado|lemon|lime|lemon_juice|lime_juice|orange|apple|banana|berry|blueberry|strawberry|raspberry|blackberry|cranberry|grape|peach|pear|mango|pineapple|melon|cherry|plum|parsley|cilantro|basil|mint|dill|thyme|rosemary|sage|chive|ginger|leek|shallot|radish|beet|salad|arugula|herb|brussel sprout|sprout|bok choy|okra|turnip|watermelon|cantaloupe|kiwi|pomegranate|grapefruit|nectarine|dragon fruit|star fruit|passion fruit|papaya|guava|apricot|fig|lychee|jicama|fennel|artichoke|parsnip|rutabaga|collard green|swiss chard|chard|endive|watercress|tarragon|lemongrass|clementine|tangerine)\b/],
  ];
  const ORDER = ['Produce', 'Meat and fish', 'Dairy and eggs', 'Bread and tortillas', 'Pantry', 'Frozen', 'Everything else'];
  const aisle = (item) => {
    if (item.unit === 'can' || item.unit === 'jar') return 'Pantry';
    const hit = AISLES.find(([, re]) => re.test(item.key));
    return hit ? hit[0] : 'Everything else';
  };

  function amount(n) {
    const whole = Math.floor(n + 0.02), rest = n - whole;
    if (rest < 0.02) return String(whole);
    for (const [d, m] of [[2, 1], [3, 1], [3, 2], [4, 1], [4, 3], [8, 1], [8, 3], [8, 5], [8, 7]]) {
      if (Math.abs(rest - m / d) < 0.02) return (whole ? whole + ' ' : '') + m + '/' + d;
    }
    return String(Math.round(n * 100) / 100);
  }

  // Cups with spoons, or pounds with ounces, become one amount, rounded up to a quarter.
  const FAMILIES = [['cup', { cup: 1, tbsp: 1 / 16, tsp: 1 / 48 }], ['tbsp', { tbsp: 1, tsp: 1 / 3 }], ['lb', { lb: 1, oz: 1 / 16 }]];
  function combine(sums) {
    for (const [big, rates] of FAMILIES) {
      const used = Object.keys(rates).filter((u) => sums.has(u));
      if (used.length < 2 || !sums.has(big)) continue;
      const total = used.reduce((t, u) => t + sums.get(u) * rates[u], 0);
      used.forEach((u) => sums.delete(u));
      sums.set(big, Math.ceil(total * 4 - 0.01) / 4);
    }
  }

  // One line per ingredient across all the recipes: [{ key, text, aisle, dishes, have, atHome }]; have is in the pantry, atHome also counts salt and oil
  // sections: { key: section } for the ones she sorted herself. They win over the word lists.
  function shopping(recipes, have, sections = {}) {
    const got = have.map(tokens), all = new Map();
    for (const r of recipes) for (const line of r.ingredients) {
      const it = parse(line);
      if (!it.key) continue;
      const key = (it.unit === 'can' ? 'canned ' : '') + it.key; // canned and fresh tomatoes are two things to buy
      let e = all.get(key);
      if (!e) all.set(key, e = { key, name: it.name, sums: new Map(), dishes: [], optional: true, aisle: Object.hasOwn(sections, key) ? sections[key] : aisle(it), have: got.some((h) => same(h, it.tokens)), staple: isStaple(it) });
      if (!it.optional) e.optional = false; // needed by one recipe is needed
      if (it.qty !== null) e.sums.set(it.unit, (e.sums.get(it.unit) || 0) + it.qty);
      if (!e.dishes.includes(r.name)) e.dishes.push(r.name);
    }
    return [...all.values()].map((e) => {
      combine(e.sums);
      const parts = [...e.sums].map(([u, n]) => amount(n) + (u ? ' ' + (n > 1.02 && !NO_PLURAL.has(u) ? plural(u) : u) : ''));
      const only = e.sums.size === 1 && e.sums.has('') && e.sums.get('') > 1.02;
      const name = only ? plural(e.name) : e.name;
      const text = parts.length ? parts.join(' + ') + ' ' + name : name.charAt(0).toUpperCase() + name.slice(1);
      return { key: e.key, name: e.name.toLowerCase(), text, aisle: e.aisle, dishes: e.dishes, have: e.have, atHome: e.have || e.staple, optional: e.optional };
    });
  }

  // Times mentioned in a step: "Simmer 15 to 20 minutes" gives one timer for 15, so there is time to check it.
  function times(text) {
    const N = '(\\d+\\s+\\d\\/\\d|\\d+\\/\\d+|\\d+(?:\\.\\d+)?\\s*[½⅓⅔¼¾]?|[½⅓⅔¼¾]|\\ban?\\b)', U = '(hours?|hrs?|hr|h|minutes?|mins?|min|m|seconds?|secs?|sec|s)\\b\\.?';
    const re = new RegExp(N + '(?:\\s*(?:-|–|to|or)\\s*' + N + ')?[\\s-]*' + U + '(?:\\s*(?:and\\s+)?(\\d+)\\s*(?:minutes?|mins?|min)\\b)?', 'gi');
    const out = [];
    for (const m of text.matchAll(re)) {
      if (/^an?$/i.test(m[1]) && m[3].length < 3) continue;
      const each = { h: 3600, m: 60, s: 1 }[m[3][0].toLowerCase()], n = /^an?$/i.test(m[1]) ? 1 : number(m[1]);
      const secs = Math.round(n * each + (each === 3600 && m[4] ? m[4] * 60 : 0));
      if (secs >= 5 && secs <= 24 * 3600 && !out.includes(secs)) out.push(secs);
    }
    return out;
  }

  // Search: both sides in lower case, without accents, and singular, so Limes, limes and lime are one word.
  const plain = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const words = (s) => plain(s).split(/[^a-z0-9&]+/).filter(Boolean);
  const GLUE = new Set(['and', '&', 'with', 'the', 'of', 'a', 'an', 'n']);
  function finds(query, text) {
    const hay = plain(text) + ' ' + words(text).map(singular).join(' ');
    const all = words(query), q = all.filter((w) => !GLUE.has(w)); // "bread and banana" finds Banana bread
    return (q.length ? q : all).every((w) => hay.includes(w) || hay.includes(singular(w)));
  }
  // The separate words of a longer search, for guessing: "sea salt" also looks for "sea" and "salt".
  const parts = (query) => { const w = words(query); return w.length < 2 ? [] : [...new Set(w.map(singular))].filter((x) => x.length > 2 && !FILLER.has(x)); };
  const keyOf = (name) => tokens(name).join(' ');

  // How many letters apart two words are, giving up past max.
  function apart(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const next = [i];
      for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      row = next;
    }
    return row[b.length];
  }
  // Ingredients already known that look like what is being typed, best guess first. Small spelling slips count.
  function suggest(typed, names, limit = 4) {
    const q = words(typed).map(singular).join(' '); if (q.length < 2) return [];
    const slip = q.length > 7 ? 2 : q.length > 4 ? 1 : 0, each = parts(typed), out = [];
    names.forEach((name, i) => {
      const n = words(name).map(singular).join(' ');
      // Separate words come after the whole phrase; the last word counts most, since "sea salt" is a salt.
      const hits = each.filter((w) => (' ' + n).includes(' ' + w)), loose = hits.length ? (hits.includes(each.at(-1)) ? 4 : 5) - hits.length / 10 : -1;
      const score = n === q ? 0 : n.startsWith(q) ? 1 : (' ' + n).includes(' ' + q) ? 2 : slip && apart(q, n, slip) <= slip ? 3 : loose;
      if (score >= 0) out.push({ name, score, i });
    });
    return out.sort((a, b) => a.score - b.score || a.name.length - b.name.length || a.i - b.i).slice(0, limit).map((o) => o.name);
  }

  // How alike two recipes are, from 0 to 1, by the words in their names and what goes in them.
  const PLAIN = new Set('the a an and & n with of my our mom dad grandma grandmother best easy quick simple classic homemade recipe version copy original old new favorite good s v'.split(' '));
  const nameWords = (n) => { const w = words(n.replace(/['’]s\b/g, '')).map(singular), k = w.filter((x) => !PLAIN.has(x) && !/^v?\d+$/.test(x)); return [...new Set(k.length ? k : w)]; };
  // The same word but for one slip: a wrong, missing or extra letter, or two swapped. Numbers have to match.
  const near = (a, b) => a === b || (Math.min(a.length, b.length) > 4 && a[0] === b[0] && a.replace(/\D/g, '') === b.replace(/\D/g, '') && (apart(a, b, 1) <= 1 || (a.length === b.length && apart(a, b, 2) <= 2 && [...a].sort().join('') === [...b].sort().join(''))));
  function alike(a, b) {
    let [A, B] = [nameWords(a.name), nameWords(b.name)]; if (A.length > B.length) [A, B] = [B, A]; if (!A.length) return 0;
    if (A.length !== B.length && near(A.join(''), B.join(''))) return 1; // "Bananabread"
    const hit = A.filter((x) => B.some((y) => near(x, y))).length; if (!hit) return 0;
    if (hit === A.length && A.length === B.length) return 1;
    let [I, J] = [a, b].map((r) => r.ingredients.map(parse).filter((i) => i.key && !isStaple(i))); if (I.length > J.length) [I, J] = [J, I];
    const share = I.length ? I.filter((x) => J.some((y) => same(x.tokens, y.tokens))).length / I.length : null;
    if (hit === A.length && A.length > 1) return share !== null && share < 0.25 ? 0 : 0.8;
    return share >= 0.6 && (hit === A.length || hit / B.length >= 0.5) ? 0.5 : 0;
  }

  // One key for every way of writing a tag: Gluten free, gluten-free and GlutenFree.
  const tagKey = (t) => { const w = words(t.replace(/['’]s\b/g, '')).map(singular).join(''); return w || t.trim().toLowerCase(); };
  const sortWords = (t) => words(t).map(singular).filter((w) => !GLUE.has(w)).sort().join(' ');
  const tagNear = (a, b) => near(tagKey(a), tagKey(b)) || sortWords(a) === sortWords(b);

  return { alike, tagKey, tagNear, measure, measures, finds, keyOf, suggest, split, join, step, joinStep, times, isStaple, parse, tokens, same, match, shopping, amount, ORDER };
})();
if (typeof module !== 'undefined') module.exports = Kitchen;
