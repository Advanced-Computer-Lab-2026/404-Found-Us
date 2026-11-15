/**
 * Page identity is rendered once in the global top header. Existing pages keep
 * this component in their markup so their API stays stable without displaying
 * a duplicate title inside the page body.
 */
export function AppHeader(_props: { title: string; subtitle: string }) {
    return null;
}
