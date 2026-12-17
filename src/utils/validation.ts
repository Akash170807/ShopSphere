export const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
export const SKU_PATTERN = /^[a-zA-Z0-9\-_]+$/;
export const SLUG_PATTERN = /^[a-z0-9-]+$/;
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const PHONE_PATTERN = /^[+\d\s()-]{7,20}$/;

export function validateCategoryForm(input: {
  name: string;
  slug: string;
  description: string;
}): Record<string, string> {
  const errors: Record<string, string> = {};
  const name = input.name.trim();
  const slug = input.slug.trim();
  if (name.length < 2 || name.length > 60) {
    errors.name = 'Category name must be between 2 and 60 characters.';
  }
  if (slug.length < 2 || slug.length > 60 || !SLUG_PATTERN.test(slug)) {
    errors.slug = 'Slug must use lowercase letters, numbers, and hyphens only.';
  }
  if (input.description.trim().length > 300) {
    errors.description = 'Description cannot exceed 300 characters.';
  }
  return errors;
}

export function validateProductForm(input: {
  name: string;
  sku: string;
  categoryId: string;
  brand: string;
  description: string;
  price: number;
  discountPrice: number;
  stock: number;
  lowStockThreshold: number;
  imageUrl: string;
}): Record<string, string> {
  const errors: Record<string, string> = {};
  if (input.name.trim().length < 2 || input.name.trim().length > 120) {
    errors.name = 'Product name must be 2–120 characters.';
  }
  if (
    input.sku.trim().length < 2 ||
    input.sku.trim().length > 40 ||
    !SKU_PATTERN.test(input.sku.trim())
  ) {
    errors.sku = 'SKU must be 2–40 chars (letters, numbers, hyphens, underscores).';
  }
  if (!input.categoryId) {
    errors.categoryId = 'Please select a category.';
  }
  if (input.brand.trim().length < 1 || input.brand.trim().length > 60) {
    errors.brand = 'Brand name is required (max 60 characters).';
  }
  if (input.description.trim().length > 1000) {
    errors.description = 'Description cannot exceed 1000 characters.';
  }
  if (!Number.isFinite(input.price) || input.price < 0 || input.price > 10000000) {
    errors.price = 'Price must be between ₹0 and ₹1,00,00,000.';
  }
  if (
    !Number.isFinite(input.discountPrice) ||
    input.discountPrice < 0 ||
    input.discountPrice > input.price
  ) {
    errors.discountPrice = 'Discount price must be ₹0 or less than/equal to regular price.';
  }
  if (!Number.isInteger(input.stock) || input.stock < 0 || input.stock > 1000000) {
    errors.stock = 'Stock must be a non-negative whole number.';
  }
  if (
    !Number.isInteger(input.lowStockThreshold) ||
    input.lowStockThreshold < 0 ||
    input.lowStockThreshold > 10000
  ) {
    errors.lowStockThreshold = 'Low stock threshold must be a whole number (0–10,000).';
  }
  if (input.imageUrl.length > 120000) {
    errors.imageUrl = 'Image data is too large. Please choose a smaller image.';
  }
  return errors;
}

export function validateCustomerForm(input: {
  fullName: string;
  email: string;
  phone: string;
  city: string;
  state: string;
  address: string;
}): Record<string, string> {
  const errors: Record<string, string> = {};
  if (input.fullName.trim().length < 2 || input.fullName.trim().length > 100) {
    errors.fullName = 'Full name must be 2–100 characters.';
  }
  if (!EMAIL_PATTERN.test(input.email.trim()) || input.email.trim().length > 150) {
    errors.email = 'Please enter a valid email address.';
  }
  if (!PHONE_PATTERN.test(input.phone.trim())) {
    errors.phone = 'Phone number must be 7–20 digits/characters.';
  }
  if (input.city.trim().length < 2 || input.city.trim().length > 60) {
    errors.city = 'City must be 2–60 characters.';
  }
  if (input.state.trim().length < 2 || input.state.trim().length > 60) {
    errors.state = 'State must be 2–60 characters.';
  }
  if (input.address.trim().length < 4 || input.address.trim().length > 300) {
    errors.address = 'Address must be 4–300 characters.';
  }
  return errors;
}
