import { ProductCard } from "@/components/product/ProductCard";
import { Stagger, StaggerItem } from "@/components/ui/FadeIn";
import { ShopHeading } from "@/components/home/ShopHeading";
import { useHomeProducts } from "@/components/home/useHomeProducts";

/** Clean 4-up grid of the freshest styles, right under the banner. */
export function NewArrivalsGrid() {
  const { newArrivals } = useHomeProducts();
  if (newArrivals.length === 0) return null;

  return (
    <section className="px-margin-mobile py-14 md:px-margin-desktop md:py-20">
      <div className="mx-auto max-w-container-max">
        <ShopHeading
          eyebrow="Just in"
          title="New arrivals"
          subtitle="Fresh styles added to the catalogue this week."
          href="/readymade"
          linkLabel="Shop all"
        />
        <Stagger className="mt-8 grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-5 md:mt-10 lg:grid-cols-4 lg:gap-x-6 lg:gap-y-10">
          {newArrivals.map((product, i) => (
            <StaggerItem key={product.id}>
              <ProductCard product={product} badge={i < 4 ? "New" : undefined} />
            </StaggerItem>
          ))}
        </Stagger>
      </div>
    </section>
  );
}
