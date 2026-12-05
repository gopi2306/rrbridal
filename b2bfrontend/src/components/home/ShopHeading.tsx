import { Link } from "react-router-dom";
import { FadeIn } from "@/components/ui/FadeIn";

interface ShopHeadingProps {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  href?: string;
  linkLabel?: string;
  align?: "left" | "center";
}

export function ShopHeading({
  eyebrow,
  title,
  subtitle,
  href,
  linkLabel = "View all",
  align = "left",
}: ShopHeadingProps) {
  const centered = align === "center";
  return (
    <FadeIn
      className={`flex flex-col gap-4 ${
        centered ? "items-center text-center" : "sm:flex-row sm:items-end sm:justify-between"
      }`}
    >
      <div className={centered ? "max-w-xl" : "max-w-xl"}>
        {eyebrow && (
          <p className="label-caps flex items-center gap-2 text-brand">
            <span className="h-px w-6 bg-brand" aria-hidden />
            {eyebrow}
          </p>
        )}
        <h2 className="mt-3 font-display text-2xl font-semibold tracking-tight text-ink sm:text-3xl md:text-4xl">
          {title}
        </h2>
        {subtitle && (
          <p className="mt-2 text-sm leading-relaxed text-ink-muted md:text-base">{subtitle}</p>
        )}
      </div>
      {href && (
        <Link
          to={href}
          className="label-caps group inline-flex w-fit shrink-0 items-center gap-2 rounded-full bg-brand px-5 py-3 text-[11px] text-white"
        >
          {linkLabel}
          <span aria-hidden className="transition-transform group-hover:translate-x-0.5">
            →
          </span>
        </Link>
      )}
    </FadeIn>
  );
}
