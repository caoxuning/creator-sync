import type { components } from './generated-api';
export type Brand = components['schemas']['BrandOut'];
export type Category = components['schemas']['CategoryOut'];
export type Product = components['schemas']['ProductOut'];
export type Sku = components['schemas']['SkuOut'];
export type Media = components['schemas']['MediaOut'];
export type Parameter = { key: string; value: string; unit?: string };
export type Items<T> = { items: T[] };
export type ProductList = Items<Product> & { total: number };
