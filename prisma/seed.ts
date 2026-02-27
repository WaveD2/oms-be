// prisma/seed.ts
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

// ─── Seed Data ────────────────────────────────────────────────────────────────
// ALL quantities in BASE UNIT: gram (g), milliliter (ml), pieces (pcs)
// NEVER store kg, liter, dozen — convert at input layer

const INGREDIENTS = [
  { name: 'Thịt bò',    unit: 'g',   stockQuantity: 5000 },
  { name: 'Bánh mì',    unit: 'pcs', stockQuantity: 100  },
  { name: 'Rau xà lách', unit: 'g',  stockQuantity: 2000 },
  { name: 'Tương ớt',   unit: 'ml',  stockQuantity: 1000 },
  { name: 'Phô mai',    unit: 'g',   stockQuantity: 3000 },
] as const;

const DISHES = [
  { name: 'Burger Bò',    price: 75000 },
  { name: 'Salad Bò',     price: 55000 },
  { name: 'Burger Phô mai', price: 65000 },
] as const;

// Recipes: quantity_required in base unit per 1 serving
// Burger Bò: 150g thịt bò, 1 bánh mì, 30ml tương ớt
// Salad Bò: 100g thịt bò, 80g rau xà lách, 20ml tương ớt
// Burger Phô mai: 120g thịt bò, 1 bánh mì, 60g phô mai, 30ml tương ớt
const RECIPES: Record<string, { ingredientName: string; quantityRequired: number }[]> = {
  'Burger Bò': [
    { ingredientName: 'Thịt bò',  quantityRequired: 150 },
    { ingredientName: 'Bánh mì',  quantityRequired: 1   },
    { ingredientName: 'Tương ớt', quantityRequired: 30  },
  ],
  'Salad Bò': [
    { ingredientName: 'Thịt bò',    quantityRequired: 100 },
    { ingredientName: 'Rau xà lách', quantityRequired: 80  },
    { ingredientName: 'Tương ớt',   quantityRequired: 20  },
  ],
  'Burger Phô mai': [
    { ingredientName: 'Thịt bò',  quantityRequired: 120 },
    { ingredientName: 'Bánh mì',  quantityRequired: 1   },
    { ingredientName: 'Phô mai',  quantityRequired: 60  },
    { ingredientName: 'Tương ớt', quantityRequired: 30  },
  ],
};

async function main(): Promise<void> {
  console.log('🌱 Seeding database...');

  // ── 1. Upsert Ingredients ──────────────────────────────────────────────────
  const ingredientMap = new Map<string, string>();
  for (const data of INGREDIENTS) {
    const ingredient = await prisma.ingredient.upsert({
      where: { name_unit: { name: data.name, unit: data.unit } },
      update: { stockQuantity: data.stockQuantity },
      create: { name: data.name, unit: data.unit, stockQuantity: data.stockQuantity },
    });
    ingredientMap.set(ingredient.name, ingredient.id);
    console.log(`  ✔ Ingredient: ${ingredient.name} (${data.stockQuantity}${data.unit})`);
  }

  // ── 2. Upsert Dishes + Recipes ─────────────────────────────────────────────
  for (const dishData of DISHES) {
    const dish = await prisma.dish.upsert({
      where: { name: dishData.name },
      update: { price: dishData.price },
      create: { name: dishData.name, price: dishData.price },
    });
    console.log(`  ✔ Dish: ${dish.name} (${dish.price.toString()}đ)`);

    const recipeItems = RECIPES[dishData.name] ?? [];
    for (const item of recipeItems) {
      const ingredientId = ingredientMap.get(item.ingredientName);
      if (!ingredientId) throw new Error(`Ingredient not found: ${item.ingredientName}`);

      await prisma.recipe.upsert({
        where: { dishId_ingredientId: { dishId: dish.id, ingredientId } },
        update: { quantityRequired: item.quantityRequired },
        create: { dishId: dish.id, ingredientId, quantityRequired: item.quantityRequired },
      });
      console.log(`    ↳ Recipe: ${item.quantityRequired} ${ingredientMap.has(item.ingredientName) ? '' : '?'} ${item.ingredientName}`);
    }
  }

  console.log('\n✅ Seed completed successfully.');
}

main()
  .catch((e) => {
    console.error('❌ Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
    await pool.end();
  });
