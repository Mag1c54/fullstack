import type { Product } from './product.entity.js';

export interface ProductV2View {
  id: number;
  sku: string;
  name: string;
  description: string | null;
  price: number;
  priceFormatted: string;
  stock: number;
  inStock: boolean;
  category: string;
  categoryLabel: string;
  rating: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * v2 keeps the same data but adds presentation-friendly fields. Clients on v1
 * keep receiving the original shape while v2 evolves independently.
 */
export function toProductV2(product: Product): ProductV2View {
  return {
    id: product.id,
    sku: product.sku,
    name: product.name,
    description: product.description,
    price: product.price,
    priceFormatted: `$${product.price.toFixed(2)}`,
    stock: product.stock,
    inStock: product.stock > 0,
    category: product.category,
    categoryLabel: product.category.charAt(0).toUpperCase() + product.category.slice(1),
    rating: product.rating,
    isActive: product.isActive,
    createdAt: product.createdAt,
    updatedAt: product.updatedAt,
  };
}
