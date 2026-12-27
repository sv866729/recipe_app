'use strict';
/* The one recipe the app comes with. It uses every feature, so there is something to try, and the walk-through points at it.
   It is copied in once, on first use, and can be edited or deleted like any other. */
const SAMPLE = 'starter-banana-bread';
const STARTERS = [
  { id: SAMPLE, version: 'Classic', created: 0, note: 'One more banana.', extra: ['1/2 cup\twalnuts, chopped\toptional'], fold: 'Fold in the walnuts.\toptional' },
  { id: SAMPLE + '-chocolate', version: 'Chocolate chip', created: 1, note: '', extra: ['3/4 cup\tchocolate chips'], fold: 'Fold in the chocolate chips.' },
].map(({ extra, fold, ...r }) => ({
  ...r, group: SAMPLE, name: 'Banana bread', section: 'Dessert', serves: '10', time: '1 hr 10 min', fav: false, photo: null, made: [], updated: 0,
  ingredients: ['3\tripe bananas', '1/3 cup\tbutter, melted', '3/4 cup\tsugar', '1\tegg', '1 tsp\tvanilla extract', '1 tsp\tbaking soda', '1 1/2 cups\tflour', '1/4 tsp\tsalt', ...extra],
  steps: ['Heat the oven to 350°F and butter a loaf pan.', 'Mash the bananas and stir in the butter.', 'Mix in the sugar, egg and vanilla.', 'Stir in the baking soda, salt and flour until just mixed.', fold, 'Bake 50 to 60 minutes, until a toothpick comes out clean.', 'Cool in the pan for 10 minutes.'],
}));

// Photos for the starter recipes, including ones earlier versions of the app came with: [photographer, original]. All CC BY 2.0, resized. See photos/CREDITS.md
const STARTER_PHOTOS = {
  'starter-spaghetti-meat-sauce': ["Iain Cameron", "https://www.flickr.com/photos/igcameron/16731607164"],
  'starter-beef-tacos': ["Alper Çuğun", "https://www.flickr.com/photos/alper/12188586455"],
  'starter-sheet-pan-chicken': ["Naotake Murayama", "https://www.flickr.com/photos/naotakem/8574009864"],
  'starter-chicken-stir-fry': ["kae71463", "https://www.flickr.com/photos/75231152@N00/6866907857"],
  'starter-garlic-butter-shrimp-pasta': ["jeffreyw", "https://www.flickr.com/photos/jeffreyww/15389420838"],
  'starter-baked-salmon': ["Hungry Dudes", "https://www.flickr.com/photos/twohungrydudes/5376467725"],
  'starter-homemade-pizza': ["Joy", "https://www.flickr.com/photos/joyosity/9138383894"],
  'starter-meatloaf': ["Kitchen Life of a Navy Wife", "https://www.flickr.com/photos/51047615@N06/8357818363/"],
  'starter-black-bean-quesadillas': ["Krista", "https://www.flickr.com/photos/scaredykat/477850958"],
  'starter-mac-and-cheese': ["Selena N. B. H.", "https://www.flickr.com/photos/moonlightbulb/4408234882"],
  'starter-slow-cooker-pulled-pork': ["Joel Kramer", "https://www.flickr.com/photos/75001512@N00/9650147860"],
  'starter-fried-rice': ["Candy Beauchamp", "https://www.flickr.com/photos/candyb/4654399883"],
  'starter-tomato-soup': ["dirt", "https://www.flickr.com/photos/dirt/406107725"],
  'starter-chicken-noodle-soup': ["Carol VanHook", "https://flickr.com/97651299@N00/16175473916"],
  'starter-beef-chili': ["Scatteredmom", "https://www.flickr.com/photos/cookienotes/3981457099"],
  'starter-lentil-soup': ["Salvatore D'Alia", "https://www.flickr.com/photos/saldalia/8252384965"],
  'starter-fluffy-pancakes': ["Arnold Gatilao", "https://www.flickr.com/photos/arndog/6696810207"],
  'starter-scrambled-eggs-toast': ["jules", "https://www.flickr.com/photos/stone-soup/4416334574"],
  'starter-overnight-oats': ["Rachel Hathaway", "https://www.flickr.com/photos/rachelhathaway/6835999820"],
  'starter-french-toast': ["Ralph Daily", "https://www.flickr.com/photos/ralphandjenny/16251867289"],
  'starter-garlic-green-beans': ["Samson Loo", "https://www.flickr.com/photos/sql_samson/4249525812"],
  'starter-mashed-potatoes': ["Didriks", "https://www.flickr.com/photos/dinnerseries/6378990949"],
  'starter-roasted-broccoli': ["jules", "https://www.flickr.com/photos/stone-soup/7871176758"],
  'starter-chocolate-chip-cookies': ["a.a.sabnis", "https://www.flickr.com/photos/aasabnis/4826207879"],
  'starter-banana-bread': ["Sandip Bhattacharya", "https://www.flickr.com/photos/sandipb/7560813018"],
  'starter-apple-crisp': ["Beck", "https://www.flickr.com/photos/beckayork/4022792981"],
};

