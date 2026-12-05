// Built-in food database (works offline, no account or API key needed).
// Values are per serving and approximate, based mostly on USDA FoodData Central
// and typical restaurant nutrition info. Restaurant and homemade dishes vary a lot.
//
// F(name, serving, kcal, protein g, carbs g, fat g, search aliases)

const F = (name, serving, kcal, protein, carbs, fat, aliases = '', group = '') =>
  ({ name, serving, kcal, protein, carbs, fat, aliases, group });

// Everyday staples get a small boost so they show up first in search.
const POPULAR = new Set(['Chicken breast, cooked', 'Egg, large', 'Banana', 'Apple', 'White rice, cooked', 'Oats, dry',
  'Greek yogurt, plain nonfat', 'Milk, 2%', 'Salmon, cooked', 'Ground beef 85% lean, cooked', 'Bread, whole wheat',
  'Peanut butter', 'Whey protein shake', 'Pasta, cooked', 'Potato, baked', 'Broccoli, cooked', 'Pizza, cheese', 'Coffee, black']);

const LIST = [
  // ---- Meat, fish, eggs & protein
  F('Chicken breast, cooked', '4 oz (113 g)', 187, 35, 0, 4, 'grilled baked skinless poultry', 'Protein'),
  F('Chicken thigh, cooked', '4 oz (113 g)', 236, 29, 0, 12, 'dark meat poultry', 'Protein'),
  F('Rotisserie chicken', '4 oz (113 g)', 220, 30, 0, 11, 'store bought poultry', 'Protein'),
  F('Ground beef 85% lean, cooked', '4 oz (113 g)', 284, 29, 0, 18, 'hamburger mince', 'Protein'),
  F('Ground beef 93% lean, cooked', '4 oz (113 g)', 200, 28, 0, 9, 'lean hamburger mince', 'Protein'),
  F('Ground turkey 93% lean, cooked', '4 oz (113 g)', 213, 27, 0, 11, 'turkey mince', 'Protein'),
  F('Steak (sirloin), cooked', '4 oz (113 g)', 230, 34, 0, 9, 'beef ribeye strip', 'Protein'),
  F('Pork chop, cooked', '4 oz (113 g)', 230, 32, 0, 10, 'pork loin', 'Protein'),
  F('Bacon', '2 slices', 86, 6, 0, 7, 'breakfast pork', 'Protein'),
  F('Sausage link', '2 links', 170, 8, 1, 15, 'breakfast pork', 'Protein'),
  F('Salmon, cooked', '4 oz (113 g)', 234, 25, 0, 14, 'fish', 'Protein'),
  F('Tuna, canned in water', '1 can (4 oz drained)', 120, 26, 0, 1, 'fish', 'Protein'),
  F('Shrimp, cooked', '4 oz (113 g)', 112, 27, 0, 1, 'prawns seafood', 'Protein'),
  F('Tilapia, cooked', '4 oz (113 g)', 145, 30, 0, 3, 'white fish cod', 'Protein'),
  F('Egg, large', '1 egg', 72, 6, 0, 5, 'eggs boiled fried', 'Protein'),
  F('Scrambled eggs', '2 eggs with butter', 200, 13, 2, 15, 'eggs breakfast', 'Protein'),
  F('Egg whites', '1/2 cup', 63, 13, 1, 0, 'liquid egg white', 'Protein'),
  F('Tofu, firm', '1/2 cup (126 g)', 181, 22, 4, 11, 'soy vegan', 'Protein'),
  F('Turkey deli meat', '2 oz (56 g)', 60, 10, 2, 1, 'lunch meat sliced', 'Protein'),
  F('Ham, sliced', '2 oz (56 g)', 70, 10, 1, 3, 'deli lunch meat', 'Protein'),
  F('Hot dog', '1 frank', 150, 5, 2, 13, 'frankfurter wiener', 'Protein'),
  F('Beef jerky', '1 oz (28 g)', 116, 9, 3, 7, 'snack', 'Protein'),
  F('Whey protein shake', '1 scoop with water', 120, 24, 3, 2, 'protein powder', 'Protein'),
  F('Protein shake, ready-to-drink', '11 oz bottle', 160, 30, 5, 3, 'premier fairlife', 'Protein'),
  F('Protein bar', '1 bar', 200, 20, 22, 7, 'quest', 'Protein'),

  // ---- Dairy
  F('Greek yogurt, plain nonfat', '1 cup (227 g)', 130, 23, 9, 1, 'yoghurt', 'Dairy'),
  F('Greek yogurt, flavored', '1 cup (150 g)', 140, 12, 19, 2, 'yoghurt vanilla', 'Dairy'),
  F('Milk, 2%', '1 cup', 122, 8, 12, 5, 'dairy', 'Dairy'),
  F('Milk, whole', '1 cup', 149, 8, 12, 8, 'dairy', 'Dairy'),
  F('Milk, skim', '1 cup', 83, 8, 12, 0, 'fat free nonfat dairy', 'Dairy'),
  F('Chocolate milk, low-fat', '1 cup', 190, 8, 30, 5, 'dairy', 'Dairy'),
  F('Almond milk, unsweetened', '1 cup', 30, 1, 1, 3, 'non-dairy', 'Dairy'),
  F('Cheddar cheese', '1 oz (28 g)', 115, 7, 0, 9, 'cheese slice', 'Dairy'),
  F('Mozzarella, part-skim', '1 oz (28 g)', 72, 7, 1, 5, 'cheese', 'Dairy'),
  F('String cheese', '1 stick', 80, 7, 1, 6, 'cheese snack', 'Dairy'),
  F('Cottage cheese, low-fat', '1 cup', 163, 28, 6, 2, 'dairy', 'Dairy'),
  F('Butter', '1 tbsp', 102, 0, 0, 12, 'fat', 'Dairy'),
  F('Cream cheese', '2 tbsp', 99, 2, 2, 10, 'bagel spread', 'Dairy'),
  F('Ice cream, vanilla', '1/2 cup', 137, 2, 16, 7, 'dessert', 'Dairy'),

  // ---- Grains & bread
  F('White rice, cooked', '1 cup', 205, 4, 45, 0, 'jasmine basmati', 'Grains'),
  F('Brown rice, cooked', '1 cup', 218, 5, 46, 2, 'whole grain', 'Grains'),
  F('Pasta, cooked', '1 cup', 221, 8, 43, 1, 'spaghetti noodles penne', 'Grains'),
  F('Oats, dry', '1/2 cup (40 g)', 150, 5, 27, 3, 'oatmeal porridge rolled', 'Grains'),
  F('Bread, white', '1 slice', 75, 3, 14, 1, 'toast', 'Grains'),
  F('Bread, whole wheat', '1 slice', 81, 4, 14, 1, 'toast wholemeal', 'Grains'),
  F('Bagel, plain', '1 medium', 277, 11, 55, 1, 'bread breakfast', 'Grains'),
  F('Tortilla, flour (8")', '1 tortilla', 146, 4, 25, 4, 'wrap', 'Grains'),
  F('Tortilla, corn', '1 tortilla', 52, 1, 11, 1, 'taco', 'Grains'),
  F('English muffin', '1 muffin', 134, 4, 26, 1, 'breakfast', 'Grains'),
  F('Quinoa, cooked', '1 cup', 222, 8, 39, 4, 'grain', 'Grains'),
  F('Breakfast cereal', '1 cup', 110, 3, 24, 2, 'cheerios flakes', 'Grains'),
  F('Granola', '1/2 cup', 300, 7, 32, 15, 'cereal', 'Grains'),
  F('Pancakes', '2 medium (6")', 300, 8, 40, 11, 'breakfast hotcakes', 'Grains'),
  F('Waffle, frozen', '1 waffle', 95, 2, 15, 3, 'eggo breakfast', 'Grains'),
  F('Rice cake', '1 cake', 35, 1, 7, 0, 'snack', 'Grains'),

  // ---- Fruit
  F('Banana', '1 medium', 105, 1, 27, 0, 'fruit', 'Fruit'),
  F('Apple', '1 medium', 95, 1, 25, 0, 'fruit', 'Fruit'),
  F('Orange', '1 medium', 62, 1, 15, 0, 'fruit citrus', 'Fruit'),
  F('Strawberries', '1 cup', 49, 1, 12, 1, 'berries fruit', 'Fruit'),
  F('Blueberries', '1 cup', 84, 1, 21, 1, 'berries fruit', 'Fruit'),
  F('Grapes', '1 cup', 104, 1, 27, 0, 'fruit', 'Fruit'),
  F('Watermelon', '1 cup diced', 46, 1, 12, 0, 'melon fruit', 'Fruit'),
  F('Pineapple', '1 cup', 82, 1, 22, 0, 'fruit', 'Fruit'),
  F('Mango', '1 cup', 99, 1, 25, 1, 'fruit', 'Fruit'),
  F('Avocado', '1/2 avocado', 120, 2, 6, 11, 'guacamole fruit', 'Fruit'),
  F('Raisins', '1/4 cup', 120, 1, 32, 0, 'dried fruit', 'Fruit'),

  // ---- Vegetables & legumes
  F('Broccoli, cooked', '1 cup', 55, 4, 11, 1, 'vegetable veggies', 'Vegetables'),
  F('Spinach, raw', '2 cups', 14, 2, 2, 0, 'leafy greens salad', 'Vegetables'),
  F('Salad greens', '2 cups', 10, 1, 2, 0, 'lettuce mixed greens', 'Vegetables'),
  F('Carrots', '1 medium', 25, 1, 6, 0, 'vegetable baby carrots', 'Vegetables'),
  F('Green beans, cooked', '1 cup', 44, 2, 10, 0, 'vegetable', 'Vegetables'),
  F('Mixed vegetables', '1 cup', 100, 4, 20, 1, 'frozen veggies peas carrots', 'Vegetables'),
  F('Bell pepper', '1 medium', 30, 1, 7, 0, 'vegetable', 'Vegetables'),
  F('Cucumber', '1 cup sliced', 16, 1, 4, 0, 'vegetable', 'Vegetables'),
  F('Tomato', '1 medium', 22, 1, 5, 0, 'vegetable', 'Vegetables'),
  F('Corn', '1 medium ear', 90, 3, 19, 1, 'vegetable', 'Vegetables'),
  F('Potato, baked', '1 medium', 161, 4, 37, 0, 'vegetable', 'Vegetables'),
  F('Sweet potato, baked', '1 medium', 103, 2, 24, 0, 'yam vegetable', 'Vegetables'),
  F('Black beans, cooked', '1/2 cup', 114, 8, 20, 1, 'legumes', 'Vegetables'),
  F('Chickpeas', '1/2 cup', 134, 7, 23, 2, 'garbanzo legumes', 'Vegetables'),
  F('Lentils, cooked', '1/2 cup', 115, 9, 20, 0, 'legumes dal', 'Vegetables'),
  F('Edamame, shelled', '1/2 cup', 95, 9, 7, 4, 'soybeans', 'Vegetables'),

  // ---- Nuts, fats & spreads
  F('Peanut butter', '2 tbsp', 190, 7, 7, 16, 'pb nut butter', 'Fats & nuts'),
  F('Almonds', '1 oz (23 nuts)', 164, 6, 6, 14, 'nuts', 'Fats & nuts'),
  F('Peanuts', '1 oz (28 g)', 166, 7, 6, 14, 'nuts', 'Fats & nuts'),
  F('Walnuts', '1 oz (28 g)', 185, 4, 4, 18, 'nuts', 'Fats & nuts'),
  F('Cashews', '1 oz (28 g)', 157, 5, 9, 12, 'nuts', 'Fats & nuts'),
  F('Trail mix', '1/4 cup', 175, 5, 17, 11, 'nuts snack', 'Fats & nuts'),
  F('Olive oil', '1 tbsp', 119, 0, 0, 14, 'cooking oil', 'Fats & nuts'),
  F('Mayonnaise', '1 tbsp', 94, 0, 0, 10, 'mayo', 'Fats & nuts'),
  F('Ranch dressing', '2 tbsp', 129, 0, 2, 13, 'salad dressing', 'Fats & nuts'),
  F('Hummus', '2 tbsp', 70, 2, 4, 5, 'dip chickpea', 'Fats & nuts'),

  // ---- Meals, restaurant & fast food
  F('Cheeseburger', '1 burger (single)', 300, 15, 33, 12, 'fast food mcdonalds hamburger', 'Meals'),
  F('Quarter-pound cheeseburger', '1 burger', 520, 30, 42, 26, 'fast food big burger', 'Meals'),
  F('French fries, medium', '1 medium order', 320, 4, 43, 15, 'fast food chips', 'Meals'),
  F('French fries, small', '1 small order', 230, 3, 31, 11, 'fast food chips', 'Meals'),
  F('Pizza, cheese', '1 slice (14")', 285, 12, 36, 10, 'fast food', 'Meals'),
  F('Pizza, pepperoni', '1 slice (14")', 313, 13, 35, 13, 'fast food', 'Meals'),
  F('Chicken nuggets', '6 pieces', 250, 14, 15, 15, 'fast food tenders', 'Meals'),
  F('Chicken tenders', '3 pieces', 360, 26, 22, 19, 'fast food strips fried', 'Meals'),
  F('Fried chicken breast', '1 piece', 390, 39, 11, 21, 'kfc fast food', 'Meals'),
  F('Burrito, chicken (restaurant)', '1 burrito', 950, 55, 105, 32, 'chipotle mexican', 'Meals'),
  F('Burrito bowl, chicken (restaurant)', '1 bowl', 650, 45, 70, 20, 'chipotle mexican', 'Meals'),
  F('Taco, beef (crunchy)', '1 taco', 170, 8, 13, 10, 'mexican taco bell', 'Meals'),
  F('Sub sandwich, turkey (6")', '1 sub', 280, 18, 46, 4, 'subway sandwich', 'Meals'),
  F('Chicken Caesar salad', '1 salad', 450, 30, 15, 30, 'restaurant', 'Meals'),
  F('Sushi, California roll', '8 pieces', 255, 9, 38, 7, 'japanese', 'Meals'),
  F('Mac and cheese', '1 cup', 376, 11, 48, 16, 'macaroni pasta kraft', 'Meals'),
  F('Spaghetti with meat sauce', '1.5 cups', 450, 22, 60, 13, 'pasta bolognese', 'Meals'),
  F('Chicken fried rice', '1 cup', 333, 12, 42, 12, 'chinese takeout', 'Meals'),
  F('Instant ramen', '1 package', 380, 8, 52, 14, 'noodles cup', 'Meals'),
  F('Grilled cheese sandwich', '1 sandwich', 366, 14, 28, 22, 'cheese toastie', 'Meals'),
  F('Peanut butter & jelly sandwich', '1 sandwich', 376, 13, 50, 15, 'pb&j pbj', 'Meals'),
  F('Chicken & rice bowl (homemade)', '1 bowl', 500, 40, 55, 10, 'meal prep', 'Meals'),
  F('Chicken wrap', '1 wrap', 450, 30, 40, 18, 'tortilla', 'Meals'),
  F('Breakfast sandwich (egg, cheese, sausage)', '1 sandwich', 450, 20, 30, 28, 'mcmuffin', 'Meals'),

  // ---- Snacks & sweets
  F('Potato chips', '1 oz (28 g)', 152, 2, 15, 10, 'crisps lays snack', 'Snacks'),
  F('Popcorn, air-popped', '3 cups', 93, 3, 19, 1, 'snack', 'Snacks'),
  F('Pretzels', '1 oz (28 g)', 108, 3, 23, 1, 'snack', 'Snacks'),
  F('Granola bar, chewy', '1 bar', 100, 1, 17, 3, 'snack', 'Snacks'),
  F('Chocolate bar, milk', '1 bar (1.55 oz)', 235, 3, 26, 13, 'candy hershey', 'Snacks'),
  F('Chocolate chip cookie', '1 medium', 160, 2, 21, 8, 'dessert', 'Snacks'),
  F('Glazed donut', '1 donut', 240, 4, 26, 14, 'doughnut dessert', 'Snacks'),
  F('Blueberry muffin (bakery)', '1 muffin', 425, 6, 60, 18, 'pastry', 'Snacks'),

  // ---- Drinks
  F('Coffee, black', '1 cup', 2, 0, 0, 0, 'americano drip', 'Drinks'),
  F('Latte (2% milk)', '16 oz', 190, 13, 19, 7, 'starbucks coffee', 'Drinks'),
  F('Orange juice', '1 cup', 112, 2, 26, 1, 'oj', 'Drinks'),
  F('Soda', '12 oz can', 140, 0, 39, 0, 'coke pepsi pop soft drink', 'Drinks'),
  F('Diet soda', '12 oz can', 0, 0, 0, 0, 'coke zero pop', 'Drinks'),
  F('Sports drink', '20 oz bottle', 140, 0, 36, 0, 'gatorade powerade', 'Drinks'),
  F('Energy drink', '16 oz can', 210, 0, 54, 0, 'monster red bull', 'Drinks'),
  F('Fruit smoothie', '16 oz', 270, 4, 60, 1, 'shake', 'Drinks'),
  F('Beer, regular', '12 oz', 153, 2, 13, 0, 'alcohol', 'Drinks'),
  F('Beer, light', '12 oz', 103, 1, 6, 0, 'alcohol', 'Drinks'),
  F('Wine', '5 oz glass', 125, 0, 4, 0, 'alcohol red white', 'Drinks'),

  // ---- Condiments
  F('Ketchup', '1 tbsp', 20, 0, 5, 0, 'condiment', 'Condiments'),
  F('BBQ sauce', '2 tbsp', 60, 0, 14, 0, 'barbecue condiment', 'Condiments'),
  F('Honey', '1 tbsp', 64, 0, 17, 0, 'sweetener', 'Condiments'),
  F('Sugar', '1 tsp', 16, 0, 4, 0, 'sweetener', 'Condiments'),
];

export const FOODS = LIST.map((f) => (POPULAR.has(f.name) ? { ...f, boost: 55 } : f));
