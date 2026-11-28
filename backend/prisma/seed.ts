import { PrismaClient, ProductUnit } from "@prisma/client";

const prisma = new PrismaClient();

const products: Array<{
  name: string;
  unit: ProductUnit;
  aliases: Array<{ alias: string; language: string }>;
}> = [
  {
    name: "Sugar",
    unit: "KILOGRAM",
    aliases: [
      { alias: "Chini", language: "hi-Latn" },
      { alias: "Cheeni", language: "hi-Latn" },
      { alias: "चीनी", language: "hi" },
    ],
  },
  {
    name: "Rice",
    unit: "KILOGRAM",
    aliases: [
      { alias: "Chawal", language: "hi-Latn" },
      { alias: "चावल", language: "hi" },
    ],
  },
  {
    name: "Wheat Flour",
    unit: "KILOGRAM",
    aliases: [
      { alias: "Aata", language: "hi-Latn" },
      { alias: "Atta", language: "hi-Latn" },
      { alias: "आटा", language: "hi" },
    ],
  },
  {
    name: "Cooking Oil",
    unit: "LITRE",
    aliases: [
      { alias: "Tel", language: "hi-Latn" },
      { alias: "तेल", language: "hi" },
    ],
  },
  {
    name: "Potato",
    unit: "KILOGRAM",
    aliases: [
      { alias: "Aloo", language: "hi-Latn" },
      { alias: "आलू", language: "hi" },
    ],
  },
  {
    name: "Onion",
    unit: "KILOGRAM",
    aliases: [
      { alias: "Pyaaz", language: "hi-Latn" },
      { alias: "Pyaz", language: "hi-Latn" },
      { alias: "प्याज़", language: "hi" },
    ],
  },
  {
    name: "Tomato",
    unit: "KILOGRAM",
    aliases: [
      { alias: "Tamatar", language: "hi-Latn" },
      { alias: "टमाटर", language: "hi" },
    ],
  },
  {
    name: "Milk",
    unit: "LITRE",
    aliases: [
      { alias: "Doodh", language: "hi-Latn" },
      { alias: "दूध", language: "hi" },
    ],
  },
  {
    name: "Tea",
    unit: "PACK",
    aliases: [
      { alias: "Chai Patti", language: "hi-Latn" },
      { alias: "चाय पत्ती", language: "hi" },
    ],
  },
  {
    name: "Salt",
    unit: "KILOGRAM",
    aliases: [
      { alias: "Namak", language: "hi-Latn" },
      { alias: "नमक", language: "hi" },
    ],
  },
  {
    name: "Lentils",
    unit: "KILOGRAM",
    aliases: [
      { alias: "Daal", language: "hi-Latn" },
      { alias: "Dal", language: "hi-Latn" },
      { alias: "दाल", language: "hi" },
    ],
  },
  {
    name: "Soap",
    unit: "PIECE",
    aliases: [
      { alias: "Sabun", language: "hi-Latn" },
      { alias: "साबुन", language: "hi" },
    ],
  },
];

function normalizeAlias(alias: string): string {
  return alias.normalize("NFKC").trim().toLocaleLowerCase("en-IN");
}

async function main(): Promise<void> {
  for (const productData of products) {
    const { aliases, ...data } = productData;
    const product = await prisma.product.upsert({
      where: { name: data.name },
      update: { unit: data.unit, isActive: true },
      create: data,
    });

    for (const { alias, language } of aliases) {
      await prisma.productAlias.upsert({
        where: { normalizedAlias: normalizeAlias(alias) },
        update: { alias, language, productId: product.id },
        create: {
          alias,
          normalizedAlias: normalizeAlias(alias),
          language,
          productId: product.id,
        },
      });
    }
  }
}

main()
  .catch((error: unknown) => {
    console.error("Failed to seed products:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
