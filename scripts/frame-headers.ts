/**
 * public/_headers forbids every page to stand in a frame. This lifts it for the
 * calculators other sites may show, and for nothing else: an address with a
 * star would also cover pages that do not exist, which open the whole app.
 */
export function frameHeaders(slugs: string[]): string {
  return slugs
    .flatMap((slug) => ['', '/hi'].map((prefix) => `\n${prefix}/embed/${slug}\n  ! X-Frame-Options\n`))
    .join('')
}
