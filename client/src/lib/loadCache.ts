/** Dernières données vues, par adresse de l'API : une page déjà ouverte s'affiche tout de suite, puis se met à jour. */
export const loadCache = new Map<string, unknown>()
export const clearLoadCache = () => loadCache.clear()
