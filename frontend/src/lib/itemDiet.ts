export function isItemVeg(name: string, description?: string): boolean {
  const text = `${name} ${description || ''}`.toLowerCase();
  const nonVegKeywords = [
    'chicken',
    'mutton',
    'egg',
    'fish',
    'meat',
    'pork',
    'beef',
    'bacon',
    'prawn',
    'shrimp',
    'seafood',
    'wings',
    'keema',
    'pepperoni',
    'murgh',
    'ghost',
    'gosht'
  ];
  return !nonVegKeywords.some((kw) => text.includes(kw));
}
