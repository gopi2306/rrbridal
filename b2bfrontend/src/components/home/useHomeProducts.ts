import { useMemo } from "react";
import { useCatalog } from "@/context/CatalogContext";
import { getPremiumLineProducts, getProductsByFeatured } from "@/lib/data";
import type { Product, StorefrontCategory } from "@/types";

export interface HomeProducts {
  newArrivals: Product[];
  bestsellers: Product[];
  seasonal: Product[];
  spotlight: Product | undefined;
  premium: Product[];
  categories: StorefrontCategory[];
  productsByCategory: Record<string, Product[]>;
  loading: boolean;
  hasProducts: boolean;
}

/** One place that decides which catalogue products feed each homepage block. */
export function useHomeProducts(): HomeProducts {
  const { products, categories, loading } = useCatalog();

  return useMemo(() => {
    const fresh = getProductsByFeatured("new", products);
    const popular = getProductsByFeatured("month", products);
    const seasonal = getProductsByFeatured("summer", products);

    const premiumPool = getPremiumLineProducts(6, products);
    const [spotlight, ...premium] = premiumPool.length
      ? premiumPool
      : [products[0]].filter(Boolean);

    const topCategories = [...categories]
      .filter((c) => c.productCount > 0)
      .sort((a, b) => b.productCount - a.productCount)
      .slice(0, 6);

    const productsByCategory: Record<string, Product[]> = {};
    for (const category of topCategories) {
      productsByCategory[category.key] = products
        .filter((p) => p.category.key === category.key)
        .slice(0, 8);
    }

    return {
      newArrivals: (fresh.length ? fresh : products).slice(0, 8),
      bestsellers: (popular.length ? popular : [...products].reverse()).slice(0, 10),
      seasonal: (seasonal.length ? seasonal : products.slice(8)).slice(0, 4),
      spotlight,
      premium: premium.slice(0, 5),
      categories: topCategories,
      productsByCategory,
      loading,
      hasProducts: products.length > 0,
    };
  }, [products, categories, loading]);
}
