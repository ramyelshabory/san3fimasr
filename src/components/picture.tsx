/**
 * Serves a static `/media/*.jpg` image as `<picture>` with a `.webp`
 * sibling (generated alongside every placeholder JPEG — same name, same
 * folder) offered first, falling back to the JPEG for browsers that don't
 * support WebP. Cuts payload roughly 3-4x for these images with no visible
 * quality loss. Only meant for the known static placeholder images in
 * `public/media` — not for arbitrary admin-entered factory/product image
 * URLs, which have no guaranteed `.webp` sibling.
 */
export function Picture({
  src,
  alt,
  className,
  priority = false,
}: {
  src: string;
  alt: string;
  className?: string;
  /** Set true for an above-the-fold/LCP image so it isn't lazy-loaded. */
  priority?: boolean;
}) {
  const webp = src.replace(/\.jpe?g$/i, ".webp");
  return (
    <picture>
      <source srcSet={webp} type="image/webp" />
      <img
        src={src}
        alt={alt}
        className={className}
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : undefined}
      />
    </picture>
  );
}