// 300 everyday ingredients: tap-to-add buttons, and the guesses while typing.
const COMMON = Object.fromEntries(Object.entries({
  'Vegetables': 'onion, red onion, green onions, shallots, garlic, potatoes, sweet potatoes, carrots, celery, tomatoes, cherry tomatoes, broccoli, cauliflower, bell pepper, jalapeno, lettuce, romaine lettuce, spinach, kale, arugula, cabbage, brussels sprouts, cucumber, zucchini, yellow squash, butternut squash, pumpkin, mushrooms, corn, green beans, snap peas, asparagus, eggplant, beets, radishes, leeks, bok choy, bean sprouts, okra, turnips',
  'Fruit': 'lemon, lime, oranges, apples, bananas, strawberries, blueberries, raspberries, blackberries, cranberries, grapes, peaches, pears, plums, cherries, mango, pineapple, watermelon, cantaloupe, kiwi, avocado, pomegranate, grapefruit, nectarines',
  'Fresh herbs': 'parsley, cilantro, basil, mint, fresh dill, fresh thyme, rosemary, sage, chives, ginger',
  'Meat': 'chicken breasts, chicken thighs, chicken wings, rotisserie chicken, ground chicken, ground beef, steak, beef chuck roast, stew beef, beef brisket, pork chops, pork shoulder, pork tenderloin, ground pork, pork ribs, bacon, ham, italian sausage, breakfast sausage, smoked sausage, hot dogs, pepperoni, deli turkey, ground turkey, lamb chops, chorizo, meatballs',
  'Fish and seafood': 'salmon, shrimp, cod, tilapia, halibut, tuna steaks, crab, scallops, lobster, canned tuna',
  'Dairy and eggs': 'eggs, milk, buttermilk, heavy cream, half and half, butter, sour cream, cream cheese, cottage cheese, yogurt, greek yogurt, cheddar cheese, mozzarella, parmesan, monterey jack, swiss cheese, provolone, feta, ricotta, goat cheese, blue cheese, american cheese, almond milk, oat milk, whipped cream',
  'Bread and tortillas': 'bread, sandwich rolls, hamburger buns, hot dog buns, corn tortillas, flour tortillas, bagels, english muffins, pita bread, naan, baguette, pizza dough, croissants',
  'Pasta, rice and grains': 'spaghetti, macaroni, penne, fettuccine, lasagna noodles, egg noodles, ramen noodles, rice noodles, orzo, white rice, brown rice, jasmine rice, arborio rice, wild rice, quinoa, couscous, rolled oats, barley, cornmeal, grits, breadcrumbs, crackers, cereal, granola',
  'Cans and jars': 'canned tomatoes, tomato sauce, tomato paste, marinara sauce, salsa, chicken broth, beef broth, vegetable broth, black beans, kidney beans, pinto beans, white beans, refried beans, chickpeas, lentils, canned corn, green chiles, coconut milk, olives, pickles, capers, sun-dried tomatoes, roasted red peppers, artichoke hearts, applesauce, cream of mushroom soup, cream of chicken soup',
  'Sauces and spreads': 'ketchup, mustard, dijon mustard, mayonnaise, soy sauce, worcestershire sauce, hot sauce, barbecue sauce, teriyaki sauce, fish sauce, oyster sauce, hoisin sauce, sriracha, ranch dressing, pesto, peanut butter, jam, honey, maple syrup, enchilada sauce, alfredo sauce, tahini',
  'Oils and vinegars': 'olive oil, vegetable oil, sesame oil, coconut oil, cooking spray, white vinegar, apple cider vinegar, balsamic vinegar, red wine vinegar, rice vinegar',
  'Baking': 'flour, whole wheat flour, sugar, brown sugar, powdered sugar, baking powder, baking soda, yeast, cornstarch, vanilla extract, cocoa powder, chocolate chips, white chocolate, sweetened condensed milk, evaporated milk, corn syrup, molasses, shortening, gelatin, marshmallows, graham crackers, shredded coconut, sprinkles',
  'Nuts and dried fruit': 'walnuts, pecans, almonds, cashews, peanuts, pine nuts, sunflower seeds, sesame seeds, raisins, dried cranberries, dates',
  'Spices': 'salt, black pepper, cinnamon, chili powder, ground cumin, paprika, smoked paprika, garlic powder, onion powder, dried oregano, dried basil, dried thyme, italian seasoning, taco seasoning, cayenne pepper, red pepper flakes, bay leaves, nutmeg, ground ginger, cloves, turmeric, curry powder, allspice, coriander',
  'Frozen': 'frozen peas, frozen corn, frozen mixed vegetables, frozen spinach, frozen berries, french fries, tater tots, puff pastry, pie crust, ice cream',
}).map(([group, items]) => [group, items.split(', ')]));
if (typeof module !== 'undefined') module.exports = { SAMPLE, STARTERS, STARTER_PHOTOS, COMMON };
